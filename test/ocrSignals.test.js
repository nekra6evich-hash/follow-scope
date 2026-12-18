import test from "node:test";
import assert from "node:assert/strict";
import { mergeOCRSignals } from "../src/ocrSignals.js";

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
