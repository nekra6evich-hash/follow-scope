import test from "node:test";
import assert from "node:assert/strict";
import { extractSignals, findCandidates, searchPrimary, searchAlternatives, photonAddressCandidate, photonAddressQueries, rankSearchNames } from "../src/placeSearch.js";

test('alternative searches start together instead of waiting for a timeout',async()=>{
  const pending=[]
  const signals={names:['Костёл Святого Доминика'],city:'Warszawa',
    printedAddress:{street:'Dominikojska',house:'2',city:'Warszawa'}}
  const result=searchAlternatives(signals,[],()=>new Promise(resolve=>pending.push(resolve)))
  assert.equal(pending.length,2)
  pending.forEach(resolve=>resolve([]))
  assert.deepEqual((await result).list,[])
})

test('service name search starts while the address request is pending',async()=>{
  const original=globalThis.fetch,queries=[]
  let release
  const waiting=new Promise(resolve=>{release=resolve})
  globalThis.fetch=async input=>{
    const url=new URL(input),q=url.searchParams.get('q')
    if(url.hostname==='photon.komoot.io'){
      queries.push(q)
      if(q?.includes('Brzóz 39'))await waiting
    }
    return {ok:true,json:async()=>({features:[],results:[],bindings:[]})}
  }
  const signals={printedTitle:'Kajaki Piaseczno Test',names:['Kajaki Piaseczno Test'],
    city:'Piaseczno',addresses:['aleja Brzóz 39'],business:{type:'service'},
    printedAddress:{street:'aleja Brzóz',house:'39',city:'Piaseczno'}}
  try{
    const result=findCandidates(signals)
    await new Promise(resolve=>setImmediate(resolve))
    const started=queries.some(q=>q.includes('Kajaki Piaseczno'))
    release()
    await result
    assert.ok(started)
  }finally{release();globalThis.fetch=original}
})

test('simultaneous identical searches share one request', async () => {
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;await new Promise(r=>setTimeout(r,20));return {ok:true,json:async()=>({features:[]})}};
  try {
    const signals={names:['Unique concurrent search fixture'],city:''};
    await Promise.all([searchPrimary(signals),searchPrimary(signals)]);
    assert.equal(calls,1);
  } finally {globalThis.fetch=originalFetch}
});

test("foreign printed address returns a verified building when venue is absent", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    await new Promise(resolve => setTimeout(resolve, 150));
    const url = new URL(input);
    const query = url.searchParams.get("q") || "";
    const features = url.hostname === "photon.komoot.io" && query.includes("Boulevard Saint-Germain")
      ? [{ geometry: { coordinates: [2.333, 48.854] }, properties: { street: "Boulevard Saint-Germain", housenumber: "172", postcode: "75006", city: "Paris", countrycode: "FR" } }]
      : [];
    return { ok: true, json: async () => url.hostname === "photon.komoot.io" ? { features } : [] };
  };
  try {
    const address = { street: "Boulevard Saint-Germain", house: "172", postcode: "75006", city: "Paris", fullAddress: "172 Boulevard Saint-Germain, 75006 Paris" };
    const started = performance.now();
    const results = await findCandidates({ printedTitle: "Café de Flore", printedAddress: address, names: ["Café de Flore"], addresses: [address.fullAddress], city: "Paris", raw: "Café de Flore\n172 Boulevard Saint-Germain, 75006 Paris" });
    assert.ok(performance.now() - started < 380, "independent map lookups should run together");
    assert.equal(results[0]?.evidence, "building");
    assert.equal(results[0]?.name, "Café de Flore");
    assert.equal(results[0]?.lat, 48.854);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OSM validates the named foreign address without a commercial proxy", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    await new Promise(resolve => setTimeout(resolve, 150));
    const url = new URL(input);
    const results = url.hostname === "nominatim.openstreetmap.org" ? [
      { name:"Les Deux Magots", lat: 48.854, lon: 2.333, address: { road: "Boulevard Saint-Germain", house_number: "170", postcode: "75006", city: "Paris", country_code: "fr" } },
      { name:"Les Deux Magots", lat: 48.8541, lon: 2.3325, address: { road: "Boulevard Saint-Germain", house_number: "172", postcode: "75006", city: "Paris", country_code: "fr" } },
    ] : [];
    assert.notEqual(url.hostname,"opengeocoder.net");
    return { ok: true, json: async () => url.hostname === "nominatim.openstreetmap.org" ? results : url.hostname === "photon.komoot.io" ? { features: [] } : [] };
  };
  try {
    const address = { street: "Boulevard Saint-Germain", house: "172", postcode: "75006", city: "Paris", fullAddress: "Boulevard Saint-Germain 172, 75006 Paris" };
    const started = performance.now();
    const results = await findCandidates({ printedTitle: "Les Deux Magots", printedAddress: address, names: ["Les Deux Magots"], addresses: [address.fullAddress], city: "Paris", raw: "Les Deux Magots\nBoulevard Saint-Germain 172, 75006 Paris" });
    assert.ok(performance.now() - started < 380);
    assert.equal(results[0]?.lat, 48.8541);
    assert.equal(results[0]?.evidence, "named-address");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("free name search resolves a hotel with a nearby municipality and a castle alias", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    const q = url.searchParams.get('q') || '';
    const results = url.hostname !== 'photon.komoot.io' ? [] : q.includes('Alexandrinum') ? [
      { geometry:{coordinates:[21.3871776,52.2978493]},properties:{name:'Pałac Alexandrinum',city:'Krubki-Górki',countrycode:'pl'} }
    ] : q.includes('Zamek w Niemodlinie') ? [
      { name: 'Zamek w Niemodlinie', lat: 50.6420721, lon: 17.6217263, display_name: 'Rynek, 49-100 Niemodlin', address: { city: 'Niemodlin', country_code: 'pl' } }
    ] : [];
    return { ok: true, json: async () => url.hostname === 'pl.wikipedia.org'
      ? { query: { pages: { 1: { pageid: 1, title: 'Zamek w Niemodlinie', coordinates: [{ lat: 50.64191, lon: 17.62317 }] } } } }
      : url.hostname === 'photon.komoot.io' ? { features:results } : [] };
  };
  try {
    const hotel = await findCandidates({ printedTitle: 'Hotel Pałac Alexandrinum - Poświętne', names: ['Hotel Pałac Alexandrinum - Poświętne'], addresses: [], city: 'Poświętne', business: { name: 'Hotel Pałac Alexandrinum', type: 'lodging', complete: false }, raw: 'Hotel Pałac Alexandrinum - Poświętne' });
    const castle = await findCandidates({ printedTitle: 'Zamek Książęcy w Niemodlinie', names: ['Zamek Książęcy w Niemodlinie'], addresses: [], city: 'Niemodlin', raw: 'Zamek Książęcy w Niemodlinie' });
    assert.equal(hotel[0]?.name, 'Pałac Alexandrinum');
    assert.equal(castle[0]?.name, 'Zamek w Niemodlinie');
    assert.equal(castle[0]?.lng, 17.62317);
    assert.equal(castle[0]?.credit, 'Wikipedia');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("free name fallback cannot replace a lake with a same-name restaurant", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(input);
    return { ok: true, json: async () => url.hostname === 'nominatim.openstreetmap.org'
      ? [{ name: 'Morskie Oko', lat: 50, lon: 20, type: 'restaurant', address: { city: 'Zakopane' } }]
      : url.hostname === 'photon.komoot.io' ? { features: [] } : [] };
  };
  try {
    const results = await findCandidates({ printedTitle: 'Morskie Oko', names: ['Morskie Oko'], addresses: [], city: 'Zakopane', raw: 'Morskie Oko' });
    assert.deepEqual(results, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

const cases = [
  {
    label: "ALDI with Polish street and postcode",
    text: "ALDI\nSupermarket niskich cen\nZygmunta Hübnera 1, 01-756 Warszawa",
    name: "ALDI", type: "brand", street: "Zygmunta Hübnera", house: "1", postcode: "01-756",
  },
  {
    label: "LIDL with Polish street and postcode",
    text: "Lidl\nSupermarket niskich cen\n4,0 ★ (441)\nLudwika Rydygiera 6, 01-793 Warszawa",
    name: "LIDL", type: "brand", street: "Ludwika Rydygiera", house: "6", postcode: "01-793",
  },
  {
    label: "Rost Kebab with unit number",
    text: "Rost Kebab\nKebab\nPowązkowska 40/11, 01-797 Warszawa",
    name: "Rost Kebab", type: "food", street: "Powązkowska", house: "40/11", postcode: "01-797",
  },
];

for (const item of cases) {
  test(item.label, () => {
    const signals = extractSignals(item.text);
    assert.equal(signals.business?.name, item.name);
    assert.equal(signals.business?.type, item.type);
    assert.equal(signals.business?.street, item.street);
    assert.equal(signals.business?.house, item.house);
    assert.equal(signals.business?.postcode, item.postcode);
    assert.equal(signals.business?.complete, true);
  });
}

test("Muzeum Zabawek remains in the landmark path", () => {
  const signals = extractSignals("Muzeum Zabawek w Karpaczu\nMuzeum i zabawki\nKarpacz");
  assert.ok(signals.rule?.names.includes("Muzeum Zabawek w Karpaczu"));
  assert.equal(signals.rule?.kind, "landmark");
});

test("prioritizes the recognized place title over OCR fragments and city labels", () => {
  const names = rankSearchNames({
    names: [
      "Karpaczu",
      "Zabawek w",
      "Zabawek w Karpaczu",
      "Muzeum Zabawek",
      "Muzeum Q < Xx Zabawek w Karpaczu",
    ],
    city: "Karpacz",
    rule: null,
    business: null,
  });
  assert.equal(names[0], "Muzeum Zabawek");
  assert.ok(!names.slice(0, 2).includes("Karpaczu"));
  assert.ok(!names.slice(0, 2).includes("Zabawek w"));
});


test("matches landmark titles split across OCR lines", () => {
  const signals = extractSignals("Muzeum\nZabawek w\nKarpaczu");
  assert.ok(signals.rule?.names.includes("Muzeum Zabawek w Karpaczu"));
});

test("filters an Instagram handle and chooses the typed lodging title", () => {
  const signals = extractSignals("anesthesia_does_ not\nВаршава. В сорока минутах от города\nВ ресторане действительно вкусно и уютно\nHotel Pałac Alexancrinum - Poświętne");
  assert.ok(!signals.business?.name?.includes("_"));
  assert.match(signals.business?.name || "", /Hotel Pałac Alexancrinum/i);
});

test("does not treat a screenshot date as an address", () => {
  const signals = extractSignals("Alpaki Warszawa Dobre Miejsce\n26 октября 2026 г.");
  assert.equal(signals.business?.street || "", "");
  assert.equal(signals.business?.house || "", "");
  assert.ok(!signals.addresses.some(value => /октября|2026/i.test(value)));
});

test("does not accept OCR fragments as a street without postal code or street marker", () => {
  const signals = extractSignals("Alpaki Warszawa Dobre Miejsce\nIL Hv 15, Warszawa");
  assert.equal(signals.business?.street || "", "");
  assert.equal(signals.business?.complete || false, false);
});

test("does not interpret prices as street and house numbers", () => {
  const signals = extractSignals("Alpaki Warszawa Dobre Miejsce\n№ Всего лишь 50 зл и у вас есть 30 минут\nIL Hv 15\nWarszawa");
  assert.doesNotMatch(signals.business?.street || "", /Всего|минут/i);
  assert.notEqual(signals.business?.house, "50");
});

test("keeps a short street when a Polish street marker is present", () => {
  const signals = extractSignals("Fit Cake\nal. Brzóz 39");
  assert.equal(signals.business?.street, "Brzóz");
  assert.equal(signals.business?.house, "39");
});

test("uses an exact geocoded address when the named business is not indexed", () => {
  const signals = extractSignals("Rost Kebab\nKebab\nPowązkowska 40/11, 01-797 Warszawa");
  const candidate = photonAddressCandidate({
    properties: { street: "Powązkowska", housenumber: "40", postcode: "01-797", city: "Warszawa", countrycode: "pl" },
    geometry: { coordinates: [20.95, 52.26] },
  }, signals);
  assert.equal(candidate?.name, "Rost Kebab");
  assert.equal(candidate?.address, "Powązkowska 40, 01-797 Warszawa");
  assert.equal(candidate?.lat, 52.26);
  assert.equal(candidate?.lng, 20.95);
});

test("rejects a geocoded address with a different house number", () => {
  const signals = extractSignals("Rost Kebab\nKebab\nPowązkowska 40/11, 01-797 Warszawa");
  const candidate = photonAddressCandidate({
    properties: { street: "Powązkowska", housenumber: "42", postcode: "01-797", city: "Warszawa", countrycode: "pl" },
    geometry: { coordinates: [20.95, 52.26] },
  }, signals);
  assert.equal(candidate, null);
});

test("searches address without apartment number as a fallback", () => {
  const signals = extractSignals("Rost Kebab\nKebab\nPowązkowska 40/11, 01-797 Warszawa");
  const queries = photonAddressQueries(signals);
  assert.equal(queries[0], "Powązkowska 40/11, 01-797 Warszawa");
  assert.ok(queries.includes("Powązkowska 40, 01-797 Warszawa"));
  assert.ok(queries.includes("Powązkowska, Warszawa"));
});
