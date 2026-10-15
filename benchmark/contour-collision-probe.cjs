const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  C = require("../src/engine/contours/controller.cjs"),
  M = require("../src/engine/contours/geometry-measure.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const input = process.argv[2];
if (!input) throw Error("Provide private frozen project capture");
const bytes = fs.readFileSync(input),
  capture = JSON.parse(bytes),
  snapshot = capture.snapshot || capture,
  graph = A.adapt(snapshot),
  hashes = Object.fromEntries(
    [
      "benchmark/contour-collision-probe.cjs",
      ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
    ].map((f) => [f, hash(fs.readFileSync(path.resolve(__dirname, "..", f)))]),
  );
const edges = graph.edges
  .filter((e) => !e.manual && !e.outer && (e.from !== e.to || e.seamMovable))
  .sort(
    (a, b) =>
      Number(b.from === b.to) - Number(a.from === a.to) ||
      M.length(b.raw) - M.length(a.raw) ||
      a.id - b.id,
  );
let t = performance.now();
const candidates = A.fitCandidates(
    { ...graph, edges },
    { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 },
  ),
  fitMs = performance.now() - t;
const rawRetry = A.retryFactory(graph, {
    toleranceMm: 0.6,
    endpointWeight: 2,
    cornerWindowMm: 6,
  }),
  cache = new Map();
let retryMs = 0;
const retry = (original, attempt, failure) => {
  if (
    !["labelOutside", "labelBoundary", "labelContainsBoundary"].includes(
      failure.reason,
    )
  )
    return null;
  const key = original.id + ":" + attempt;
  if (!cache.has(key)) {
    const t = performance.now();
    cache.set(key, rawRetry(original, attempt, failure));
    retryMs += performance.now() - t;
  }
  return cache.get(key);
};
console.log("Warm-up", graph.faces.length, candidates.length);
const run = (fast) => {
  const timings = {},
    stats = {},
    start = performance.now(),
    out = G.applyCandidates(graph, candidates, {
      collisionBounds: fast,
      retryCandidate: retry,
      timings,
      stats,
    });
  return { out, ms: performance.now() - start, timings, stats };
};
let reference = run(false),
  fast = run(true);
assert.deepEqual(reference.out, fast.out);
const svgCapture = process.argv[3];
let exactSvg = null;
if (svgCapture) {
  const exported = JSON.parse(fs.readFileSync(svgCapture));
  exactSvg =
    JSON.stringify(
      C.renderGeometry(snapshot, graph, reference.out.graph).chainData,
    ) === JSON.stringify(exported.paths);
  assert.equal(
    exactSvg,
    true,
    "Frozen project must reproduce provided final SVG geometry exactly",
  );
}
console.log("Warm-up equality PASS, SVG", exactSvg);
const privateOut = path.dirname(input);
fs.writeFileSync(
  path.join(privateOut, "private-collision-run.json"),
  JSON.stringify({
    baseline: graph,
    candidates,
    retry: [...cache],
    result: reference.out,
  }),
);
const samples = { previous: [], fast: [] };
for (let i = 0; i < 2; i++)
  for (const key of i % 2 ? ["fast", "previous"] : ["previous", "fast"]) {
    const r = run(key === "fast");
    assert.deepEqual(r.out, reference.out);
    samples[key].push({ ms: r.ms, timings: r.timings, stats: r.stats });
    console.log(key, i + 1, r.ms.toFixed(1));
  }
const median = (key) =>
  samples[key].reduce((n, r) => n + r.ms, 0) / samples[key].length;
const report = {
  scope:
    "Two alternating paired full-queue guard measurements after warm-up, same frozen user project and cached fits/retries. Strict control-hull axis bounds before expensive SAT allocation; EPS predicates, trial decisions, rollback, full baseline/final unchanged. No new segmentation or gallery. Fit and retry costs excluded from guard timing.",
  inputHash: hash(bytes),
  fields: graph.faces.length,
  edges: graph.edges.length,
  candidates: candidates.length,
  accepted: reference.out.decisions.filter((d) => d.ok).length,
  exactProvidedSvg: exactSvg,
  identicalFullGeometryAndDecisions: true,
  graphHash: hash(JSON.stringify(reference.out.graph)),
  fitMs,
  retryMs,
  samples,
  medianMs: { previous: median("previous"), fast: median("fast") },
  hashes,
};
fs.writeFileSync(
  path.join(__dirname, "contour-collision-results.json"),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report.medianMs));
