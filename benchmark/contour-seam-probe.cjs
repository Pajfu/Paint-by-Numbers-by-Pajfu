// Controlled validation-only comparison; private browser snapshot stays local.
// Fit once, cache retries before timing; no regeneration or visual gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const G = require("./lib/contour-graph.cjs"),
  A = require("./lib/engine-contour-adapter.cjs");
const input = process.argv[2];
if (!input) throw Error("Provide private full browser snapshot");
const compareIndex = process.argv.includes("--index");
const hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
const captured = fs.readFileSync(input, "utf8"),
  snapshot = JSON.parse(captured),
  expected = require("./real-contour-results-full-final-0.6.json"),
  began = performance.now();
assert.equal(
  hash(captured),
  expected.inputHash,
  "Use the SAME frozen snapshot",
);
let t = performance.now();
const graph = A.adapt(snapshot),
  inputGraphHash = hash(JSON.stringify(graph)),
  adapterMs = performance.now() - t;
const selected = expected.selectedChains.map((id) => {
  const edge = graph.edges.find((e) => e.id === id);
  assert.ok(
    edge && !edge.manual && !edge.outer,
    "Missing/locked selected edge",
  );
  return edge;
});
const fitOptions = { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 };
t = performance.now();
const candidates = A.fitCandidates({ ...graph, edges: selected }, fitOptions),
  fitMs = performance.now() - t,
  retry = A.retryFactory(graph, fitOptions),
  cache = new Map();
let retryFitMs = 0;
const retryCandidate = (original, attempt, failure) => {
  const key = `${original.id}/${attempt}/${failure.reason}`;
  if (!cache.has(key)) {
    const start = performance.now();
    cache.set(key, retry(original, attempt, failure));
    retryFitMs += performance.now() - start;
  }
  return cache.get(key);
};
const variants = compareIndex
  ? { previous: { transactionIndex: false }, local: { transactionIndex: true } }
  : {
      previous: { localSeams: false, transactionIndex: false },
      local: { transactionIndex: false },
    };
console.log(
  `Warm-up: ${graph.faces.length} fields, ${candidates.length} candidates`,
);
const reference = G.applyCandidates(graph, candidates, {
  ...variants.previous,
  retryCandidate,
});
assert.deepEqual(reference.decisions, expected.decisions);
assert.deepEqual(
  G.applyCandidates(graph, candidates, { ...variants.local, retryCandidate }),
  reference,
);
const retryCount = cache.size;
console.log("Warm-up PASS: identical geometry, decisions and retries");
const keys = Object.keys(variants),
  rows = () => Object.fromEntries(keys.map((k) => [k, []])),
  samplesMs = rows(),
  cpuSamplesMs = rows(),
  stageSamplesMs = rows(),
  counts = rows();
for (let pass = 0; pass < 4; pass++)
  for (const key of pass % 2 ? [...keys].reverse() : keys) {
    const stats = {},
      timings = {},
      cpu = process.cpuUsage(),
      start = performance.now();
    const out = G.applyCandidates(graph, candidates, {
      ...variants[key],
      retryCandidate,
      stats,
      timings,
    });
    samplesMs[key].push(performance.now() - start);
    const used = process.cpuUsage(cpu);
    cpuSamplesMs[key].push((used.user + used.system) / 1000);
    stageSamplesMs[key].push(timings);
    counts[key].push(stats);
    assert.deepEqual(out, reference);
    assert.equal(cache.size, retryCount, "No fitting in timed validation");
    assert.equal(
      hash(JSON.stringify(graph)),
      inputGraphHash,
      "Input unchanged",
    );
    console.log(`${key} ${pass + 1}/4: ${samplesMs[key].at(-1).toFixed(1)} ms`);
  }
for (let i = 0; i < 4; i++)
  assert.equal(
    counts.previous[i].exactPairChecks,
    counts.local[i].exactPairChecks,
  );
const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return (sorted[1] + sorted[2]) / 2;
};
const hashes = Object.fromEntries(
  [
    "contour-seam-probe.cjs",
    "lib/contour-graph.cjs",
    "lib/contour-spatial-index.cjs",
    "lib/contour-transaction-index.cjs",
    "lib/engine-contour-adapter.cjs",
    "lib/adaptive-contour.cjs",
    "lib/closed-contour.cjs",
  ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, f)))]),
);
const report = {
  scope:
    "Same frozen full 2553-field graph and 12 closed candidates. Four alternating pairs after warm-up; fits/retries outside timing, full baseline/final on every run. Exact previous-vs-local geometry, decisions and retry/rollback equality. No image regeneration; not full generator speed or all-boundary certification.",
  productionReady: false,
  comparison: compareIndex
    ? "Rebuilt flat segment BVH vs private persistent two-level edge/segment index; same local seam validator"
    : "Full moved-seam face checks vs private face geometry cache; both rebuild flat segment BVH",
  capturedHash: hash(captured),
  inputGraphHash,
  hashes,
  sourceReport: "real-contour-results-full-final-0.6.json",
  fields: graph.faces.length,
  boundaries: graph.edges.length,
  selectedChains: selected.map((e) => e.id),
  candidates: candidates.length,
  adapterMs,
  fitMs,
  retryFitMs,
  retryFits: retryCount,
  variants,
  samplesMs,
  cpuSamplesMs,
  stageSamplesMs,
  counts,
  medianMs: Object.fromEntries(keys.map((k) => [k, median(samplesMs[k])])),
  accepted: reference.decisions.filter((d) => d.ok).length,
  rejected: reference.decisions.filter((d) => !d.ok).length,
  identicalGeometryAndDecisions: true,
  totalMs: performance.now() - began,
};
fs.writeFileSync(
  path.join(
    __dirname,
    compareIndex
      ? "contour-transaction-index-results.json"
      : "contour-seam-results.json",
  ),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    medianMs: report.medianMs,
    accepted: report.accepted,
    rejected: report.rejected,
  }),
);
