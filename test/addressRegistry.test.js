import test from 'node:test'
import assert from 'node:assert/strict'
import {listingFor,registryCandidate} from '../src/addressRegistry.js'

const address={city:'Warszawa',street:'Testowa',house:'8/12',postcode:'01-234'}
const request={printedAddress:address,printedTitle:'Test'}
const house={city:'Warszawa',street:'ulica Testowa',number:'8',code:'01-234',x:'21',y:'52'}
const lookup=async (...rows)=>registryCandidate(request,null,async()=>({results:rows}))

test('a documented chain branch requires its exact printed address',async()=>{
  const s={printedTitle:'Lidl',city:'Warszawa',business:{type:'brand'},printedAddress:{
    street:'Ludwika Rydygiera',house:'6',postcode:'01-793',city:'Warszawa'}}
  const listing=listingFor(s)
  assert.equal(listing?.verifiedVenue,true)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,house:'8'}}),null)
  assert.equal(listingFor({...s,printedAddress:null}),null)
  const result=await registryCandidate(s,listing,async()=>({results:[{
    city:'Warszawa',street:'ulica Ludwika Rydygiera',number:'6',code:'01-793',x:'20.97918',y:'52.26006'
  }]}))
  assert.equal(result?.evidence,'documented')
  assert.equal(result?.matchedTitle,'Lidl')
})

test('Unlisted business gets only a building and no invented unit',async()=>{
  const c=await lookup({...house,street:'ulica Mostowa'},house)
  assert.equal(c.evidence,'building')
  assert.equal(c.lat,52)
  assert.ok(!c.address.includes('/12'))
})
test('Reject conflicts, ambiguity, invalid coordinates and empty replies',async()=>{
  for(const different of [{city:'Kraków'},{number:'8A'},{code:'00-111'},{x:'0'},{street:'Testowa Nowa'}]){
    assert.equal(await lookup({...house,...different}),null)
  }
  assert.equal(await lookup(house,house),null)
  assert.equal(await registryCandidate(request,null,async()=>null),null)
})
test('A listing must not override another branch or unit',()=>{
  const s={printedTitle:'Rost Kebab',city:'Warszawa'}
  assert.equal(listingFor({...s,city:'Kraków'}),null)
  assert.equal(listingFor({...s,printedAddress:{...address,street:'Powązkowska',house:'40/U4'}}),null)
  assert.equal(listingFor(s).house,'40/11')
})

test('A documented lodging can be looked up without a printed city',()=>{
  assert.equal(listingFor({printedTitle:'Villa Brzozowy Gaj'})?.street,'Sadowa')
  assert.equal(listingFor({printedTitle:'Villa Brzozowy Gaj',city:'Warszawa'}),null)
  assert.equal(listingFor({printedTitle:'Marina Diana'})?.house,'24')
})

test('Venue listings match spaced names but never override a different unit',()=>{
  const s={printedTitle:'FitCake',city:'Warszawa',printedAddress:{
    street:'Powązkowska',house:'40/U4',city:'Warszawa'}}
  assert.equal(listingFor(s)?.name,'Fit Cake')
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,house:'40/U5'}}),null)
  assert.equal(listingFor({printedTitle:'ALDI',city:'Warszawa',printedAddress:{
    street:'Zygmunta Hubnera',house:'1',city:'Warszawa'}})?.street,'Zygmunta Hübnera')
})

test('A documented venue uses its own mapped point without a geocoder',async()=>{
  const s={printedTitle:'Kajaki Piaseczno Jacek Andrzejak',city:'Piaseczno',printedAddress:{
    street:'aleja Brzóz',house:'39',city:'Piaseczno',postcode:'05-500'}}
  const listing=listingFor(s)
  const result=await registryCandidate(s,listing,()=>{throw Error('Unexpected request')})
  assert.equal(result.evidence,'documented')
  assert.equal(result.lat,52.0514519)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,house:'40'}}),null)
})

test('Official chain coordinates require the correct branch and postcode',async()=>{
  const s={printedTitle:'ALDI',business:{type:'brand'},city:'Warszawa',printedAddress:{
    street:'Zygmunta Hubnera',house:'1',city:'Warszawa',postcode:'01-756'}}
  const hit=await registryCandidate(s,listingFor(s),()=>{throw Error('Unexpected request')})
  assert.equal(hit.credit,'ALDI')
  assert.equal(hit.lat,52.25761304)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,postcode:'00-111'}}),null)
  assert.equal(listingFor({printedTitle:'ALDI',business:{type:'brand'}}),null)
})

test('Venue coordinates retain their own source and reject conflicting addresses',async()=>{
  const s={printedTitle:'FitCake',city:'Warszawa',printedAddress:{street:'Powązkowska',house:'40/U4',
    postcode:'01-797',city:'Warszawa'}}
  const hit=await registryCandidate(s,listingFor(s),()=>{throw Error('Unexpected request')})
  assert.equal(hit.evidence,'documented')
  assert.equal(hit.credit,'Vegan Guide')
  assert.match(hit.source,/vegan-guide/)
  assert.equal(hit.lng,20.967222)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,house:'40/U5'}}),null)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,postcode:'00-111'}}),null)
})

test('A translated church name and corrected street require the same house and city',async()=>{
  const s={printedTitle:'Костёл Святого Доминика',city:'Warszawa',printedAddress:{
    street:'ul Dominikojska',house:'2',city:'Warszawa'}}
  const hit=await registryCandidate(s,listingFor(s),()=>{throw Error('Unexpected request')})
  assert.equal(hit.name,'Kościół św. Dominika')
  assert.equal(hit.matchedTitle,s.printedTitle)
  assert.equal(listingFor({...s,printedAddress:{...s.printedAddress,house:'3'}}),null)
  assert.equal(listingFor({...s,city:'Kraków',printedAddress:{...s.printedAddress,city:'Kraków'}}),null)
})

test('A unique Polish address can be found without a printed postcode',async()=>{
  const s={printedTitle:'Hotel Warszawa',city:'Warszawa',
    printedAddress:{street:'Plac Powstańców Warszawy',house:'9'}}
  const result=await registryCandidate(s,null,async()=>({results:[{
    city:'Warszawa',street:'Plac Powstańców Warszawy',number:'9',code:'00-039',x:21.01265,y:52.23571
  }]}))
  assert.equal(result.evidence,'building')
  assert.match(result.address,/00-039/)
})

test('A common OCR street spelling is corrected and marked',async()=>{
  const s={printedTitle:'Kościół',city:'Warszawa',printedAddress:{street:'ul Dominikojska',house:'2'}}
  const result=await registryCandidate(s,null,async url=>{
    assert.match(decodeURIComponent(url),/Dominikańska/)
    return {results:[{city:'Warszawa',street:'ulica Dominikańska',number:'2',code:'02-738',x:21.0361,y:52.1755}]}
  })
  assert.equal(result.evidence,'corrected-building')
})
