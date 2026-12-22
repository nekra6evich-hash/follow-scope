import test from 'node:test'
import assert from 'node:assert/strict'
import {createReader} from '../src/reader.js'

test('Opening the upload dialog warms one worker and releases it on close',async()=>{
  let created=0,terminated=0
  const reader=createReader(async()=>{
    created++
    return {setParameters:async()=>{},terminate:async()=>{terminated++}}
  })
  await Promise.all([reader.warm(),reader.warm()])
  assert.equal(created,1)
  reader.close()
  await Promise.resolve()
  assert.equal(terminated,1)
  assert.equal(reader.warm(),undefined)
})
