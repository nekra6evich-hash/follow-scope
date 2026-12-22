import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const tesseractRequire=createRequire(require.resolve('tesseract.js'))

export default {
  base: '/follow-scope/',
  plugins: [react(), tailwindcss(), {
    name: 'production-content-policy',
    apply: 'build',
    transformIndexHtml() {
      return [{tag: 'meta', injectTo: 'head-prepend', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; " +
          "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.de; " +
          "connect-src 'self' https://photon.komoot.io https://*.wikipedia.org https://www.wikidata.org " +
          "https://qlever.cs.uni-freiburg.de https://qlever.dev https://services.gugik.gov.pl; object-src 'none'; base-uri 'self'; form-action 'none'"
      }}]
    }
  }],
  resolve:{alias:[
    {find:/^@ocr-worker(?=\?|$)/,replacement:require.resolve('tesseract.js/dist/worker.min.js')},
    {find:/^@ocr-relaxed(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js')},
    {find:/^@ocr-simd(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-simd-lstm.wasm.js')},
    {find:/^@ocr-scalar(?=\?|$)/,replacement:tesseractRequire.resolve('tesseract.js-core/tesseract-core-lstm.wasm.js')},
    {find:'@ocr-features',replacement:tesseractRequire.resolve('wasm-feature-detect')}
  ]},
}
