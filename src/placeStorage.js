// Keep screenshots with places in IndexedDB. Leave the old localStorage data
// intact so it can still be recovered if migration fails.
export function createPlaceStorage(indexedDB,legacy){
  let connection,queue=Promise.resolve(),loaded=false,previous
  const snapshot=value=>JSON.stringify(value??null)
  function open(){
    if(!connection)connection=new Promise((resolve,reject)=>{
      const request=indexedDB.open('followscope-places',1)
      request.onupgradeneeded=()=>request.result.createObjectStore('data')
      request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=null};resolve(db)}
      request.onerror=()=>reject(request.error||Error('Не удалось открыть хранилище'))
    }).catch(error=>{connection=null;throw error})
    return connection
  }
  async function load(){
    if(!indexedDB){
      const value=JSON.parse(legacy.getItem('places-data')||'null')
      previous=snapshot(value);loaded=true
      return value
    }
    const db=await open()
    return new Promise((resolve,reject)=>{
      const request=db.transaction('data','readonly').objectStore('data').get('places')
      request.onsuccess=()=>{try{
        previous=snapshot(request.result);loaded=true
        resolve(request.result??JSON.parse(legacy.getItem('places-data')||'null'))
      }
        catch(error){reject(error)}}
      request.onerror=()=>reject(request.error)
    })
  }
  function save(places){
    const job=queue.catch(()=>{}).then(async()=>{
      if(!loaded)await load()
      if(!indexedDB){
        if(snapshot(JSON.parse(legacy.getItem('places-data')||'null'))!==previous)
          throw Error('Места изменились в другой вкладке')
        legacy.setItem('places-data',JSON.stringify(places));previous=snapshot(places);return
      }
      const db=await open()
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('data','readwrite')
        const store=tx.objectStore('data'),read=store.get('places')
        read.onsuccess=()=>{
          if(snapshot(read.result)!==previous){reject(Error('Места изменились в другой вкладке'));return}
          store.put(places,'places')
        }
        read.onerror=()=>reject(read.error)
        tx.oncomplete=()=>{previous=snapshot(places);resolve()}
        tx.onabort=tx.onerror=()=>reject(tx.error||Error('Не удалось сохранить места'))
      })
    })
    queue=job
    return job
  }
  async function recovery(value){
    if(!indexedDB){
      const key='places-recovery'
      if(value!==undefined){
        const existing=legacy.getItem(key)
        if(existing&&snapshot(JSON.parse(existing))!==snapshot(value))throw Error('Резервная копия уже существует')
        if(!existing)legacy.setItem(key,JSON.stringify(value))
        return
      }
      return JSON.parse(legacy.getItem(key)||'null')
    }
    const db=await open()
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('data',value===undefined?'readonly':'readwrite')
      const store=tx.objectStore('data'),read=store.get('recovery')
      let result
      read.onsuccess=()=>{
        result=read.result??null
        if(value!==undefined&&result!==null&&snapshot(result)!==snapshot(value)){
          reject(Error('Резервная копия уже существует'));return
        }
        if(value!==undefined&&result===null)store.put(value,'recovery')
      }
      read.onerror=()=>reject(read.error)
      tx.oncomplete=()=>resolve(result)
      tx.onerror=tx.onabort=()=>reject(tx.error||Error('Не удалось создать копию'))
    })
  }
  return {load,save,recovery}
}
