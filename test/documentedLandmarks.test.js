import test from 'node:test'
import assert from 'node:assert/strict'
import {findCandidates} from '../src/placeSearch.js'
import {canAutoSave} from '../src/placeMatch.js'
import {listingFor,registryCandidate} from '../src/addressRegistry.js'

test('verified landmarks use their documented point without a network request',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async()=>{throw Error('Unexpected request')}
  try{
    for(const [title,city,name] of [
      ['Muzeum Zabawek w Karpaczu','Karpacz','Miejskie Muzeum Zabawek w Karpaczu'],
      ['Emigration Museum Gdynia','Gdynia','Muzeum Emigracji w Gdyni'],
      ['Hotel Pałac Alexandrinum - Poświętne','Poświętne','Hotel Pałac Alexandrinum'],
      ['Skit w Odrynkach','Odrynki','Skit w Odrynkach'],
      ['Morskie Oko','Zakopane','Morskie Oko']
    ]){
      const signals={printedTitle:title,city,raw:title+' '+city,names:[title],rule:{kind:'landmark'}}
      const [hit]=await findCandidates(signals)
      assert.equal(hit.name,name)
      assert.equal(hit.verifiedPlace,true)
      assert.equal(canAutoSave(hit,signals),true)
      assert.equal(canAutoSave(hit,{...signals,city:'Berlin'}),false)
    }
  }finally{globalThis.fetch=original}
})

test('a documented venue address can be used without a printed house',async()=>{
  const signals={printedTitle:'Villa Brzozowy Gaj',names:['Villa Brzozowy Gaj']}
  const listing=listingFor(signals)
  const hit=await registryCandidate(signals,listing,async()=>({results:{
    1:{city:'Karpacz',street:'Sadowa',number:'2',code:'58-540',x:15.7596,y:50.78183}
  }}))
  assert.equal(hit.verifiedAddress,true)
  assert.equal(canAutoSave(hit,signals),true)
  assert.equal(canAutoSave(hit,{...signals,printedTitle:'Other'}),false)
  assert.equal(listingFor({...signals,city:'Berlin'}),null)
})

test('a documented landmark retains verification when its city is inflected',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async()=>{throw Error('Unexpected request')}
  try{
    const signals={printedTitle:'Skit w Odrynkach',raw:'Skit w Odrynkach',city:'Odrynki',
      names:['Skit w Odrynkach'],rule:{kind:'landmark',names:['Skit w Odrynkach']}}
    const [hit]=await findCandidates(signals)
    assert.equal(hit?.verifiedPlace,true)
    assert.equal(canAutoSave(hit,signals),true)
  }finally{globalThis.fetch=original}
})
