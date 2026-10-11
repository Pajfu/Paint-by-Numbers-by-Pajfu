const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const G = require("./lib/contour-graph.cjs"),
  { grid } = require("../tests/fixtures/contour-grid.cjs");
const rows = [],
  start = performance.now();
for (const count of [16, 64, 128]) {
  const graph = grid(count),
    times = { all: [], indexed: [] },
    stats = {};
  for (const pairSearch of ["all", "indexed"])
    assert.equal(G.validate(graph, graph, { pairSearch }).ok, true);
  // Same graph, alternating execution order after warm-up. No image generation.
  for (let pass = 0; pass < 6; pass++)
    for (const pairSearch of pass % 2
      ? ["indexed", "all"]
      : ["all", "indexed"]) {
      const counters = {},
        t = performance.now(),
        result = G.validate(graph, graph, { pairSearch, stats: counters });
      times[pairSearch].push(performance.now() - t);
      stats[pairSearch] = counters;
      assert.deepEqual(result, { ok: true });
    }
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return (s[2] + s[3]) / 2;
  };
  rows.push({
    fields: count,
    segments: count * 4,
    timesMs: times,
    medianMs: { all: median(times.all), indexed: median(times.indexed) },
    stats,
  });
}
const files = [
  "lib/contour-graph.cjs",
  "lib/contour-spatial-index.cjs",
  "../tests/fixtures/contour-grid.cjs",
];
const result = {
  scope:
    "Whole graph validation on synthetic separated closed fields and labels. Six alternating paired runs after warm-up, not full generator performance. Dense overlapping boxes retain worst-case quadratic work.",
  hashes: Object.fromEntries(
    files.map((f) => [
      f,
      crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(__dirname, f)))
        .digest("hex"),
    ]),
  ),
  rows,
  totalMs: performance.now() - start,
};
fs.writeFileSync(
  path.join(__dirname, "contour-index-results.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify(
    rows.map((r) => ({
      fields: r.fields,
      medianMs: r.medianMs,
      checks: [r.stats.all.exactPairChecks, r.stats.indexed.exactPairChecks],
    })),
    null,
    2,
  ),
);
