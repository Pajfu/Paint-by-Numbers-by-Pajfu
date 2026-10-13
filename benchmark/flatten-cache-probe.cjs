// Complete frozen contour queue; exact private-session hull-axis reuse vs original.
const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  M = require("../src/engine/contours/geometry-measure.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs");
const bytes = fs.readFileSync(
    process.argv[2] || "benchmark/outputs/vector-brush/45x65-private.json",
  ),
  data = JSON.parse(bytes),
  graph = A.adapt(data.snapshot),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .sort(
      (a, b) =>
        Number(b.from === b.to) - Number(a.from === a.to) ||
        M.length(b.raw) - M.length(a.raw) ||
        a.id - b.id,
    ),
  fitOptions = {
    toleranceMm: 1.2,
    endpointWeight: 2,
    cornerWindowMm: 6,
    referenceCache: true,
  };
const candidates = A.fitCandidates({ ...graph, edges: selected }, fitOptions),
  samples = [];
let reference;
function run(segmentFlattenCache, subset = candidates) {
  const start = performance.now(),
    cpu = process.cpuUsage();
  const result = G.applyCandidates(graph, subset, {
      segmentFlattenCache,
      retryCandidate: A.retryFactory(graph, fitOptions),
    }),
    ms = performance.now() - start,
    digest = hash(JSON.stringify(result)),
    used = process.cpuUsage(cpu);
  if (subset === candidates) {
    reference ||= digest;
    assert.equal(
      digest,
      reference,
      "Every final curve and accept/reject/retry decision must match",
    );
  }
  return {
    segmentFlattenCache,
    ms,
    cpuMs: (used.user + used.system) / 1000,
    hash: digest,
  };
}
run(false, candidates.slice(0, 50));
run(true, candidates.slice(0, 50));
for (const mode of [false, true, true, false]) {
  const r = run(mode);
  samples.push(r);
  console.log(JSON.stringify(r));
}
const mean = (mode) =>
  samples
    .filter((s) => s.segmentFlattenCache === mode)
    .reduce((n, s) => n + s.ms, 0) / 2;
fs.writeFileSync(
  "benchmark/flatten-cache-results.json",
  JSON.stringify(
    {
      scope:
        "Complete frozen transaction queue, actual retries and full baseline/final QA. Exact segment flattening reused only inside read-only validation/owned session, keyed by segment identity and physical precision. Two alternating pairs after warmup; all final geometry, accept/reject/retry decisions identical. Guard-stage CPU/wall only.",
      identical: true,
      inputHash: hash(bytes),
      candidates: candidates.length,
      samples,
      meanMs: { reference: mean(false), cached: mean(true) },
      sourceHash: hash(
        fs.readFileSync("src/engine/contours/contour-graph.cjs"),
      ),
    },
    null,
    2,
  ) + "\n",
);
