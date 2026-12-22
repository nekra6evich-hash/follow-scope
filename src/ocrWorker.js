import {createWorker as createTesseractWorker} from 'tesseract.js'
import {simd,relaxedSimd} from '@ocr-features'
import workerUrl from '@ocr-worker?url'
import relaxedUrl from '@ocr-relaxed?url'
import simdUrl from '@ocr-simd?url'
import scalarUrl from '@ocr-scalar?url'

// Serve the engine and language data from the same origin as the app.
export async function createWorker(languages,mode,options={}){
  const core=await relaxedSimd()?relaxedUrl:await simd()?simdUrl:scalarUrl
  const absolute=url=>new URL(url,window.location.href).href
  return createTesseractWorker(languages,mode,{
    ...options,workerBlobURL:false,workerPath:absolute(workerUrl),corePath:absolute(core),
    langPath:new URL(import.meta.env.BASE_URL+'ocr-data-v1/',window.location.origin).href
  })
}
