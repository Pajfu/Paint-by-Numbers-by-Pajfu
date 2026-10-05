const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const summaries = [];
for (const profile of ["standard", "detailed"]) {
  const file = path.join(__dirname, `local-production-${profile}.json`),
    raw = fs.readFileSync(file),
    r = JSON.parse(raw);
  const ids = [...new Set(r.records.map((x) => x.id))];
  const pairs = ids
    .map((id) => r.records.filter((x) => x.id === id))
    .filter((p) => p.length === 2 && p.every((x) => !x.error));
  const mean = (rows, key) =>
    rows.reduce((s, x) => s + x[key], 0) / rows.length;
  const engines = {};
  for (const engine of ["v2", "reference"]) {
    const rows = pairs.flat().filter((x) => x.engine === engine);
    engines[engine] = {
      samples: rows.length,
      meanDeltaE76: mean(rows, "deltaE76"),
      meanFacets: mean(rows, "facets"),
      meanUsedColors: mean(rows, "colors"),
      outsidePaletteEntries: rows.reduce((s, x) => s + x.outsidePalette, 0),
    };
  }
  summaries.push({
    profile,
    config: r.config,
    requestedColors: r.colors,
    referenceColorSpace: r.referenceColorSpace,
    referenceRemovalOrder: r.referenceRemovalOrder,
    maximumFacets: r.maximumFacets,
    semanticDetection: false,
    completeComparisons: pairs.length,
    errors: r.records
      .filter((x) => x.error)
      .map((x) => ({ engine: x.engine, error: x.error })),
    engines,
    relativeMeanColorErrorReduction:
      1 - engines.v2.meanDeltaE76 / engines.reference.meanDeltaE76,
    coreSha256: r.coreSha256,
    paletteSha256: r.paletteSha256,
    privateReportSha256: crypto.createHash("sha256").update(raw).digest("hex"),
  });
}
fs.writeFileSync(
  path.join(__dirname, "production-summary.json"),
  JSON.stringify(
    {
      note: "Private input images and per-image records excluded. Color fidelity alone is not a verdict on visual or painting quality.",
      summaries,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify(summaries, null, 2));
