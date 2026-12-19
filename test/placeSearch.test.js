import test from "node:test";
import assert from "node:assert/strict";
import { extractSignals, photonAddressCandidate, photonAddressQueries, rankSearchNames } from "../src/placeSearch.js";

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
