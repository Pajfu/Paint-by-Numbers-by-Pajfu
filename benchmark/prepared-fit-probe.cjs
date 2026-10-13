const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  M = require("../src/engine/contours/geometry-measure.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  bytes = fs.readFileSync(
    process.argv[2] || "benchmark/outputs/vector-brush/45x65-private.json",
  ),
  graph = A.adapt(JSON.parse(bytes).snapshot),
  selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .sort(
      (a, b) =>
        Number(b.from === b.to) - Number(a.from === a.to) ||
        M.length(b.raw) - M.length(a.raw) ||
        a.id - b.id,
    );
let reference;
const samples = [];
function run(preparedDistances, edges = selected) {
  const started = performance.now(),
    cpu = process.cpuUsage(),
    candidates = A.fitCandidates(
      { ...graph, edges },
      {
        toleranceMm: 1.2,
        endpointWeight: 2,
        cornerWindowMm: 6,
        referenceCache: true,
        preparedDistances,
      },
    ),
    ms = performance.now() - started,
    used = process.cpuUsage(cpu),
    digest = hash(JSON.stringify(candidates));
  if (edges === selected) {
    reference ||= digest;
    assert.equal(
      digest,
      reference,
      "Every candidate, bound, fallback and order must remain exact",
    );
  }
  return {
    preparedDistances,
    ms,
    cpuMs: (used.user + used.system) / 1000,
    hash: digest,
    candidates: candidates.length,
  };
}
run(false, selected.slice(0, 100));
run(true, selected.slice(0, 100));
for (const mode of [false, true, true, false]) {
  const r = run(mode);
  samples.push(r);
  console.log(JSON.stringify(r));
}
const mean = (mode) =>
  samples
    .filter((s) => s.preparedDistances === mode)
    .reduce((n, s) => n + s.ms, 0) / 2;
fs.writeFileSync(
  "benchmark/prepared-fit-results.json",
  JSON.stringify(
    {
      scope:
        "Complete frozen group-image fitting queue 1.2mm. Exact native projection/hypot arithmetic with immutable owned coefficients vs executable unprepared reference. Both use prior reference sessions. Two alternating pairs after warmup; exact entire candidate geometry, bounds, fallback metadata and order. Fit-stage only, not whole generation.",
      identical: true,
      inputHash: hash(bytes),
      selected: selected.length,
      samples,
      meanMs: { reference: mean(false), prepared: mean(true) },
      sourceHashes: Object.fromEntries(
        ["geometry-measure", "adaptive-contour", "engine-contour-adapter"].map(
          (n) => [
            n,
            hash(fs.readFileSync("src/engine/contours/" + n + ".cjs")),
          ],
        ),
      ),
    },
    null,
    2,
  ) + "\n",
);
