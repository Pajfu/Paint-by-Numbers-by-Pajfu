// Reuse a private captured graph: no image generation, galleries or pixel data
// in the public result. Retry fits are cached before timed validation samples.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const G = require("./lib/contour-graph.cjs"),
  A = require("./lib/engine-contour-adapter.cjs");
const input = process.argv[2];
if (!input) throw Error("Provide private captured graph");
const captured = fs.readFileSync(input, "utf8"),
  graph = JSON.parse(captured).graph;
const expected = require("./real-contour-results-eye-all-0.6.json");
const selected = expected.selectedChains.map((id) => {
  const edge = graph.edges.find((e) => e.id === id);
  assert.ok(edge, "Missing captured edge");
  return edge;
});
const began = performance.now(),
  fitStart = performance.now();
const fitOptions = { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 };
const candidates = A.fitCandidates({ ...graph, edges: selected }, fitOptions);
const initialFitMs = performance.now() - fitStart;
const retry = A.retryFactory(graph, fitOptions),
  cache = new Map();
let retryFitMs = 0;
const retryCandidate = (original, attempt, failure) => {
  const key = `${original.id}/${attempt}/${failure.reason}`;
  if (!cache.has(key)) {
    const begin = performance.now();
    cache.set(key, retry(original, attempt, failure));
    retryFitMs += performance.now() - begin;
  }
  return cache.get(key);
};
// Warm both paths, compare exact geometry/decisions with the recorded browser
// result, and materialize every retry used by either path before timing.
const reference = G.applyCandidates(graph, candidates, {
  focusPairs: false,
  distanceSearch: "linear",
  retryCandidate,
});
assert.deepEqual(
  reference.decisions,
  expected.decisions,
  "Captured graph must reproduce browser decisions",
);
assert.deepEqual(
  G.applyCandidates(graph, candidates, { retryCandidate }),
  reference,
);
console.log(
  `Warm-up PASS: ${candidates.length} candidates, identical graph/decisions`,
);
const variants = {
  previous: { focusPairs: false, distanceSearch: "linear" },
  focused: { focusPairs: true, distanceSearch: "linear" },
  optimized: { focusPairs: true, distanceSearch: "boxed" },
};
for (const options of Object.values(variants))
  assert.deepEqual(
    G.applyCandidates(graph, candidates, { ...options, retryCandidate }),
    reference,
  );
const samples = { previous: [], focused: [], optimized: [] },
  stages = { previous: [], focused: [], optimized: [] },
  cpuSamples = { previous: [], focused: [], optimized: [] },
  counts = {},
  retryCount = cache.size;
for (let pass = 0; pass < 4; pass++)
  for (const key of pass % 2
    ? ["optimized", "focused", "previous"]
    : ["previous", "focused", "optimized"]) {
    const stats = {},
      timings = {},
      cpu = process.cpuUsage(),
      start = performance.now();
    const result = G.applyCandidates(graph, candidates, {
      ...variants[key],
      retryCandidate,
      stats,
      timings,
    });
    samples[key].push(performance.now() - start);
    const used = process.cpuUsage(cpu);
    cpuSamples[key].push((used.user + used.system) / 1000);
    stages[key].push(timings);
    assert.deepEqual(result, reference);
    assert.equal(
      cache.size,
      retryCount,
      "Unexpected fit inside timed validation",
    );
    counts[key] = stats;
    console.log(`${key} ${pass + 1}/4: ${samples[key].at(-1).toFixed(1)} ms`);
  }
assert.equal(counts.focused.exactPairChecks, counts.previous.exactPairChecks);
assert.equal(counts.focused.faceChecks, counts.previous.faceChecks);
assert.equal(counts.optimized.exactPairChecks, counts.previous.exactPairChecks);
assert.equal(counts.optimized.faceChecks, counts.previous.faceChecks);
const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return (sorted[1] + sorted[2]) / 2;
};
const hashes = Object.fromEntries(
  [
    "lib/contour-graph.cjs",
    "lib/contour-spatial-index.cjs",
    "lib/engine-contour-adapter.cjs",
    "lib/adaptive-contour.cjs",
    "lib/closed-contour.cjs",
    "contour-focused-probe.cjs",
  ].map((f) => [
    f,
    crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(__dirname, f)))
      .digest("hex"),
  ]),
);
const report = {
  scope:
    "Same captured real 111-field graph, 269 candidates. Four alternating runs per variant after warm-up: previous (all indexed queries, linear point distance), focused queries only, optimized (focused + distance boxes). Initial/retry fits cached outside timing. Includes full baseline and final checks on every run. No image regeneration. Not full generator speed or visual certification.",
  capturedHash: crypto.createHash("sha256").update(captured).digest("hex"),
  hashes,
  sourceReport: "real-contour-results-eye-all-0.6.json",
  candidates: candidates.length,
  initialFitMs,
  retryFitMs,
  retryFits: retryCount,
  samplesMs: samples,
  cpuSamplesMs: cpuSamples,
  stageSamplesMs: stages,
  medianMs: {
    previous: median(samples.previous),
    focused: median(samples.focused),
    optimized: median(samples.optimized),
  },
  counts,
  accepted: reference.decisions.filter((d) => d.ok).length,
  rejected: reference.decisions.filter((d) => !d.ok).length,
  identicalDecisionsAndGraph: true,
  totalMs: performance.now() - began,
};
fs.writeFileSync(
  path.join(__dirname, "contour-focused-results.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    medianMs: report.medianMs,
    queries: [counts.previous.indexedQueries, counts.focused.indexedQueries],
    checks: counts.focused.exactPairChecks,
  }),
);
