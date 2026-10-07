// Publish metrics only; never include private images, paths, or image bytes.
const fs = require("node:fs"),
  path = require("node:path");
const directory = path.join(__dirname, "outputs", "local-repair");
const records = JSON.parse(
  fs.readFileSync(path.join(directory, "results.json"), "utf8"),
);
const detailedFile = path.join(
  __dirname,
  "outputs",
  "local-repair-2000",
  "results.json",
);
if (fs.existsSync(detailedFile))
  for (const r of JSON.parse(fs.readFileSync(detailedFile, "utf8")))
    records.push({ ...r, resolution: "2000" });
const pick = (r) => ({
  fields: r.fields,
  labelCoverage: r.labelCoverage,
  problemFields: r.diagnostic.total,
  reasons: r.diagnostic.counts,
  overlap: r.diagnostic.overlap,
  areaMm2: r.area,
  deltaE: r.deltaE,
  semanticWeightedDeltaE: r.semanticWeightedDeltaE,
  changedFraction: r.changedFraction,
  labelFitMarginMm: (() => {
    const a = (r.labelFitMarginsMm || [])
      .filter((v) => v !== null)
      .sort((a, b) => a - b);
    return a.length
      ? {
          min: a[0],
          median: a[Math.floor(a.length / 2)],
          p90: a[Math.floor((a.length - 1) * 0.9)],
        }
      : null;
  })(),
  stopReason: r.repair?.stopReason || null,
  acceptedRepairs: r.repair?.accepted?.length ?? null,
});
const output = {
  date: "2026-10-07",
  canvasCm: [45, 55],
  brushMm: 1,
  minFontPt: 4.5,
  note: "A and C use the same visual baseline. B is historical global Physical measured with the common QA model; B may be reused from a previous run. A/C 2000 measurement predates the final shared-junction candidate correction. This is not a production-ready certification.",
  records: records.map((r) => ({
    id: r.id,
    resolution: r.resolution || "1024",
    W: r.W,
    H: r.H,
    sourceHash: r.sourceHash || null,
    A: pick(r.A),
    B: pick(r.B),
    C: pick(r.C),
  })),
};
fs.writeFileSync(
  path.join(__dirname, "local-repair-summary.json"),
  JSON.stringify(output, null, 2) + "\n",
);
const rows = output.records.map(
  (r) =>
    `| ${r.id} / ${r.resolution} | ${r.A.problemFields} | ${r.B.problemFields} | ${r.C.problemFields} | ${r.A.reasons.unresolvedLabel} → ${r.C.reasons.unresolvedLabel} | ${(r.C.changedFraction * 100).toFixed(2)}% |`,
);
fs.writeFileSync(
  path.join(directory, "table.md"),
  "| Obraz / px | Problemy A | Problemy B | Problemy C | Brak numeru A → C | Zmienione piksele C |\n|---|---:|---:|---:|---:|---:|\n" +
    rows.join("\n") +
    "\n",
);
console.log(rows.join("\n"));
