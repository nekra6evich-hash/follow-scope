import {preparePage, makeSheet, decodeSheet} from './textRegions.js'
import {selectPlace} from './selectPlace.js'

// Retain the language worker only between nearby uploads. Avoid two simultaneous
// recognitions on the same worker, and release memory when the view is closed.
export function createReader(createWorker){
  const workers=new Map(), workerLoadMs=new Map()
  let busy=false,timer,disposed=false
  function clear(){
    clearTimeout(timer)
    for(const job of workers.values())job.then(w=>w.terminate()).catch(()=>{})
    workers.clear();workerLoadMs.clear()
  }
  function getWorker(mode){
    if(!workers.has(mode)){
      const started=performance.now()
      workers.set(mode,createWorker(mode==='multi'?['pol','rus','ukr']:[mode]).then(async w=>{
      try{await w.setParameters({tessedit_pageseg_mode:'6'})
        workerLoadMs.set(mode,Math.round(performance.now()-started));return w}
      catch(e){await w.terminate();throw e}
      }).catch(error=>{workers.delete(mode);throw error}))
    }
    return workers.get(mode)
  }
  async function recognize(page,lines,mode='multi',scale){
    const {sheet,slots}=makeSheet(page,lines,mode==='pol',scale)
    const w=await getWorker(mode)
    const {data}=await w.recognize(sheet,{}, {text:true,tsv:true})
    return decodeSheet(data,slots)
  }
  async function read(file,onProgress=()=>{}){
    if(disposed||busy)throw Error('Распознавание временно недоступно')
    busy=true;clearTimeout(timer)
    try{
      const started=performance.now()
      // Start loading languages while the image is being prepared.
      getWorker('multi').catch(()=>{})
      const {page,lines}=await preparePage(file)
      const prepMs=Math.round(performance.now()-started)
      if(!lines.length){clear();return null}
      onProgress(15)
      const first=await recognize(page,lines)
      const firstMs=Math.round(performance.now()-started)
      onProgress(65)
      const latinContext=first.some(l=>/[A-Z][a-ząćęłńóśźż]{2,}/u.test(l.text))
      const retry=first.filter(l=>
        /(?:\d+\s*\/\s*\w+|\d{2}[-.]\d{2}|,\s*(warsaw|poland)\b)/i.test(l.text)
        || /[23456789CFGHJMPQRVWX]{4}\s*\+\s*[23456789CFGHJMPQRVWX\p{Script=Cyrillic}]{2,3}/iu.test(l.text)
        || (l.large && (l.confidence<80 || (latinContext&&/\p{Script=Cyrillic}/u.test(l.text))))
        || (l.ink===2 && l.n>=9 && l.mid<page.height*.75 && l.confidence<77 && /[a-z]{3}/i.test(l.text)))
      const extra=[]
      for(const size of [13,19]){
        const rows=retry.filter(l=>(/\b(?:Warsaw|Poland)\b/i.test(l.text)?13:19)===size)
        if(rows.length)extra.push(...await recognize(page,rows,'pol',size).catch(()=>[]))
      }
      onProgress(85)
      const mixed=first.filter(l=>l.large&&/[іїєґ]/iu.test(l.text)&&/\p{Script=Latin}/u.test(l.text))
      const ukrainian=mixed.length?await recognize(page,mixed,'ukr',24).catch(()=>[]):[]
      const combined=first.map(l=>{
        const fixed=ukrainian.find(c=>c.t===l.t&&c.l===l.l&&!/\p{Script=Latin}/u.test(c.text)&&c.confidence>=65)
        if(fixed)return fixed
        const alt=extra.find(c=>c.t===l.t&&c.l===l.l)
        return {...l,alt:alt?.text,altConfidence:alt?.confidence}
      })
      const sig=selectPlace(combined)
      const ms=Math.round(performance.now()-started)
      return {sig,lines:combined,prepMs,firstMs,retryMs:ms-firstMs,retried:extra.length,ms,
        workerLoadMs:workerLoadMs.get('multi')||0}
    }catch(error){clear();throw error}
    finally{busy=false;if(disposed)clear();else timer=setTimeout(clear,75000)}
  }
  function warm(){
    if(disposed||busy)return
    clearTimeout(timer)
    timer=setTimeout(clear,75000)
    return getWorker('multi').catch(()=>null)
  }
  return {read,warm,close(){disposed=true;if(!busy)clear()}}
}
