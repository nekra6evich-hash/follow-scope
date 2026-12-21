import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'

test('Bundled OCR languages match their pinned hashes and decompress',()=>{
  const dir=new URL('../public/ocr-data-v1/',import.meta.url)
  const manifest=readFileSync(new URL('README.txt',dir),'utf8')
  for(const lang of ['pol','rus','ukr','eng']){
    const file=lang+'.traineddata.gz'
    const hash=manifest.split(/\r?\n/).find(line=>line.includes('  '+file+' '))?.split(' ')[0]
    const data=readFileSync(new URL(file,dir))
    assert.ok(hash)
    assert.equal(createHash('sha256').update(data).digest('hex'),hash)
    assert.ok(gunzipSync(data).length>1000)
  }
})
