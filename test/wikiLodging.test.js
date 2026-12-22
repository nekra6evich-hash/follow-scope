import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {findCandidates} from '../src/placeSearch.js'

test('A historic building can resolve a hotel through its documented name',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input)
    const body=url.hostname==='pl.wikipedia.org'?{query:{pages:{1:{
      pageid:1,title:'Pałac w Krubkach-Górkach',extract:'Siedzibę majątku nazywano Testowisko.',
      coordinates:[{lat:52.297778,lon:21.387139}]
    }}}}:url.hostname==='photon.komoot.io'?{features:[]}:[]
    return mockJsonResponse(async()=>body)
  }
  try{
    const hits=await findCandidates({printedTitle:'Hotel Pałac Testowisko',names:['Hotel Pałac Testowisko'],
      city:'Poświętne',business:{name:'Hotel Pałac Testowisko',type:'lodging'},addresses:[],raw:'Hotel Pałac Testowisko'})
    assert.equal(hits[0]?.lat,52.297778)
    assert.equal(hits[0]?.credit,'Wikipedia')
  }finally{globalThis.fetch=original}
})

test('Unrelated Wikipedia pages cannot supply hotel coordinates',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input)
    const body=url.hostname==='pl.wikipedia.org'?{query:{pages:{1:{
      title:'Pałac w Innym Mieście',extract:'Inny obiekt.',coordinates:[{lat:50,lon:20}]
    }}}}:url.hostname==='photon.komoot.io'?{features:[]}:[]
    return mockJsonResponse(async()=>body)
  }
  try{
    const hits=await findCandidates({printedTitle:'Hotel Testowy Unikatowy',names:['Hotel Testowy Unikatowy'],
      business:{name:'Hotel Testowy Unikatowy',type:'lodging'},addresses:[],raw:'Hotel Testowy Unikatowy'})
    assert.deepEqual(hits,[])
  }finally{globalThis.fetch=original}
})

test('A group returns separate coordinates from its documented sections',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input)
    const source='=== Complex Osówka ===\n{{coord|50|40|22|N|16|25|14|E}}\n'
      +'=== Complex Włodarz ===\n{{coord|50|42|8|N|16|25|4|E}}\n'
      +'=== Complex Rzeczka ===\n{{coord|50|41|19|N|16|26|40|E}}'
    const body=url.hostname==='en.wikipedia.org'?{parse:{wikitext:{'*':source}}}:{features:[]}
    return mockJsonResponse(async()=>body)
  }
  try{
    const hits=await findCandidates({printedTitle:'Projekt Riese',names:['Projekt Riese'],addresses:[],
      rule:{kind:'group',names:['Projekt Riese Góry Sowie','Podziemne Miasto Osówka','Włodarz Projekt Riese','Kompleks Rzeczka']}})
    assert.equal(hits.length,3)
    assert.equal(new Set(hits.map(h=>h.lat)).size,3)
  }finally{globalThis.fetch=original}
})
