// Keys may identify one request or a whole source after repeated failures.
export function createSourceHealth(now=Date.now){
  const failures=new Map()
  return {
    blocked(source){return (failures.get(source)?.until||0)>now()},
    timeout(source){
      const previous=failures.get(source),time=now()
      if(failures.size>=100&&!previous){
        for(const [key,value] of failures)if(time-value.time>=10000)failures.delete(key)
        if(failures.size>=100)failures.delete(failures.keys().next().value)
      }
      failures.set(source,previous&&time-previous.time<10000
        ?{time,until:time+4000}:{time,until:0})
    },
    success(source){failures.delete(source)}
  }
}

export function createResponseCache(now=Date.now){
  const entries=new Map()
  return {
    get(key){
      const entry=entries.get(key)
      if(!entry)return undefined
      if(entry.until<=now()){entries.delete(key);return undefined}
      entries.delete(key);entries.set(key,entry)
      return entry.value
    },
    set(key,value){
      const empty=Array.isArray(value)?!value.length:Array.isArray(value?.features)?!value.features.length:false
      entries.delete(key)
      if(entries.size>=128)entries.delete(entries.keys().next().value)
      entries.set(key,{value,until:now()+(empty?30000:300000)})
    }
  }
}
