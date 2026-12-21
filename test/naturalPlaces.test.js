import test from 'node:test'
import assert from 'node:assert/strict'
import {matchPlaces,naturalDescriptionMatches,preferExactNatural} from '../src/placeMatch.js'
import {shortCodePoint} from '../src/locationCode.js'

const feature=(name,key,value)=>({properties:{name,osm_key:key,osm_value:value,osm_type:'W',osm_id:1},geometry:{type:'Point',coordinates:[20,52]}})
test('short location codes recover a nearby cell and reject distant or invalid codes',()=>{
  const point=shortCodePoint('53RF+4F',49.188889,20.076944)
  assert.ok(Math.abs(point.lat-49.1903125)<.000001)
  assert.ok(Math.abs(point.lng-20.0736875)<.000001)
  assert.equal(shortCodePoint('53RF+4E',49.188889,20.076944),null)
  assert.equal(shortCodePoint('2222+22',49.188889,20.076944),null)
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
