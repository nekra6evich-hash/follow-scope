import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlacesImport,validateStoredPlaces} from '../src/importPlaces.js'
import {indexPoint} from '../src/osmIndex.js'
import {readLimitedJson} from '../src/limitedJson.js'
import {checkImageSize,checkBitmapSize} from '../src/imageLimits.js'

test('empty imports cannot erase places and old remote images are removed',()=>{
  assert.throws(()=>parsePlacesImport('[]'))
  const [place]=validateStoredPlaces([{id:1,name:'Cafe',lat:52,lng:21,
    screenshot:'https://example.org/tracker',source:'javascript:alert(1)'}])
  assert.equal(place.screenshot,'')
  assert.equal(place.source,'')
  assert.throws(()=>validateStoredPlaces([null]))
  assert.deepEqual(validateStoredPlaces([]),[])
})

test('large geometries and invalid bitmap dimensions are rejected',async()=>{
  assert.equal(indexPoint('POLYGON(('+('21 52,'.repeat(150000))+'21 52))'),null)
  assert.deepEqual(indexPoint('POINT(21 52)'),{lng:21,lat:52})
  assert.throws(()=>checkBitmapSize(10000,10000))
  const png=new Uint8Array(24),view=new DataView(png.buffer)
  view.setUint32(0,0x89504e47);view.setUint32(12,0x49484452)
  view.setUint32(16,100000);view.setUint32(20,100000)
  await assert.rejects(checkImageSize(new Blob([png])))
})

test('unknown image headers and oversized HEIF dimensions are rejected before decoding',async()=>{
  await assert.rejects(checkImageSize(new Blob(['<svg>not a screenshot</svg>'])))
  const b=new Uint8Array(48),v=new DataView(b.buffer),put=(i,s)=>b.set(new TextEncoder().encode(s),i)
  v.setUint32(0,16);put(4,'ftyp');put(8,'heic')
  v.setUint32(24,20);put(28,'ispe');v.setUint32(36,100000);v.setUint32(40,100000)
  await assert.rejects(checkImageSize(new Blob([b])))
  v.setUint32(36,640);v.setUint32(40,480)
  await checkImageSize(new Blob([b]))
})

test('response limits apply with and without Content-Length',async()=>{
  assert.deepEqual(await readLimitedJson(new Response('{"ok":true}'),20),{ok:true})
  await assert.rejects(readLimitedJson(new Response('123456'),4))
  await assert.rejects(readLimitedJson(new Response('1',{headers:{'content-length':'100'}}),4))
})
