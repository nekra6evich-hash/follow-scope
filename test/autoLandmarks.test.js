import test from 'node:test'
import assert from 'node:assert/strict'
import {canAutoSave} from '../src/placeMatch.js'

test('verified map landmark aliases and decoded location codes can be saved',()=>{
  const hit={name:'Zamek w Niemodlinie',city:'Niemodlin',lat:50.64,lng:17.62,evidence:'name',sourceId:'R3522699'}
  const signals={printedTitle:'Zamek Książęcy w Niemodlinie',city:'Niemodlin'}
  assert.equal(canAutoSave(hit,signals),true)
  assert.equal(canAutoSave({...hit,sourceId:'wikipedia:123'},signals),true)
  assert.equal(canAutoSave({...hit,city:'Berlin'},signals),false)
  assert.equal(canAutoSave({...hit,sourceId:''},signals),false)
  const lake={...hit,name:'Czarny Staw pod Rysami',city:'Brzegi',coordinateCode:'53RF+4F'}
  const code={printedTitle:'Czarny Staw under Rysy',city:'Zakopane',locationCode:'53RF+4F',
    rule:{kind:'landmark',names:['Czarny Staw pod Rysami']}}
  assert.equal(canAutoSave(lake,code),true)
  assert.equal(canAutoSave({...lake,sourceId:'wikipedia:456'},code),true)
  assert.equal(canAutoSave({...lake,coordinateCode:'AAAA'},code),false)
})
