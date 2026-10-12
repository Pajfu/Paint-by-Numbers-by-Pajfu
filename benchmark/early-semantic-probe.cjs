// Complete frozen prepared input, identical early-policy reference vs pruning.
// No detection, contours, gallery or private pixels in the public report.
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  P = require("../src/engine/core.js"),
  assert = require("node:assert/strict");
const file =
    process.argv[2] ||
    "benchmark/outputs/region-quality/group-standard-1-private.json",
  bytes = fs.readFileSync(file),
  r = JSON.parse(bytes).result,
  rgb = Buffer.from(r.sourceRGB64, "base64"),
  data = new Uint8Array(r.W * r.H * 4),
  hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
for (let p = 0; p < r.cm.length; p++) {
  data.set(rgb.subarray(p * 3, p * 3 + 3), p * 4);
  data[p * 4 + 3] = 255;
}
const opts = {
  seed: r.seed,
  colors: r.nc,
  detail: r.dt,
  px: r.px,
  pri: Uint8Array.from(r.pri),
  palette: r.availablePalette,
  brushMm: r.brushMm,
  minFontPt: r.minFontPt,
  maxFacets: 100000,
  fieldBudgetMode: r.fieldBudget.mode,
  fieldBudgetLimit: r.fieldBudget.limit,
  sceneFaces: r.nf,
  sceneAnimals: Math.max(0, (r.fieldBudget.subjects || 0) - r.nf),
  minFacetPixels: 16,
};
let expected;
function run(reference) {
  const cpu = process.cpuUsage(),
    t = performance.now(),
    v = P.process(data, r.W, r.H, {
      ...opts,
      semanticScanReference: reference,
    }),
    ms = performance.now() - t,
    c = process.cpuUsage(cpu),
    digest = hash(
      JSON.stringify({
        cm: Array.from(v.cm),
        pal: v.pal,
        originalCM: Array.from(v.originalCM),
        microfields: v.stats.microfields,
        budgetPixels: v.fieldBudget.reduced.budgetPixels,
        budgetLoss: v.fieldBudget.reduced.budgetLoss,
        actual: v.fieldBudget.actual,
      }),
    );
  if (expected)
    assert.equal(
      digest,
      expected,
      "Complete early result must match executing semantic-scan reference",
    );
  expected = digest;
  return {
    reference,
    ms,
    cpuMs: (c.user + c.system) / 1000,
    hash: digest,
    fields: v.fieldBudget.actual,
  };
}
run(true);
run(false);
const samples = [];
for (const flag of [true, false, false, true]) {
  const s = run(flag);
  samples.push(s);
  console.log(JSON.stringify(s));
}
const mean = (flag) =>
  samples.filter((s) => s.reference === flag).reduce((n, s) => n + s.ms, 0) / 2;
fs.writeFileSync(
  "benchmark/early-semantic-results.json",
  JSON.stringify(
    {
      scope:
        "Same complete frozen prepared group raster/pri/palette, 1024 standard and current early policies. Two alternating pairs after warmup. Skip semantic scans only for incremental regions whose maintained priority proves no semantic pixels; identical existing budget exclusions happen earlier. Complete map/palette/original reference/microfield and budget decisions byte identical. Pure core time only, not full application.",
      inputHash: hash(bytes),
      identicalResults: true,
      samples,
      meanMs: { reference: mean(true), pruned: mean(false) },
      sourceHashes: Object.fromEntries(
        ["src/engine/core.js", "benchmark/early-semantic-probe.cjs"].map(
          (f) => [f, hash(fs.readFileSync(f))],
        ),
      ),
    },
    null,
    2,
  ) + "\n",
);
