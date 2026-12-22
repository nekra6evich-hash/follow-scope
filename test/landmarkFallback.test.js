import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {findCandidates} from '../src/placeSearch.js'

test('an exact landmark can finish while the OSM index is slow',async()=>{
  const original=globalThis.fetch
  let release
  const slow=new Promise(resolve=>{release=()=>resolve(mockJsonResponse(async()=>({results:{bindings:[]}})))})
  globalThis.fetch=async input=>{
    const url=new URL(input)
    if(url.hostname.includes('qlever'))return slow
    if(url.hostname.endsWith('wikipedia.org'))return mockJsonResponse(async()=>({query:{pages:{
      1:{pageid:1,title:'Zamek w Niemodlinie',coordinates:[{lat:50.64,lon:17.62}]}
    }}}))
    return mockJsonResponse(async()=>({features:[]}))
  }
  try{
    const signals={printedTitle:'Zamek w Niemodlinie',names:['Zamek w Niemodlinie'],
      city:'Niemodlin',rule:{kind:'landmark',names:['Zamek w Niemodlinie']}}
    const hits=await Promise.race([findCandidates(signals),new Promise(resolve=>setTimeout(()=>resolve(null),500))])
    assert.equal(hits?.[0]?.name,'Zamek w Niemodlinie')
  }finally{release();globalThis.fetch=original}
})

test('A recognized landmark without a selected title avoids the generic search',async()=>{
  const original=globalThis.fetch,queries=[]
  globalThis.fetch=async input=>{
    const url=new URL(input);queries.push(url)
    const body=url.hostname.endsWith('wikipedia.org')?{query:{pages:{1:{pageid:1,
      title:'Skit w Odrynkach',coordinates:[{lat:52.98,lon:23.62}]}}}}:{features:[]}
    return mockJsonResponse(async()=>body)
  }
  try{
    const hits=await findCandidates({names:['Skit w Odrynkach'],addresses:['OCR noise'],
      rule:{kind:'landmark',names:['Skit w Odrynkach'],city:'Odrynki'}})
    assert.equal(hits[0]?.name,'Skit w Odrynkach')
    assert.ok(queries.length<10)
  }finally{globalThis.fetch=original}
})

test('A landmark uses bounded Wikipedia searches when map sources fail',async()=>{
  const original=globalThis.fetch, hosts=[]
  globalThis.fetch=async input=>{
    const url=new URL(input);hosts.push(url.hostname)
    if(url.hostname.endsWith('wikipedia.org'))return mockJsonResponse(async()=>({query:{pages:{
      1:{pageid:1,title:'Skit w Odrynkach',description:'Prawosławny skit w Odrynkach',
        coordinates:[{lat:52.98,lon:23.62}]}
    }}}))
    if(url.hostname.includes('qlever'))return mockJsonResponse(async()=>({results:{bindings:[]}}))
    return {ok:false,status:503}
  }
  try{
    const hits=await findCandidates({printedTitle:'Skit w Odrynkach',names:['Skit w Odrynkach'],
      addresses:[],city:'Odrynki',rule:{kind:'landmark',names:['Skit w Odrynkach']}})
    assert.equal(hits[0]?.name,'Skit w Odrynkach')
    assert.ok(hosts.filter(h=>h.endsWith('wikipedia.org')).length<=2)
    assert.ok(!hosts.includes('nominatim.openstreetmap.org'))
  }finally{globalThis.fetch=original}
})
