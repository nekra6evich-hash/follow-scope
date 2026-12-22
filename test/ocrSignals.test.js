import test from "node:test";
import assert from "node:assert/strict";
import { mergeOCRSignals } from "../src/ocrSignals.js";
import { selectPlace } from "../src/selectPlace.js";
import {normalizeCity} from "../src/placeSearch.js";

test('one-character city OCR errors are corrected only for unique known cities',()=>{
  assert.equal(normalizeCity('Warszowa'),'Warszawa')
  assert.equal(normalizeCity('Krakow'),'Kraków')
  assert.equal(normalizeCity('Unknownville'),'')
  const place=selectPlace([
    {text:'Костёл Святого Доминика',mid:100,l:10,avg:20,large:true,ink:1,confidence:95},
    {text:'ul Dominikojska 2, Warszowa',mid:150,l:10,avg:20,ink:1,confidence:85}
  ])
  assert.equal(place.printedAddress.city,'Warszawa')
})


test('Recognized landmark survives noisy lines without a large title',()=>{
  const place=selectPlace([{text:'1% й Skit w Odrynkach',mid:100,l:10,avg:20,large:false,ink:1}])
  assert.equal(place.printedTitle,'Skit w Odrynkach')
  assert.equal(place.city,'Odrynki')
  assert.equal(place.printedAddress,null)
})

test('reads a numbered street and city without a postcode',()=>{
  const rows=[
    {text:'Example Café',mid:200,l:30,avg:30,large:true,ink:1,confidence:95},
    {text:'9 Downing Street, London',mid:500,l:30,avg:20,large:false,ink:1,confidence:95}
  ]
  const a=selectPlace(rows).printedAddress
  assert.equal(a.house,'9')
  assert.equal(a.street,'Downing Street')
  assert.equal(a.city,'London')
})

test('prefers the address nearest the selected title when postcodes tie',()=>{
  const rows=[
    {text:'Other Street 4, 75001 Paris',mid:100,l:10,avg:20,ink:1},
    {text:'Café de Flore',mid:500,l:10,avg:30,large:true,ink:1,confidence:95},
    {text:'Boulevard Saint-Germain 172, 75006 Paris',mid:550,l:10,avg:20,ink:1}
  ]
  assert.equal(selectPlace(rows).printedAddress.house,'172')
})

test("joins printed street and postcode lines without another OCR pass", () => {
  const rows = [
    { text: "Café de Flore", mid: 245, l: 37, avg: 30, large: true, ink: 1, confidence: 96 },
    { text: "172 Boulevard Saint-Germain,", mid: 710, l: 36, avg: 26, large: true, ink: 1, confidence: 96 },
    { text: "75006 Paris", mid: 754, l: 34, avg: 25, large: true, ink: 1, confidence: 96 },
  ];
  const place = selectPlace(rows);
  assert.equal(place.printedTitle, "Café de Flore");
  assert.equal(place.printedAddress.house, "172");
  assert.equal(place.printedAddress.postcode, "75006");
  assert.equal(place.printedAddress.city, "Paris");
});

test("prefers a typed castle caption over a low-confidence large fragment", () => {
  const rows = [
    { text: 'a Zamek Książęcy w Niemodlinie b.', mid: 310, l: 87, avg: 13, large: false, ink: 2, confidence: 73 },
    { text: 'Qsa Qu 2 Ye', mid: 525, l: 25, avg: 27, large: true, ink: 1, confidence: 60 },
  ];
  assert.equal(selectPlace(rows).printedTitle, 'Zamek Książęcy w Niemodlinie');
});

test("merges useful address and name evidence from both OCR passes", () => {
  const merged = mergeOCRSignals([
    { quality: 80, signals: { names: ["Rost Kebab"], addresses: [], city: "Warszawa", coords: null, isFood: true, business: { name: "Rost Kebab", type: "food", complete: false, city: "Warszawa" }, raw: "Rost Kebab" } },
    { quality: 60, signals: { names: ["Rost Kebab"], addresses: ["Powązkowska 40/11, 01-797 Warszawa"], city: "Warszawa", coords: null, isFood: true, business: { name: "Rost Kebab", type: "food", complete: true, street: "Powązkowska", house: "40/11", postcode: "01-797", fullAddress: "Powązkowska 40/11, 01-797 Warszawa", city: "Warszawa" }, raw: "Powązkowska 40/11, 01-797 Warszawa" } },
  ]);
  assert.equal(merged.business.complete, true);
  assert.equal(merged.business.street, "Powązkowska");
  assert.ok(merged.addresses.includes("Powązkowska 40/11, 01-797 Warszawa"));
  assert.equal(merged.names[0], "Rost Kebab");
});

test("keeps the strongest landmark rule and coordinates", () => {
  const rule = { names: ["Muzeum Zabawek w Karpaczu"], kind: "landmark" };
  const coords = { lat: 50.775, lng: 15.755 };
  const merged = mergeOCRSignals([
    { quality: 100, signals: { names: ["Muzeum Zabawek"], addresses: [], city: "Karpacz", coords, isFood: false, rule, raw: "Muzeum Zabawek" } },
    { quality: 50, signals: { names: ["Karpacz Ski Arena"], addresses: [], city: "Karpacz", coords: null, isFood: false, raw: "Karpacz Ski Arena" } },
  ]);
  assert.equal(merged.rule, rule);
  assert.equal(merged.coords, coords);
  assert.deepEqual(merged.names, ["Muzeum Zabawek w Karpaczu", "Muzeum Zabawek", "Karpacz Ski Arena"]);
});
