// Scalar A/B evidence only; private input geometry never leaves outputs/.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const root = path.resolve("benchmark/outputs/performance-stages/src"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  beforeA = require(
    path.join(root, "engine/contours/engine-contour-adapter.cjs"),
  ),
  O = require("../src/engine/contours/brush-opening.cjs"),
  beforeO = require(path.join(root, "engine/contours/brush-opening.cjs"));
const input =
    process.argv[2] || "benchmark/outputs/vector-brush/45x65-private.json",
  bytes = fs.readFileSync(input),
  graph = A.adapt(JSON.parse(bytes).snapshot),
  samples = [],
  equal = new Map();
function check(name, mode, run) {
  const started = performance.now(),
    cpu = process.cpuUsage(),
    value = run();
  // Opening review has wall-clock metadata only; all geometry/QA is compared.
  if (name === "opening") delete value.report.totalMs;
  const ms = performance.now() - started,
    used = process.cpuUsage(cpu),
    digest = hash(JSON.stringify(value));
  if (equal.has(name))
    assert.equal(digest, equal.get(name), name + " exact output");
  else equal.set(name, digest);
  const row = {
    name,
    mode,
    ms,
    cpuMs: (used.user + used.system) / 1000,
    hash: digest,
  };
  samples.push(row);
  console.log(JSON.stringify(row));
}
// Full real fitting queue, already ordered identically to the controller.
const M = require("../src/engine/contours/geometry-measure.cjs"),
  selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .map((edge) => ({ edge, length: M.length(edge.raw) }))
    .sort(
      (a, b) =>
        Number(b.edge.from === b.edge.to) - Number(a.edge.from === a.edge.to) ||
        b.length - a.length ||
        a.edge.id - b.edge.id,
    )
    .map((q) => q.edge);
for (const module of [beforeA, A])
  module.fitCandidates(
    { ...graph, edges: selected.slice(0, 80) },
    { toleranceMm: 1.2, endpointWeight: 2, cornerWindowMm: 6 },
  );
for (const mode of ["before", "after", "after", "before"])
  check("fitting", mode, () =>
    (mode === "before" ? beforeA : A).fitCandidates(
      { ...graph, edges: selected },
      { toleranceMm: 1.2, endpointWeight: 2, cornerWindowMm: 6 },
    ),
  );
// Include concave fields and holes, not only the cheap convex shortcut.
const openingGraph = structuredClone(graph);
openingGraph.faces = openingGraph.faces.slice(0, 80);
for (const mode of ["before", "after", "after", "before"])
  check("opening", mode, () =>
    (mode === "before" ? beforeO : O).review(openingGraph, openingGraph, {
      maxWorkCells: 2000000,
    }),
  );
fs.writeFileSync(
  "benchmark/performance-stages-results.json",
  JSON.stringify(
    {
      scope:
        "O02 exact fitting, O03 opening on 80 real fields, separate phases; not end-to-end speedup",
      inputHash: hash(bytes),
      selected: selected.length,
      samples,
      sourceHashes: Object.fromEntries(
        [
          "continuous-guide",
          "controller",
          "engine-contour-adapter",
          "brush-opening",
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
