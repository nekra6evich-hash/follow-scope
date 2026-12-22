import test from 'node:test'
import assert from 'node:assert/strict'
import {indexNames,indexPoint,searchOsmIndex,fetchOsmIndex} from '../src/osmIndex.js'
import {canAutoSave} from '../src/placeMatch.js'

test('OSM accepts a street typo only with matching venue, city and full house',async()=>{
  const signals={printedTitle:'Rost Kebab',names:['Rost Kebab'],city:'Warszawa',
    printedAddress:{street:'Powązkowsak',house:'40/11',city:'Warszawa',postcode:'01-797'}}
  const row={name:{value:'Rost Kebab'},matched:{value:'Rost Kebab'},
    element:{value:'https://www.openstreetmap.org/node/123'},geometry:{value:'POINT(20.96 52.25)'},
    street:{value:'Powązkowska'},house:{value:'40/11'},city:{value:'Warszawa'},postcode:{value:'01-797'}}
  const search=async r=>searchOsmIndex(signals,async()=>({results:{bindings:[r]}}),null)
  const [hit]=await search(row)
  assert.equal(hit.evidence,'corrected')
  assert.equal(canAutoSave(hit,signals),true)
  for(const bad of [{house:{value:'40/12'}},{city:{value:'Kraków'}},{postcode:{value:'00-111'}},
    {matched:{value:'Other'}}])assert.deepEqual(await search({...row,...bad}),[])
})

test('Lodging names include local variants and map geometry stays valid',()=>{
  assert.ok(indexNames({business:{name:'Villa Brzozowy Gaj',type:'lodging'}}).includes('Pensjonat Brzozowy Gaj'))
  assert.deepEqual(indexPoint('POINT(15.7596 50.7819)'),{lng:15.7596,lat:50.7819})
  assert.equal(indexPoint('LINESTRING(1 2,3 4)'),null)
  assert.equal(indexPoint('POINT(200 100)'),null)
})

test('Brand and food searches include case and spacing variants',()=>{
  assert.ok(indexNames({business:{name:'ALDI',type:'brand'}}).includes('Aldi'))
  assert.ok(indexNames({business:{name:'FitCake',type:'food'}}).includes('Fit Cake'))
  assert.deepEqual(indexNames({business:{name:'FitCake',type:'landmark'}}),['FitCake'])
})

test('Index accepts only requested names and OSM IDs',async()=>{
  const signals={printedTitle:'Marina Diana',business:{name:'Marina Diana',type:'lodging'}}
  const row={name:{value:'Marina Diana'},element:{value:'https://www.openstreetmap.org/way/283165608'},
    geometry:{value:'POLYGON((21 52,22 52,22 53,21 52))'}}
  const hits=await searchOsmIndex(signals,async()=>({results:{bindings:[row,
    {...row,name:{value:'Other'}},{...row,element:{value:'https://example.com/way/1'}}]}}))
  assert.equal(hits.length,1)
  assert.equal(hits[0].evidence,'name')
  assert.equal(hits[0].address,'')
})

test('Official OSM name can identify a place with a shorter display name',async()=>{
  const signals={printedTitle:'Emigration Museum Gdynia',city:'Gdynia',
    rule:{kind:'landmark',names:['Muzeum Emigracji w Gdyni']}}
  const hits=await searchOsmIndex(signals,async()=>({results:{bindings:[{
    name:{value:'Muzeum Emigracji'},matched:{value:'Muzeum Emigracji w Gdyni'},
    element:{value:'https://www.openstreetmap.org/node/4166264453'},
    geometry:{value:'POINT(18.5483912 54.5330528)'}
  }]}}))
  assert.equal(hits[0]?.name,'Muzeum Emigracji w Gdyni')
})

test('A service without address tags is marked approximate',async()=>{
  const signals={city:'Piaseczno',printedTitle:'Kajaki Piaseczno Jacek Andrzejak',
    business:{name:'Kajaki Piaseczno Jacek Andrzejak',type:'service'},
    printedAddress:{street:'aleja Brzóz',house:'39',city:'Piaseczno'}}
  const row={name:{value:'Kajaki Piaseczno'},element:{value:'https://www.openstreetmap.org/node/5176417406'},
    geometry:{value:'POINT(21.0252871 52.0514638)'}}
  const hits=await searchOsmIndex(signals,async()=>({results:{bindings:[row]}}))
  assert.equal(hits[0]?.evidence,'nearby')
  assert.equal(hits[0]?.address,'')
})

test('Address searches constrain the index by house number',async()=>{
  let query=''
  await searchOsmIndex({printedTitle:'Lidl',city:'Warszawa',business:{name:'Lidl',type:'brand'},
    printedAddress:{street:'Ludwika Rydygiera',house:'6',city:'Warszawa'}},async url=>{
    query=new URL(url).searchParams.get('query')
    return {results:{bindings:[]}}
  })
  assert.match(query,/STR\(\?house\) IN \("6"\)/)
  assert.match(query,/Key:name:ru/)
  assert.match(query,/Key:name:uk/)
})

test('A conflicting postcode rejects an otherwise matching venue',async()=>{
  const signals={printedTitle:'Lidl',city:'Warszawa',business:{name:'Lidl',type:'brand'},
    printedAddress:{street:'Ludwika Rydygiera',house:'6',city:'Warszawa',postcode:'01-793'}}
  const row={name:{value:'Lidl'},element:{value:'https://www.openstreetmap.org/node/123'},
    geometry:{value:'POINT(20.98 52.26)'},street:{value:'Ludwika Rydygiera'},
    house:{value:'6'},city:{value:'Warszawa'},postcode:{value:'00-111'}}
  const search=()=>searchOsmIndex(signals,async()=>({results:{bindings:[row]}}))
  assert.deepEqual(await search(),[])
  row.postcode.value='01-793'
  assert.equal((await search())[0]?.evidence,'named-address')
})

test('A failed index ingress uses the free alternate address',async()=>{
  const hosts=[]
  const result=await fetchOsmIndex('SELECT * WHERE {}',async url=>{
    const host=new URL(url).hostname
    hosts.push(host)
    return host==='qlever.dev'?{results:{bindings:[]}}:null
  })
  assert.deepEqual(hosts,['qlever.cs.uni-freiburg.de','qlever.dev'])
  assert.deepEqual(result,{results:{bindings:[]}})
})

test('A fast failure starts the alternate without waiting for the delay',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const hosts=[]
  const result=await fetchOsmIndex('SELECT * WHERE {}',async url=>{
    const host=new URL(url).hostname
    hosts.push(host)
    return host==='qlever.dev'?{results:{bindings:[]}}:null
  })
  assert.deepEqual(hosts,['qlever.cs.uni-freiburg.de','qlever.dev'])
  assert.deepEqual(result,{results:{bindings:[]}})
})

test('Successful OSM matches can be reused locally without a network request',async()=>{
  const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}
  const signals={printedTitle:'Marina Diana',business:{name:'Marina Diana',type:'lodging'}}
  let calls=0
  const fetchJson=async()=>{calls++;return {results:{bindings:[{
    name:{value:'Marina Diana'},element:{value:'https://www.openstreetmap.org/way/283165608'},
    geometry:{value:'POINT(21.0638 52.4502)'}
  }]}}}
  const first=await searchOsmIndex(signals,fetchJson,storage)
  const second=await searchOsmIndex(signals,fetchJson,storage)
  assert.deepEqual(second,first)
  assert.equal(calls,1)
})
