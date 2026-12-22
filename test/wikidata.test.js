import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {wikidataCandidates,findCandidates} from '../src/placeSearch.js'
import {canAutoSave} from '../src/placeMatch.js'

const entity={
  labels:{pl:{value:'Muzeum Testowe'}},descriptions:{pl:{value:'muzeum w Karpaczu'}},
  claims:{P625:[{mainsnak:{datavalue:{value:{
    globe:'http://www.wikidata.org/entity/Q2',latitude:50.78,longitude:15.76
  }}}}],P6375:[{mainsnak:{datavalue:{value:{text:'Kolejowa 3, Karpacz'}}}}]}
}
const request=async url=>new URL(url).searchParams.get('action')==='wbsearchentities'
  ?{search:[{id:'Q123'}]}:{entities:{Q123:entity}}

test('Wikidata requires matching name, city, Earth coordinates and printed address',async()=>{
  const signals={printedTitle:'Muzeum Testowe',city:'Karpacz',
    printedAddress:{street:'Kolejowa',house:'3',city:'Karpacz'}}
  const hits=await wikidataCandidates(signals,request)
  assert.equal(hits[0]?.lat,50.78)
  assert.equal(hits[0]?.source,'https://www.wikidata.org/wiki/Q123')
  assert.equal(canAutoSave(hits[0],signals),false)
  assert.equal(canAutoSave(hits[0],{printedTitle:signals.printedTitle,city:signals.city}),true)
  assert.equal(canAutoSave({...hits[0],unique:false},{printedTitle:signals.printedTitle,city:signals.city}),false)
  assert.deepEqual(await wikidataCandidates({...signals,city:'Warszawa',
    printedAddress:{street:'Kolejowa',house:'9',city:'Warszawa'}},request),[])
  assert.deepEqual(await wikidataCandidates({...signals,
    printedAddress:{street:'Kolejowa',house:'9',city:'Karpacz'}},request),[])
})
test('A chain name alone never queries Wikidata for a branch',async()=>{
  assert.deepEqual(await wikidataCandidates({printedTitle:'Lidl',business:{type:'brand'}},
    ()=>{throw Error('Unexpected request')}),[])
})

test('A translated landmark searches its known local name',async()=>{
  let search,language
  await wikidataCandidates({printedTitle:'Czarny Staw under Rysy',city:'Zakopane',
    rule:{kind:'landmark',names:['Czarny Staw pod Rysami']}},async url=>{
    search=new URL(url).searchParams.get('search')
    language=new URL(url).searchParams.get('language')
    return {search:[]}
  })
  assert.equal(search,'Czarny Staw pod Rysami')
  assert.equal(language,'pl')
})

test('a foreign venue can use the parallel Wikidata fallback',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async input=>{
    const url=new URL(input)
    const data=url.hostname==='www.wikidata.org'?(url.searchParams.get('action')==='wbsearchentities'
      ?{search:[{id:'Q987654321'}]}:{entities:{Q987654321:{labels:{en:{value:'Café Exemple'}},
        descriptions:{en:{value:'café in Paris'}},claims:{P625:[{mainsnak:{datavalue:{value:{
          globe:'http://www.wikidata.org/entity/Q2',latitude:48.85,longitude:2.33}}}}]}}}})
      :{features:[],results:{bindings:[]}}
    return mockJsonResponse(async()=>data)
  }
  try{
    const [hit]=await findCandidates({printedTitle:'Café Exemple',names:['Café Exemple'],city:'Paris',
      addresses:[],business:{type:'food',name:'Café Exemple',city:'Paris'}})
    assert.equal(hit?.evidence,'wikidata')
    assert.equal(hit?.lat,48.85)
  }finally{globalThis.fetch=original}
})
