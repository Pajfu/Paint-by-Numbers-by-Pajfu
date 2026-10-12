// Controlled validation-only comparison; private browser snapshot stays local.
// Fit once, cache retries before timing; no regeneration or visual gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const G = require("./lib/contour-graph.cjs"),
  A = require("./lib/engine-contour-adapter.cjs");
const C = require("../tests/fixtures/contour-contract.cjs");
const integerOption = (name, fallback, maximum) => {
  const prefix = `--${name}=`;
  const matches = process.argv.filter((arg) => arg.startsWith(prefix));
  if (matches.length > 1) throw Error(`Duplicate ${name}`);
  const value = matches.length
    ? Number(matches[0].slice(prefix.length))
    : fallback;
  if (!Number.isInteger(value) || value < 1 || value > maximum)
    throw Error(`Invalid ${name}: expected integer 1..${maximum}`);
  return value;
};
const requestedCount = integerOption("count", 12, 6934),
  runs = integerOption("runs", 4, 10);
const input = process.argv[2];
if (!input) throw Error("Provide private full browser snapshot");
const compareIndex = process.argv.includes("--index");
const compareStructure = process.argv.includes("--structure");
const compareRing = process.argv.includes("--ring");
const compareGeometry = process.argv.includes("--geometry");
if (
  [compareIndex, compareStructure, compareRing, compareGeometry].filter(Boolean)
    .length > 1
)
  throw Error("Choose one comparison mode");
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
const eligible = graph.edges
  .filter((e) => !e.manual && !e.outer && (e.from !== e.to || e.seamMovable))
  .sort(
    (a, b) =>
      Number(b.from === b.to) - Number(a.from === a.to) ||
      C.length(b.raw) - C.length(a.raw) ||
      a.id - b.id,
  );
assert.deepEqual(
  eligible.slice(0, 12).map((e) => e.id),
  expected.selectedChains,
);
assert.ok(requestedCount <= eligible.length, "Not enough eligible boundaries");
const selected = eligible.slice(0, requestedCount).map((edge) => {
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
const variants = compareGeometry
  ? {
      previous: { geometryLookup: false, baselineGeometry: false },
      local: { geometryLookup: true, baselineGeometry: true },
    }
  : compareRing
    ? {
        previous: { distanceSearch: "boxed" },
        local: { distanceSearch: "indexed" },
      }
    : compareStructure
      ? { previous: { localStructure: false }, local: { localStructure: true } }
      : compareIndex
        ? {
            previous: { transactionIndex: false },
            local: { transactionIndex: true },
          }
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
assert.deepEqual(
  reference.decisions.slice(0, Math.min(12, requestedCount)),
  expected.decisions.slice(0, Math.min(12, requestedCount)),
);
const priorDecisionReport = [128, 512].includes(requestedCount)
  ? `contour-transaction-index-results-${requestedCount}.json`
  : (compareRing || compareGeometry) && requestedCount === 6934
    ? "real-contour-results-full-queue-0.6.json"
    : null;
if (priorDecisionReport)
  assert.deepEqual(
    reference.decisions,
    require(`./${priorDecisionReport}`).decisions,
  );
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
for (let pass = 0; pass < runs; pass++)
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
    console.log(
      `${key} ${pass + 1}/${runs}: ${samplesMs[key].at(-1).toFixed(1)} ms`,
    );
  }
for (let i = 0; i < runs; i++)
  assert.equal(
    counts.previous[i].exactPairChecks,
    counts.local[i].exactPairChecks,
  );
const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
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
    "lib/continuous-guide.cjs",
    "../tests/fixtures/contour-contract.cjs",
    ...require("../scripts/contour-bundle.cjs").names.map(
      (n) => `../src/engine/contours/${n}.cjs`,
    ),
  ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, f)))]),
);
const report = {
  scope: `Same frozen full ${graph.faces.length}-field graph and ${selected.length} selected boundaries, closed-first then descending raw length. ${runs} alternating pairs after warm-up; fits/retries outside timing, full baseline/final on every run. Exact previous-vs-local geometry, decisions and retry/rollback equality. No image regeneration; not full generator speed or all-boundary certification.`,
  productionReady: false,
  comparison: compareGeometry
    ? "Repeated edge/face searches and baseline geometry construction vs owned lookup maps and precision-keyed baseline geometry cache; same full entry/final and all trial QA"
    : compareRing
      ? "Boxed linear ring scans vs lazy immutable ring y-interval index; same exact distance and ray predicates, all topology/label checks retained"
      : compareStructure
        ? "Repeated full structure scans vs private owned one-edge structure checks; both use the transactional collision index and local seam cache"
        : compareIndex
          ? "Rebuilt flat segment BVH vs private persistent two-level edge/segment index; same local seam validator"
          : "Full moved-seam face checks vs private face geometry cache; both rebuild flat segment BVH",
  capturedHash: hash(captured),
  inputGraphHash,
  hashes,
  sourceReport: "real-contour-results-full-final-0.6.json",
  priorDecisionReport,
  outputGraphHash: hash(JSON.stringify(reference.graph)),
  fields: graph.faces.length,
  boundaries: graph.edges.length,
  selectedChains: selected.map((e) => e.id),
  requestedCount,
  measuredPairs: runs,
  eligible: eligible.length,
  candidates: candidates.length,
  fitFallbacks: selected.length - candidates.length,
  closedCandidates: candidates.filter(
    (c) => graph.edges[c.id].from === graph.edges[c.id].to,
  ).length,
  openCandidates: candidates.filter(
    (c) => graph.edges[c.id].from !== graph.edges[c.id].to,
  ).length,
  decisions: reference.decisions,
  unchangedFacesAndLabels:
    assert.deepEqual(reference.graph.faces, graph.faces) === undefined,
  frozenReadableLabels: graph.faces.reduce((n, f) => n + f.labels.length, 0),
  rejectionReasons: reference.decisions
    .filter((d) => !d.ok)
    .reduce((out, d) => {
      out[d.reason] = (out[d.reason] || 0) + 1;
      return out;
    }, {}),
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
    `${compareGeometry ? "contour-geometry" : compareRing ? "contour-ring" : compareStructure ? "contour-structure" : compareIndex ? "contour-transaction-index" : "contour-seam"}-results${requestedCount === 12 ? "" : `-${requestedCount}`}.json`,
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
