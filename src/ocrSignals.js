const unique = values => {
  const seen = new Set();
  return values.filter(Boolean).filter(value => {
    const key = String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// Keep the strongest OCR pass first, while retaining text found only in another
// image preprocessing variant.
export function mergeOCRSignals(runs) {
  const ordered = [...runs].filter(run => run?.signals).sort((a, b) => (b.quality || 0) - (a.quality || 0));
  const signals = ordered.map(run => run.signals);
  const primary = signals[0];
  if (!primary) return null;
  const business = signals.find(item => item.business?.complete)?.business
    || signals.find(item => item.business)?.business
    || null;
  return {
    ...primary,
    names: unique([business?.name, ...signals.flatMap(item => item.rule?.names || []), ...signals.flatMap(item => item.names || [])]),
    addresses: unique([...signals.flatMap(item => item.addresses || []), ...signals.map(item => item.business?.fullAddress)]),
    city: business?.city || signals.find(item => item.city)?.city || "",
    coords: signals.find(item => item.coords)?.coords || null,
    isFood: signals.some(item => item.isFood),
    rule: primary.rule || signals.find(item => item.rule)?.rule || null,
    business,
    raw: signals.map(item => item.raw).filter(Boolean).join("\n"),
  };
}
