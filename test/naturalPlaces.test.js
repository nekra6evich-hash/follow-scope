import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {matchPlaces,naturalDescriptionMatches,preferExactNatural} from '../src/placeMatch.js'
import {shortCodePoint,matchesLocationPostcode} from '../src/locationCode.js'
import {mergeRieseSites,collectRieseSites,findCandidates} from '../src/placeSearch.js'
import {canAutoSave} from '../src/placeMatch.js'

test('Riese offers three documented sites without a network request',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async()=>{throw Error('Unexpected request')}
  try{
    const hits=await findCandidates({printedTitle:'Projekt Riese Góry Sowie',
      names:['Projekt Riese Góry Sowie'],rule:{kind:'group',
        names:['Projekt Riese Góry Sowie','Podziemne Miasto Osówka','Włodarz Projekt Riese','Kompleks Rzeczka']}})
    assert.equal(hits.length,3)
    assert.ok(hits.every(hit=>hit.evidence==='group'&&Number.isFinite(hit.lat)&&Number.isFinite(hit.lng)))
    assert.equal(new Set(hits.map(hit=>hit.sourceId)).size,3)
  }finally{globalThis.fetch=original}
})

test('Riese keeps distinct sites from both sources without duplicate pins',()=>{
  const map=[{name:'Kompleks Włodarz',lat:1}],wiki=[
    {name:'Włodarz',lat:2},{name:'Podziemne Miasto Osówka',lat:3},{name:'Kompleks Rzeczka',lat:4}
  ]
  assert.deepEqual(mergeRieseSites(map,wiki),[map[0],wiki[1],wiki[2]])
})

test('a complete Riese result does not wait for the other source',async()=>{
  const sites=['Osówka','Włodarz','Rzeczka'].map(name=>({name}))
  assert.deepEqual(await collectRieseSites(Promise.resolve(sites),new Promise(()=>{})),sites)
  assert.deepEqual(await collectRieseSites(Promise.reject(Error('offline')),Promise.resolve(sites.slice(0,1))),sites.slice(0,1))
})

test('a conflicting postcode cannot validate a location code',()=>{
  assert.equal(matchesLocationPostcode('34-500','34-500 Zakopane'),true)
  assert.equal(matchesLocationPostcode('34-500','30-001 Kraków'),false)
  assert.equal(matchesLocationPostcode('34-500','Tatry'),true)
})

const feature=(name,key,value)=>({properties:{name,osm_key:key,osm_value:value,osm_type:'W',osm_id:1},geometry:{type:'Point',coordinates:[20,52]}})
test('natural title search accepts a matching disambiguated article',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input),search=url.hostname==='uk.wikipedia.org'&&url.searchParams.has('gsrsearch')
    return mockJsonResponse(async()=>({features:[],query:{pages:search?{1:{pageid:1,
      title:'Пулемецьке (озеро)',coordinates:[{lat:51.5,lon:23.8}]}}:{}}}))
  }
  try{
    const [hit]=await findCandidates({printedTitle:'Озеро Пулемецьке',names:['Озеро Пулемецьке'],addresses:[]})
    assert.equal(hit?.name,'Пулемецьке (озеро)')
    assert.equal(hit?.requiresChoice,true)
  }finally{globalThis.fetch=original}
})
test('an unfamiliar natural place can use exact multilingual titles without a rule',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input)
    const pages=url.hostname==='uk.wikipedia.org'&&url.searchParams.get('titles')==='Озеро Світязь'
      ?{1:{pageid:1,title:'Озеро Світязь',description:'озеро в Україні',coordinates:[{lat:51.49,lon:23.83}]}}:{}
    return mockJsonResponse(async()=>({query:{pages},features:[]}))
  }
  try{
    const hits=await findCandidates({printedTitle:'Озеро Світязь',names:['Озеро Світязь'],addresses:[]})
    assert.equal(hits[0]?.name,'Озеро Світязь')
    assert.equal(hits[0]?.lat,51.49)
    assert.equal(canAutoSave(hits[0],{printedTitle:'Озеро Світязь'}),false)
  }finally{globalThis.fetch=original}
})
test('exact Wikipedia title and printed location code resolve a natural place',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async url=>(mockJsonResponse(async()=>String(url).includes('titles=')?{
    query:{pages:{77257:{pageid:77257,title:'Czarny Staw pod Rysami',
      description:'tatrzańskie jezioro w Dolinie Rybiego Potoku, Polska',
      coordinates:[{lat:49.188889,lon:20.076944}]}}}}:{}))
  try{
    const [hit]=await findCandidates({printedTitle:'Czarny Staw under Rysy',
      names:['Czarny Staw pod Rysami'],locationCode:'53RF+4F',locationPostcode:'34-500',
      rule:{kind:'landmark',names:['Czarny Staw pod Rysami']}})
    assert.equal(hit.coordinateCode,'53RF+4F')
    assert.equal(hit.address,'34-500')
    assert.ok(Math.abs(hit.lat-49.1903125)<.000001)
  }finally{globalThis.fetch=original}
})
test('short location codes recover a nearby cell and reject distant or invalid codes',()=>{
  const point=shortCodePoint('53RF+4F',49.188889,20.076944)
  assert.ok(Math.abs(point.lat-49.1903125)<.000001)
  assert.ok(Math.abs(point.lng-20.0736875)<.000001)
  assert.equal(shortCodePoint('53RF+4E',49.188889,20.076944),null)
  assert.equal(shortCodePoint('2222+22',49.188889,20.076944),null)
})

test('Czarny Staw code agrees with the independent PTTK lake location',()=>{
  // https://malopolska.szlaki.pttk.pl/1523-pttk-malopolska-czarny-staw-pod-rysami
  const point=shortCodePoint('53RF+4F',49.18833,20.07611)
  assert.ok(point)
  const meters=Math.hypot((point.lat-49.190333)*111320,
    (point.lng-20.073872)*111320*Math.cos(point.lat*Math.PI/180))
  assert.ok(meters<30)
})
test('Wikipedia alternatives must describe the requested natural feature',()=>{
  assert.equal(naturalDescriptionMatches('Morskie Oko','jezioro w Tatrach'),true)
  assert.equal(naturalDescriptionMatches('Morskie Oko','polski teatr rewiowy'),false)
  assert.equal(naturalDescriptionMatches('Las Kabacki','forest in Warsaw'),true)
  assert.equal(naturalDescriptionMatches('Park Narodowy','restaurant'),false)
  assert.equal(naturalDescriptionMatches('Hotel Test','hotel'),true)
  const hits=[{name:'Morskie Oko'},{name:'Morskie Oko (Sopot)'}]
  assert.deepEqual(preferExactNatural('Morskie Oko',['Morskie Oko'],hits),[hits[0]])
  assert.deepEqual(preferExactNatural('Morskie Oko',['Morskie Oko'],hits.slice(1)),hits.slice(1))
})
test('A forest cannot resolve to a street of the same name',()=>{
  const s={names:['Las Kabacki'],printedTitle:'Las Kabacki'}
  assert.equal(matchPlaces(s,[feature('Las Kabacki','highway','residential')]).length,0)
  assert.equal(matchPlaces(s,[feature('Las Kabacki','landuse','forest')]).length,1)
})
test('A lake cannot resolve to a restaurant of the same name',()=>{
  const s={names:['Jezioro Testowe'],printedTitle:'Jezioro Testowe'}
  assert.equal(matchPlaces(s,[feature('Jezioro Testowe','amenity','restaurant')]).length,0)
  assert.equal(matchPlaces(s,[feature('Jezioro Testowe','natural','lake')]).length,1)
})

test('a translated lake name outranks an unrelated nearby lake',()=>{
  const signals={names:['Morskie Oko'],printedTitle:'Morskie Oko',city:'Zakopane',
    printedAddress:{street:'Dolina Rybiego Potoku',city:'Zakopane'}}
  const anchor=feature('Dolina Rybiego Potoku','place','locality')
  anchor.properties.city='Zakopane'
  const lake=feature('Eye of the Sea','natural','lake')
  const other=feature('Another Lake','natural','lake')
  other.properties.osm_id=2
  const hits=matchPlaces(signals,[other,anchor,lake])
  assert.equal(hits[0]?.name,'Eye of the Sea')
  assert.equal(hits[0]?.evidence,'name')
})

test('Projekt Riese lists different sites instead of two pins for Włodarz',()=>{
  const names=['Projekt Riese Góry Sowie']
  const signals={names,printedTitle:names[0],rule:{kind:'group',names}}
  const sites=['Podziemny kompleks Riese Włodarz','Riese - Kompleks Włodarz','Tajemnicze Podziemne Miasto Osówka']
  const features=sites.map((name,i)=>{
    const f=feature(name,'tourism','museum')
    f.properties.osm_id=i+1
    return f
  })
  assert.deepEqual(matchPlaces(signals,features).map(hit=>hit.name),[sites[0],sites[2]])
})
