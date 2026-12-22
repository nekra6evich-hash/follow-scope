import test from 'node:test'
import assert from 'node:assert/strict'
import {selectPlace} from '../src/selectPlace.js'

test('a plus code and separate postcode remain location hints',()=>{
  const lines=['Czarny Staw under Rysy','34-500','53RF+4F Zakopane'].map((text,i)=>({
    text,mid:i*20,l:0,avg:10,large:i===0,ink:1,confidence:90
  }))
  const result=selectPlace(lines)
  assert.equal(result.locationCode,'53RF+4F')
  assert.equal(result.locationPostcode,'34-500')
  assert.equal(result.printedAddress,null)
})

test('postcode variants beside a location code are retained',()=>{
  const lines=['Czarny Staw under Rysy','34 – 500','53RF+4F'].map((text,i)=>({
    text,mid:i*20,l:0,avg:10,large:i===0,ink:1,confidence:90
  }))
  lines[1].alt='34–500'
  assert.equal(selectPlace(lines).locationPostcode,'34-500')
})

test('a verified venue corrects a street misread without hiding the OCR text',()=>{
  const lines=['Костёл Святого Доминика','ul Dominikojska 2, Warszowa'].map((text,i)=>({
    text,mid:i*12,l:5,avg:10,large:i===0,ink:1,confidence:90
  }))
  const result=selectPlace(lines)
  assert.equal(result.ocrPrintedAddress.street,'ul Dominikojska')
  assert.equal(result.printedAddress.street,'Dominikańska')
  assert.ok(result.addressCorrection.startsWith('https://'))
})
