import test from 'node:test'
import assert from 'node:assert/strict'
import {warsawPlaces} from '../src/warsaw.js'
import {findCandidates} from '../src/placeSearch.js'
import {listingFor} from '../src/addressRegistry.js'

test('A brand with a city but no address shows local branches without network requests',async()=>{
  const signals={city:'Warszawa',printedTitle:'Lidl',printedAddress:null,
    names:['Lidl'],addresses:[],business:{name:'Lidl',type:'brand'}}
  const original=globalThis.fetch
  let requests=0
  globalThis.fetch=async()=>{requests++;throw Error('Unexpected network request')}
  try{
    const hits=await findCandidates(signals)
    assert.ok(hits.length>1)
    assert.equal(requests,0)
    assert.ok(hits.every(hit=>hit.city==='Warszawa'&&hit.name==='Lidl'))
    assert.equal(listingFor({...signals,printedTitle:'ALDI'}),null)
  }finally{globalThis.fetch=original}
})

test('Multiple branches stay selectable only within the right city',async()=>{
  const s={city:'Warszawa',printedTitle:'Lidl'}
  assert.ok((await warsawPlaces(s)).length>1)
  assert.deepEqual(await warsawPlaces({...s,city:'Kraków'}),[])
})
test('Weak listing needs a nearby matching house', async()=>{
  const s={city:'Warszawa',printedTitle:'RollZa',printedAddress:{street:'Cybernetyki',house:'3A',fullAddress:'Cybernetyki 3A'}}
  assert.deepEqual(await warsawPlaces(s),[])
  const building={lat:52.174901,lng:20.999633,evidence:'building'}
  assert.equal((await warsawPlaces(s,building))[0].evidence,'overture')
  assert.deepEqual(await warsawPlaces(s,{...building,lat:52.19}),[])
  s.printedAddress.house='3'
  assert.deepEqual(await warsawPlaces(s,building),[])
})
test('Conflicting house numbers never move the pin', async()=>{
  const s={city:'Warszawa',printedTitle:'Rost Kebab',printedAddress:{street:'Powązkowska',house:'40/11',postcode:'01-797',fullAddress:'Powązkowska 40/11'}}
  const b={lat:52.2571835,lng:20.9672224,evidence:'building'}
  const [hit]=await warsawPlaces(s,b)
  assert.equal(hit.evidence,'unit-conflict')
  assert.equal(hit.lat,b.lat)
  assert.equal(hit.lng,b.lng)
  assert.deepEqual(await warsawPlaces(s),[])
})

test('A listed venue can use the nearby named map point with a conflicting unit',async()=>{
  const s={city:'Warszawa',printedTitle:'Rost Kebab',printedAddress:{street:'Powązkowska',house:'40/11',
    postcode:'01-797',fullAddress:'Powązkowska 40/11'}}
  const [hit]=await warsawPlaces(s,{lat:52.2571835,lng:20.9672224,evidence:'listing'})
  assert.equal(hit.evidence,'unit-conflict')
  assert.equal(hit.lat,52.257392)
  assert.deepEqual(await warsawPlaces(s,{lat:52.27,lng:20.9672,evidence:'listing'}),[])
})

test('A listing without a printed address only accepts the nearby matching branch',async()=>{
  const s={city:'Warszawa',printedTitle:'Alpaki Warszawa Dobre Miejsce'}
  const b={lat:52.11918,lng:21.01283,evidence:'listing'}
  assert.equal((await warsawPlaces(s,b))[0]?.name,s.printedTitle)
  assert.deepEqual(await warsawPlaces(s,{...b,lat:52.2}),[])
})

test('Localized hotel title and street abbreviations match the same address',async()=>{
  const signals={city:'Warszawa',printedTitle:'Отель Warszawa',printedAddress:{
    street:'Plac Powstańców Warszawy',house:'9',postcode:'00-039',fullAddress:'Plac Powstańców Warszawy 9'}}
  const [hit]=await warsawPlaces(signals,{lat:52.23564,lng:21.01232,evidence:'building'})
  assert.equal(hit?.name,'Hotel Warszawa')
  assert.deepEqual(await warsawPlaces({...signals,printedAddress:{...signals.printedAddress,house:'19'}}),[])
})

test('A shortened street name needs matching postcode and nearby building',async()=>{
  const signals={city:'Warszawa',printedTitle:'Lidl',printedAddress:{
    street:'Ludwika Rydygiera',house:'6',postcode:'01-793',fullAddress:'Ludwika Rydygiera 6'}}
  const building={lat:52.260067968,lng:20.979182549,evidence:'building'}
  assert.equal((await warsawPlaces(signals,building))[0]?.name,'Lidl')
  assert.deepEqual(await warsawPlaces(signals),[])
  assert.deepEqual(await warsawPlaces({...signals,printedAddress:{...signals.printedAddress,postcode:'00-111'}},building),[])
})

test('Early local lookup requires a postcode',async()=>{
  const signals={city:'Warszawa',printedTitle:'Hotel Warszawa',printedAddress:{
    street:'Plac Powstańców Warszawy',house:'9',fullAddress:'Plac Powstańców Warszawy 9'}}
  assert.deepEqual(await warsawPlaces(signals,undefined,true),[])
  signals.printedAddress.postcode='00-039'
  assert.equal((await warsawPlaces(signals,undefined,true))[0]?.name,'Hotel Warszawa')
})

test('A matching building does not verify a requested unit',async()=>{
  const signals={city:'Warszawa',printedTitle:'Hotel Warszawa',printedAddress:{
    street:'Plac Powstańców Warszawy',house:'9/12',postcode:'00-039',fullAddress:'Plac Powstańców Warszawy 9/12'}}
  const [hit]=await warsawPlaces(signals,{lat:52.23564,lng:21.01232,evidence:'building'})
  assert.equal(hit?.evidence,'named-building')
})
