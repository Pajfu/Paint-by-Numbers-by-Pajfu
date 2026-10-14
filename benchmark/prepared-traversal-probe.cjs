const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  os = require("node:os"),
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
function run(preparedTraversal, edges = selected) {
  const freeBefore = os.freemem(),
    started = performance.now(),
    cpu = process.cpuUsage(),
    candidates = A.fitCandidates(
      { ...graph, edges },
      {
        toleranceMm: 1.2,
        endpointWeight: 2,
        cornerWindowMm: 6,
        referenceCache: true,
        preparedTraversal,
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
    preparedTraversal,
    hostFreeMemory: { before: freeBefore, after: os.freemem() },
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
    .filter((s) => s.preparedTraversal === mode)
    .reduce((n, s) => n + s.ms, 0) / 2;
fs.writeFileSync(
  "benchmark/prepared-traversal-results.json",
  JSON.stringify(
    {
      scope:
        "Complete frozen group fitting queue 1.2mm. Owned reusable traversal stack and conservative squared Euclidean box bounds versus original hypot/L-infinity traversal. All candidate distances and certificates remain identical. Two alternating pairs after warmup, exact entire candidates/bounds/fallback/order; CPU and wall time. Fit stage only.",
      identical: true,
      idleSleepRequested: process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
      inputHash: hash(bytes),
      selected: selected.length,
      samples,
      meanMs: { reference: mean(false), preparedTraversal: mean(true) },
      sourceHashes: Object.fromEntries(
        [
          "geometry-measure",
          "adaptive-contour",
          "engine-contour-adapter",
          "closed-contour",
        ].map((n) => [
          n,
          hash(fs.readFileSync("src/engine/contours/" + n + ".cjs")),
        ]),
      ),
    },
    null,
    2,
  ) + "\n",
);
