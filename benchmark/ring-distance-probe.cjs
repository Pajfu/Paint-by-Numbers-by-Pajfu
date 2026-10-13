// Exact distance comparison on a frozen field with many holes; no photo decoding.
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { createRequire } = require("node:module"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  O = require("../src/engine/contours/brush-opening.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  input =
    process.argv[2] ||
    "benchmark/outputs/runtime/poodle-current-graphs-private.json",
  bytes = fs.readFileSync(input),
  graphs = JSON.parse(bytes);
const file = path.resolve("src/engine/contours/brush-opening.cjs"),
  context = {
    module: { exports: {} },
    require: createRequire(file),
    performance,
  };
vm.runInNewContext(
  fs.readFileSync(file, "utf8") + ";module.exports={ringDistance};",
  context,
);
const graph = graphs.final,
  face = graph.faces.toSorted((a, b) => b.rings.length - a.rings.length)[0],
  rings = G.rings(graph, face, G.DEFAULT_FLAT_MM),
  points = rings.flat();
let x0 = Infinity,
  x1 = -Infinity,
  y0 = Infinity,
  y1 = -Infinity;
for (const [x, y] of points) {
  x0 = Math.min(x0, x);
  x1 = Math.max(x1, x);
  y0 = Math.min(y0, y);
  y1 = Math.max(y1, y);
}
let seed = 123;
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const samples = Array.from({ length: 2000 }, (_, i) =>
    i < 100
      ? points[i % points.length]
      : [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)],
  ),
  records = [];
let reference;
for (const indexed of [false, true, true, false]) {
  const start = performance.now(),
    query = context.module.exports.ringDistance(rings, {
      ringDistanceIndex: indexed,
    }),
    values = samples.map(query),
    digest = hash(JSON.stringify(values));
  reference ||= digest;
  assert.equal(digest, reference);
  records.push({ indexed, ms: performance.now() - start, hash: digest });
}
const begin = performance.now(),
  review = O.review(graphs.baseline, graph),
  reviewMs = performance.now() - begin;
const report = {
  scope:
    "Exact nearest-ring query comparison, 2000 fixed samples on the frozen face with most holes. Two alternating pairs. Optimized full disk-opening review retains full graph fallback validation. Query speed is not a whole-generator speedup.",
  inputHash: hash(bytes),
  rings: rings.length,
  segments: points.length,
  records,
  reviewMs,
  openingHash: hash(JSON.stringify(review.report.opening)),
  counts: review.report.opening.counts,
  finalGraphHash: hash(JSON.stringify(review.graph)),
  sourceHashes: Object.fromEntries(
    ["brush-opening", "geometry-measure"].map((n) => [
      n,
      hash(fs.readFileSync("src/engine/contours/" + n + ".cjs")),
    ]),
  ),
};
fs.writeFileSync(
  "benchmark/ring-distance-results.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report));
