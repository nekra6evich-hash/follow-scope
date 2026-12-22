import {mockJsonResponse} from '../test-support/mockResponse.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {selectPlace} from '../src/selectPlace.js'
import {searchNext} from '../src/placeSearch.js'

const line=(text,i)=>({text,mid:i*12,l:5,avg:10,large:i===0,ink:1,confidence:95})

test('foreign address formats preserve title, house, postcode and city',()=>{
  for(const [name,address,house,postcode,city] of [
    ['Café de Flore','172 Boulevard Saint-Germain, 75006 Paris','172','75006','Paris'],
    ['Berlin Café','Friedrichstraße 123, 10117 Berlin','123','10117','Berlin'],
    ['Кав’ярня','вулиця Хрещатик 22, 01001 Київ','22','01001','Київ'],
    ['Grand Café','вуліца Леніна 2, 220008 Мінск','2','220008','Мінск']
  ]){
    const result=selectPlace([name,address].map(line))
    assert.equal(result.printedTitle,name)
    assert.equal(result.printedAddress?.house,house)
    assert.equal(result.printedAddress?.postcode,postcode)
    assert.equal(result.city,city)
  }
})

test('unknown and foreign cities do not restrict fallback search to Poland',async()=>{
  const original=globalThis.fetch,urls=[]
  globalThis.fetch=async url=>{
    urls.push(new URL(url))
    return mockJsonResponse(async()=>({features:[]}))
  }
  try{
    await searchNext('Unknown venue',{})
    await searchNext('Café Paris',{city:'Paris'})
    await searchNext('Venue Warszawa',{city:'Warszawa'})
    await searchNext('Projekt Riese',{rule:{kind:'group'}})
    assert.equal(urls.length,4)
    assert.equal(urls[0].searchParams.has('countrycode'),false)
    assert.equal(urls[1].searchParams.has('countrycode'),false)
    assert.equal(urls[2].searchParams.get('countrycode'),'PL')
    assert.equal(urls[3].searchParams.get('countrycode'),'PL')
  }finally{globalThis.fetch=original}
})
