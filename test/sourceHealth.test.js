import test from 'node:test'
import assert from 'node:assert/strict'
import {createSourceHealth,createResponseCache} from '../src/sourceHealth.js'

test('response cache expires empty results sooner and stays bounded',()=>{
  let time=0
  const cache=createResponseCache(()=>time)
  cache.set('empty',{features:[]});cache.set('hit',{features:[1]})
  time=30001
  assert.equal(cache.get('empty'),undefined)
  assert.deepEqual(cache.get('hit'),{features:[1]})
  for(let i=0;i<128;i++)cache.set(String(i),[i])
  assert.equal(cache.get('hit'),undefined)
  time=330002
  assert.equal(cache.get('127'),undefined)
})

test('only repeated recent timeouts pause a source temporarily',()=>{
  let time=100
  const health=createSourceHealth(()=>time)
  health.timeout('photon')
  assert.equal(health.blocked('photon'),false)
  time+=500
  health.timeout('photon')
  assert.equal(health.blocked('photon'),true)
  assert.equal(health.blocked('photon:another-place'),false)
  assert.equal(health.blocked('other'),false)
  time+=4001
  assert.equal(health.blocked('photon'),false)
  health.success('photon')
  health.timeout('photon')
  assert.equal(health.blocked('photon'),false)
})
