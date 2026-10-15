const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
const input = process.argv[2];
if (!input) throw Error("Provide private cached collision run");
const bytes = fs.readFileSync(input),
  data = JSON.parse(bytes),
  cache = new Map(data.retry),
  hashes = Object.fromEntries(
    [
      "benchmark/contour-embedding-probe.cjs",
      ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
    ].map((f) => [f, hash(fs.readFileSync(path.resolve(__dirname, "..", f)))]),
  );
const retry = (original, attempt, failure) => {
  if (
    !["labelOutside", "labelBoundary", "labelContainsBoundary"].includes(
      failure.reason,
    )
  )
    return null;
  const key = original.id + ":" + attempt;
  assert(cache.has(key), "Reference retry must already be cached");
  return cache.get(key);
};
const run = (fast) => {
  const stats = {},
    timings = {},
    cpu = process.cpuUsage(),
    start = performance.now(),
    out = G.applyCandidates(data.baseline, data.candidates, {
      nodeBounds: fast,
      segmentUncertainty: false,
      refineMembership: false,
      collisionBounds: fast,
      retryCandidate: retry,
      timings,
      stats,
    }),
    ms = performance.now() - start,
    c = process.cpuUsage(cpu);
  assert.deepEqual(out, data.result);
  return { ms, cpuMs: (c.user + c.system) / 1000, timings, stats };
};
console.log("Warm-up");
run(false);
run(true);
console.log("Measurement pairs");
const samples = { previous: [], fast: [] };
for (let i = 0; i < 2; i++)
  for (const key of i % 2 ? ["fast", "previous"] : ["previous", "fast"]) {
    const r = run(key === "fast");
    samples[key].push(r);
    console.log(key, i + 1, r.ms.toFixed(1), r.cpuMs.toFixed(1));
  }
const avg = (key, field) => samples[key].reduce((s, r) => s + r[field], 0) / 2;
const report = {
  scope:
    "Exact same cached full user-project candidates/retries and previously SVG-identical final graph. Two alternating pairs after warm-up. Strict control-hull bounds and expanded all-ring node boxes, checking both current and original seam positions. Full baseline/final and every potentially affected containment/collision test remain. Explicit legacy fixed/global uncertainty on BOTH sides preserves the original SVG decisions; current precise app policy is measured separately. No refitting, segmentation or gallery. CPU time and stage measurements retained.",
  inputHash: hash(bytes),
  fields: data.baseline.faces.length,
  candidates: data.candidates.length,
  exactFullGeometryAndDecisions: true,
  graphHash: hash(JSON.stringify(data.result.graph)),
  samples,
  medianMs: { previous: avg("previous", "ms"), fast: avg("fast", "ms") },
  medianCpuMs: {
    previous: avg("previous", "cpuMs"),
    fast: avg("fast", "cpuMs"),
  },
  hashes,
};
fs.writeFileSync(
  path.join(__dirname, "contour-embedding-results.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report.medianMs));
