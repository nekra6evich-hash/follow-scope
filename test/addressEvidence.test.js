import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {matchPlaces,validCoordinates,canAutoSave,routeDestination,safeSourceUrl,similarStreet,dedupePlaces} from '../src/placeMatch.js'
import {extractSignals,findCandidates} from '../src/placeSearch.js'

const extracted=extractSignals('Rost Kebab\nPowązkowska 40/11, 01-797 Warszawa')
const signals={...extracted,printedTitle:extracted.names[0],printedAddress:extracted.business}
const feature=properties=>({geometry:{type:'Point',coordinates:[20.96,52.25]},properties:{
  name:'Rost Kebab',street:'Powązkowska',city:'Warszawa',postcode:'01-797',countrycode:'pl',osm_type:'N',osm_id:123,...properties
}})

test('duplicate venue results merge without merging branches or units',()=>{
  const place={name:'Lidl',address:'ul. Sadowa 12, 01-123 Warszawa',city:'Warszawa',
    lat:52.25,lng:20.96,evidence:'name',sourceId:'N123'}
  const strong={...place,address:'Sadowa 12, 01-123 Warszawa',evidence:'named-address',sourceId:'N456'}
  assert.deepEqual(dedupePlaces([place,strong]),[strong])
  for(const other of [{...strong,address:'Sadowa 14, 01-123 Warszawa'},
    {...strong,address:'Sadowa 12/2, 01-123 Warszawa'},
    {...strong,lat:52.26},{...strong,name:'Other'},{...strong,evidence:'group'}])
    assert.equal(dedupePlaces([place,other]).length,2)
})

test('street spelling corrections require the same named place, city and house',()=>{
  assert.equal(similarStreet('ul. Daba','Dabaa'),false)
  assert.equal(similarStreet('Powązkowskaa','Powązkowska'),true)
  assert.equal(similarStreet('Powązkowsak','Powązkowska'),true)
  const s={...signals,printedTitle:'Rost Kebab',printedAddress:{street:'Powązkowsak',house:'40/11',city:'Warszawa'}}
  const hit=matchPlaces(s,[feature({housenumber:'40/11'})])[0]
  assert.equal(hit.evidence,'corrected')
  assert.equal(canAutoSave(hit,s),true)
  assert.deepEqual(matchPlaces(s,[feature({name:'Other',housenumber:'40/11'}),
    feature({city:'Kraków',housenumber:'40/11'}),feature({housenumber:'41/11'})]),[])
  assert.equal(canAutoSave({...hit,verifiedCorrection:false},s),false)
})

test('routes to the named venue when only the building is known',()=>{
  const place={name:'Fit Cake',address:'Powązkowska 40/U4',lat:52,lng:21}
  for(const evidence of ['listing','building','named-building','unit-conflict','corrected-building'])
    assert.equal(routeDestination({...place,evidence}),'Fit Cake, Powązkowska 40/U4')
  assert.equal(routeDestination({...place,evidence:'named-address'}),'52,21')
})

test('source links only accept public web protocols without credentials',()=>{
  assert.equal(safeSourceUrl('https://example.org/place'),'https://example.org/place')
  for(const value of ['javascript:alert(1)','data:text/html,test','https://user:pass@example.org',
    'https://127.1','https://[::1]','https://router.local','https://example.org:8443',''])
    assert.equal(safeSourceUrl(value),'')
})

test('invalid map coordinates cannot become a result',()=>{
  assert.equal(validCoordinates(91,21),false)
  assert.equal(validCoordinates(52,181),false)
  assert.equal(validCoordinates(NaN,21),false)
  const invalid=feature({housenumber:'40/11'})
  invalid.geometry.coordinates=[20.96,91]
  assert.deepEqual(matchPlaces(signals,[invalid]),[])
})

test('only confirmed single-place evidence can be saved automatically',()=>{
  const place={name:'Lidl',lat:52,lng:21,evidence:'named-address',city:'Warszawa',address:'Sadowa 6, Warszawa'}
  const s={printedTitle:'Lidl',city:'Warszawa',printedAddress:{street:'Sadowa',house:'6',city:'Warszawa'}}
  assert.equal(canAutoSave(place,s),true)
  for(const other of [{name:'Aldi'},{city:'Kraków'},{address:'Sadowa 16, Warszawa'},
    {address:'Sadowa 6/2, Warszawa'},{address:'Other 6, Warszawa'}])
    assert.equal(canAutoSave({...place,...other},s),false)
  assert.equal(canAutoSave({...place,evidence:'overture'},{printedTitle:'Lidl',city:'Warszawa',
    business:{type:'brand',name:'Lidl'}}),false)
  assert.equal(canAutoSave({...place,evidence:'name'},{printedTitle:'Lidl',business:{type:'brand'}}),false)
  for(const evidence of ['building','named-building','unit-conflict','nearby'])
    assert.equal(canAutoSave({...place,evidence},s),false)
  assert.equal(canAutoSave({...place,lat:91},s),false)
  assert.equal(canAutoSave({...place,evidence:'name'},s),false)
  assert.equal(canAutoSave({...place,evidence:'name'},{printedTitle:'Lidl'}),true)
  assert.equal(canAutoSave({...place,evidence:'name',city:''},{printedTitle:'Lidl',city:'Warszawa'}),false)
  assert.equal(canAutoSave({...place,evidence:'name'},{printedTitle:'Other'}),false)
  assert.equal(canAutoSave({...place,evidence:'documented'},s),true)
  assert.equal(canAutoSave({...place,evidence:'documented'},{...s,printedTitle:'Other'}),false)
  assert.equal(canAutoSave({...place,evidence:'documented'},{printedTitle:'Lidl'}),false)
  assert.equal(canAutoSave({name:'Kościół św. Dominika',matchedTitle:'Костёл Святого Доминика',
    lat:52,lng:21,evidence:'documented'},{printedTitle:'Костёл Святого Доминика',printedAddress:{house:'2'}}),true)
})

test('an address without a venue name can save only its own verified building',()=>{
  const s={printedTitle:'',printedAddress:{house:'9',fullAddress:'Downing Street 9'}}
  const c={name:'Downing Street 9',lat:51,lng:0,evidence:'building'}
  assert.equal(canAutoSave(c,s),true)
  assert.equal(canAutoSave({...c,name:'Other'},s),false)
})

test('an address-only screenshot resolves a building without inventing a venue',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async()=>(mockJsonResponse(async()=>({features:[{
    geometry:{type:'Point',coordinates:[-0.1276,51.5034]},
    properties:{street:'Downing Street',housenumber:'9',city:'London',countrycode:'gb'}
  }]})))
  try{
    const address={street:'Downing Street',house:'9',city:'London',fullAddress:'Downing Street 9, London'}
    const [hit]=await findCandidates({printedTitle:'',city:'London',printedAddress:address})
    assert.equal(hit?.evidence,'building')
    assert.equal(hit?.name,address.fullAddress)
  }finally{globalThis.fetch=original}
})

test('A different postcode or unit cannot prove the printed address',()=>{
  assert.deepEqual(matchPlaces(signals,[feature({housenumber:'40/12'}),feature({housenumber:'40',postcode:'00-111'})]),[])
  assert.equal(matchPlaces(signals,[feature({housenumber:'40'})])[0].evidence,'named-building')
  assert.equal(matchPlaces(signals,[feature({housenumber:'40/11'})])[0].evidence,'named-address')
})

test('A street-only result does not stop the building lookup',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async url=>{
    const u=new URL(url)
    const data=u.hostname==='photon.komoot.io'?{features:[feature({})]}:
      u.hostname==='services.gugik.gov.pl'?{results:[{city:'Warszawa',street:'Powązkowska',number:'40',code:'01-797',x:20.9672,y:52.2572}]}:
      u.hostname==='nominatim.openstreetmap.org'?[]:{}
    return mockJsonResponse(async()=>data)
  }
  try{
    const hits=await findCandidates({...signals,printedTitle:'Test Kebab',names:['Test Kebab'],
      business:{...signals.business,name:'Test Kebab'}})
    assert.ok(hits.length)
    assert.notEqual(hits[0].evidence,'street')
    assert.equal(hits[0].lat,52.2572)
  }finally{globalThis.fetch=original}
})

test('a validated Photon building is returned without public Nominatim',async()=>{
  const original=globalThis.fetch,nomQueries=[]
  const address={street:'Testowa',house:'8',postcode:'01-234',city:'Warszawa',
    fullAddress:'Testowa 8, 01-234 Warszawa'}
  globalThis.fetch=async input=>{
    const url=new URL(input),query=url.searchParams.get('q')
    if(url.hostname==='nominatim.openstreetmap.org')nomQueries.push(query)
    const features=url.hostname==='photon.komoot.io'&&query===address.fullAddress
      ?[{geometry:{type:'Point',coordinates:[21,52]},properties:{
        street:'Testowa',housenumber:'8',postcode:'01-234',city:'Warszawa',countrycode:'pl'}}]:[]
    return mockJsonResponse(async()=>({features,results:{bindings:[]}}))
  }
  try{
    const hits=await findCandidates({names:['Test Bistro'],
      city:'Warszawa',addresses:[address.fullAddress],
      business:{...address,name:'Test Bistro',type:'food',complete:true}})
    assert.ok(hits.length)
    assert.ok(!nomQueries.includes(address.fullAddress))
  }finally{globalThis.fetch=original}
})
