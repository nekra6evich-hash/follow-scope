import test from 'node:test'
import assert from 'node:assert/strict'
import {findCandidates} from '../src/placeSearch.js'

test('A recognized landmark without a selected title avoids the generic search',async()=>{
  const original=globalThis.fetch,queries=[]
  globalThis.fetch=async input=>{
    const url=new URL(input);queries.push(url)
    const body=url.hostname.endsWith('wikipedia.org')?{query:{pages:{1:{pageid:1,
      title:'Skit w Odrynkach',coordinates:[{lat:52.98,lon:23.62}]}}}}:{features:[]}
    return {ok:true,json:async()=>body}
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
    if(url.hostname.endsWith('wikipedia.org'))return {ok:true,json:async()=>({query:{pages:{
      1:{pageid:1,title:'Skit w Odrynkach',description:'Prawosławny skit w Odrynkach',
        coordinates:[{lat:52.98,lon:23.62}]}
    }}})}
    if(url.hostname.includes('qlever'))return {ok:true,json:async()=>({results:{bindings:[]}})}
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
