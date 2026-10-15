// Same complete candidate queue; immutable/reference-edit-aware sessions vs
// the executable original measurement. No new segmentation or gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  M = require("../src/engine/contours/geometry-measure.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const bytes = fs.readFileSync(
    process.argv[2] ||
      path.join(__dirname, "outputs/vector-brush/45x65-private.json"),
  ),
  data = JSON.parse(bytes),
  graph = A.adapt(data.snapshot),
  selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .sort(
      (a, b) =>
        Number(b.from === b.to) - Number(a.from === a.to) ||
        M.length(b.raw) - M.length(a.raw) ||
        a.id - b.id,
    ),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const labelMode = process.argv.includes("--labels");
let reference;
function run(referenceCache, edges = selected) {
  const cpu = process.cpuUsage(),
    t = performance.now(),
    candidates = A.fitCandidates(
      { ...graph, edges },
      {
        toleranceMm: 1.2,
        endpointWeight: 2,
        cornerWindowMm: 6,
        referenceCache: labelMode ? true : referenceCache,
        labelBounds: labelMode ? referenceCache : true,
      },
    ),
    ms = performance.now() - t,
    c = process.cpuUsage(cpu),
    digest = hash(JSON.stringify(candidates));
  if (edges === selected) {
    if (!reference) reference = digest;
    assert.equal(
      digest,
      reference,
      "All candidate segments, bounds, metadata and ordering must be byte identical",
    );
  }
  return {
    referenceCache: labelMode ? true : referenceCache,
    labelBounds: labelMode ? referenceCache : true,
    ms,
    cpuMs: (c.user + c.system) / 1000,
    hash: digest,
    candidates: candidates.length,
  };
}
run(false, selected.slice(0, 100));
run(true, selected.slice(0, 100));
const samples = [];
for (const mode of [false, true, true, false]) {
  const r = run(mode);
  samples.push(r);
  console.log(JSON.stringify(r));
}
const mean = (mode, key) =>
    samples
      .filter((s) => s[labelMode ? "labelBounds" : "referenceCache"] === mode)
      .reduce((n, s) => n + s[key], 0) / 2,
  result = {
    scope: labelMode
      ? "Same complete frozen group-image fitting queue at 1.2 mm, two alternating pairs after warmup. Strict existing validator control-hull/label-box separation skips only geometrically impossible label contacts; all remaining side tests and mandatory graph QA unchanged. Exact candidate geometry, bounds, ordering and metadata; fit-stage speed only."
      : "Same complete frozen current group-image fitting queue at 1.2 mm, two alternating pairs after warmup. Reference sessions reuse raw samples and nearest-segment index while checking raw edits; exact original samples/arithmetic/bounds/ranking. This is fitting-stage speed, not whole generation.",
    inputHash: hash(bytes),
    selected: selected.length,
    identicalCandidates: true,
    samples,
    meanMs: {
      reference: mean(false, "ms"),
      [labelMode ? "bounds" : "sessions"]: mean(true, "ms"),
    },
    meanCpuMs: {
      reference: mean(false, "cpuMs"),
      [labelMode ? "bounds" : "sessions"]: mean(true, "cpuMs"),
    },
    sourceHashes: Object.fromEntries(
      [
        "benchmark/contour-session-probe.cjs",
        ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
      ].map((f) => [
        f,
        hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
      ]),
    ),
  };
fs.writeFileSync(
  path.join(
    __dirname,
    labelMode
      ? "contour-label-bounds-results.json"
      : "contour-session-results.json",
  ),
  JSON.stringify(result, null, 2) + "\n",
);
