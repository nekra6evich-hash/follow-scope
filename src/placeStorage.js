// Keep screenshots with places in IndexedDB. Leave the old localStorage data
// intact so it can still be recovered if migration fails.
export function createPlaceStorage(indexedDB,legacy){
  let connection,queue=Promise.resolve()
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
    if(!indexedDB)return JSON.parse(legacy.getItem('places-data')||'null')
    const db=await open()
    return new Promise((resolve,reject)=>{
      const request=db.transaction('data','readonly').objectStore('data').get('places')
      request.onsuccess=()=>{try{resolve(request.result??JSON.parse(legacy.getItem('places-data')||'null'))}
        catch(error){reject(error)}}
      request.onerror=()=>reject(request.error)
    })
  }
  function save(places){
    const job=queue.catch(()=>{}).then(async()=>{
      if(!indexedDB){legacy.setItem('places-data',JSON.stringify(places));return}
      const db=await open()
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('data','readwrite')
        tx.objectStore('data').put(places,'places')
        tx.oncomplete=resolve
        tx.onabort=tx.onerror=()=>reject(tx.error||Error('Не удалось сохранить места'))
      })
    })
    queue=job
    return job
  }
  return {load,save}
}
