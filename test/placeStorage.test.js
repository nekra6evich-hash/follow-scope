import test from 'node:test'
import assert from 'node:assert/strict'
import {createPlaceStorage} from '../src/placeStorage.js'

function legacyStore(initial){
  let value=JSON.stringify(initial)
  return {getItem:()=>value,setItem:(_,v)=>{value=v}}
}
function memoryDatabase(){
  const data=new Map()
  const db={createObjectStore(){},close(){},transaction(){
    const tx={objectStore:()=>({
      get:key=>{const r={};queueMicrotask(()=>{r.result=data.get(key);r.onsuccess()});return r},
      put:(value,key)=>{data.set(key,structuredClone(value));queueMicrotask(()=>tx.oncomplete())}
    })}
    return tx
  }}
  return {open(){const r={result:db};queueMicrotask(()=>{r.onupgradeneeded();r.onsuccess()});return r}}
}
test('migrates legacy places and retains screenshots without altering the legacy copy',async()=>{
  const old=[{id:1,name:'Cafe',screenshot:'data:image/jpeg;base64,abc'}],legacy=legacyStore(old)
  const storage=createPlaceStorage(memoryDatabase(),legacy)
  assert.deepEqual(await storage.load(),old)
  await Promise.all([storage.save(old),storage.save([...old,{id:2,name:'Museum'}])])
  assert.equal((await storage.load()).length,2)
  assert.deepEqual(JSON.parse(legacy.getItem()),old)
})
test('without IndexedDB, saves the complete record in existing storage',async()=>{
  const legacy=legacyStore([]),storage=createPlaceStorage(null,legacy)
  const places=[{id:1,screenshot:'image'}]
  await storage.save(places)
  assert.deepEqual(await storage.load(),places)
})
test('storage failures are reported without stripping screenshots',async()=>{
  const legacy={getItem:()=>null,setItem:()=>{throw Error('quota')}}
  await assert.rejects(createPlaceStorage(null,legacy).save([{screenshot:'image'}]),/quota/)
})

test('a stale tab cannot overwrite places saved by another tab',async()=>{
  const db=memoryDatabase(),legacy=legacyStore(null)
  const first=createPlaceStorage(db,legacy),second=createPlaceStorage(db,legacy)
  await first.load();await second.load()
  await first.save([{id:1,name:'First'}])
  await assert.rejects(second.save([{id:2,name:'Second'}]),/другой вкладке/)
  assert.equal((await first.load())[0].name,'First')
})
