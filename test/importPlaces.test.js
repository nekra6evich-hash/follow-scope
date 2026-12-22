import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlacesImport} from '../src/importPlaces.js'

const place = {id: 1, name: 'Cafe', lat: 52, lng: 21, status: 'want'}
test('imports valid places without unknown fields', () => {
  const [result] = parsePlacesImport(JSON.stringify({places: [{...place, unexpected: 'x'}]}))
  assert.equal(result.name, 'Cafe')
  assert.equal('unexpected' in result, false)
})
test('rejects unsafe images, links, coordinates and duplicate ids', () => {
  for (const bad of [{screenshot:'https://example.com/tracker'}, {source:'javascript:alert(1)'},
    {lat:91}, {source:'https://user:pass@example.com'}]) {
    assert.throws(() => parsePlacesImport(JSON.stringify([{...place, ...bad}])))
  }
  assert.throws(() => parsePlacesImport(JSON.stringify([place, place])))
})
