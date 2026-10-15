// Re-check the frozen suspect raw fields from texture-triage. No generation,
// image export or native browser. Per-field coordinates remain private.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js"),
  M = require("../src/engine/contours/geometry-measure.cjs");
const [snapshot, triage, key] = process.argv.slice(2);
if (!snapshot || !triage || !/^[a-z0-9-]+$/.test(key || ""))
  throw Error(
    "Usage: node benchmark/brush-certificate-probe.cjs PRIVATE_FINAL PRIVATE_TRIAGE OUTPUT_KEY",
  );
const bytes = fs.readFileSync(snapshot),
  source = JSON.parse(bytes).result,
  data = fs.readFileSync(triage),
  fields = JSON.parse(data),
  rows = [],
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  count = (xs, fn) =>
    xs.reduce((r, v) => {
      const k = fn(v);
      r[k] = (r[k] || 0) + 1;
      return r;
    }, {});
for (const field of fields.lateBlockers.filter((f) => f.whole)) {
  const xs = field.pixels.map((p) => p % source.W),
    ys = field.pixels.map((p) => Math.floor(p / source.W)),
    x0 = Math.min(...xs) - 1,
    y0 = Math.min(...ys) - 1,
    W = Math.max(...xs) - x0 + 2,
    H = Math.max(...ys) - y0 + 2,
    cm = new Uint8Array(W * H);
  for (const p of field.pixels)
    cm[(Math.floor(p / source.W) - y0) * W + (p % source.W) - x0] = 1;
  const a = P.facets(cm, W, H),
    id = a.fields.find((f) => f.color === 1).id,
    began = performance.now(),
    quality = P.quality(a, [], source.px, source.brushMm),
    elapsedMs = performance.now() - began,
    q = quality.fields[id],
    core = q.brushCore,
    reference = fields.brushRows.find((f) => f.id === field.id).rawCore;
  assert.equal(core.status, reference.status);
  if (core.witness) {
    const rings = P.geometry(a, W, H, 0).paths[id].map((loop) => {
        const line = loop.map((p) => p.map((v) => (v * 10) / source.px));
        return [...line, line[0]];
      }),
      p = core.witness.centerMm;
    assert(P.inside(rings, ...p));
    const d = Math.min(...rings.map((r) => M.nearest(r, false)(p)));
    assert(d + 1e-10 >= core.clearanceLowerMm && d >= source.brushMm / 2);
  }
  const blocking = Q.blockingReasons(q, source.brushMm, a.fields[id].area);
  assert.equal(
    blocking.includes("wholeFieldUnpaintable"),
    reference.status === "tooNarrow",
  );
  rows.push({
    status: core.status,
    elapsedMs,
    evaluations: core.distanceEvaluations,
    cells: core.visitedCells,
    stop: core.stopReason,
    priority: field.priority,
    retained: !blocking.includes("wholeFieldUnpaintable"),
    formerlyRepaintedPixels: field.changedPixelsInSavedFinal,
  });
}
const result = {
  scope:
    "Bounded production raw pixel-cell certificate on frozen post-consolidation whole-field suspects; same physical brush. Independent even-odd/all-segment Euclidean verification of every positive witness. No generation, final-vector claim or speed comparison.",
  inputHash: hash(bytes),
  triageHash: hash(data),
  coreHash: hash(
    fs.readFileSync(path.join(__dirname, "../src/engine/core.js")),
  ),
  brushMm: source.brushMm,
  fields: rows.length,
  status: count(rows, (r) => r.status),
  stopReasons: count(rows, (r) => r.stop),
  positiveByPriority: count(
    rows.filter((r) => r.status === "fits"),
    (r) => r.priority,
  ),
  formerRepaintedPixelsInFalseBlockers: rows
    .filter((r) => r.status === "fits")
    .reduce((s, r) => s + r.formerlyRepaintedPixels, 0),
  independentWitnessChecks: rows.filter((r) => r.status === "fits").length,
  qualityMs: rows.reduce((s, r) => s + r.elapsedMs, 0),
  maxFieldQualityMs: Math.max(...rows.map((r) => r.elapsedMs)),
  distanceEvaluations: rows.reduce((s, r) => s + r.evaluations, 0),
  visitedCells: rows.reduce((s, r) => s + r.cells, 0),
};
fs.writeFileSync(
  path.join(__dirname, key + "-results.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result));
