import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const tesseractRequire=createRequire(require.resolve('tesseract.js'))

export default {
  base: '/follow-scope/',
  plugins: [react(), tailwindcss()],
  resolve:{alias:[
    {find:/^@ocr-worker(?=\?|$)/,replacement:require.resolve('tesseract.js/dist/worker.min.js')},
    {find:/^@ocr-relaxed(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js')},
    {find:/^@ocr-simd(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-simd-lstm.wasm.js')},
    {find:/^@ocr-scalar(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-lstm.wasm.js')},
    {find:'@ocr-features',replacement:tesseractRequire.resolve('wasm-feature-detect')}
  ]},
}
