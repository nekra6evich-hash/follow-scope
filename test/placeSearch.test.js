import test from "node:test";
import assert from "node:assert/strict";
import { extractSignals, rankSearchNames } from "../src/placeSearch.js";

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
