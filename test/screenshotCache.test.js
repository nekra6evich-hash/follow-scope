import test from 'node:test'
import assert from 'node:assert/strict'
import {webcrypto} from 'node:crypto'
import {hashScreenshot,savedForScreenshot} from '../src/screenshotCache.js'

test('Only the identical original file reopens one saved place',async()=>{
  const hash=await hashScreenshot(new Blob(['screenshot']),webcrypto)
  const other=await hashScreenshot(new Blob(['different']),webcrypto)
  const place={id:1,lat:52,lng:21,screenshotHash:hash}
  assert.notEqual(hash,other)
  assert.equal(savedForScreenshot([place],hash),place)
  assert.equal(savedForScreenshot([place],other),null)
  assert.equal(savedForScreenshot([place,{...place,id:2}],hash),null)
  assert.equal(savedForScreenshot([{...place,lat:NaN}],hash),null)
  assert.equal(await hashScreenshot(new Blob(['x']),null),null)
})
