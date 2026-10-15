const test = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../benchmark/lib/contour-graph.cjs"),
  { grid } = require("./fixtures/contour-grid.cjs");
test("Sequential edits, rejections and re-edits match full validation with fewer face checks", () => {
  const graph = grid(24),
    candidates = [];
  for (let i = 0; i < 8; i++) {
    const edge = structuredClone(graph.edges[i]),
      p = edge.segments[0].points,
      x = p[0][0],
      y = p[0][1];
    edge.segments[0] = {
      type: "C",
      points: [p[0], [x + 2, y - 0.2], [x + 4, y - 0.2], p[1]],
    };
    candidates.push(edge);
    const bad = structuredClone(edge);
    bad.segments[0].points[1] = [x + 3, y + 10];
    bad.segments[0].points[2] = [x + 4, y + 10];
    candidates.push(bad);
    candidates.push(edge);
  }
  const fastStats = {},
    fullStats = {},
    copy = structuredClone(graph);
  const fast = G.applyCandidates(graph, candidates, { stats: fastStats });
  const previousStats = {};
  assert.deepEqual(
    fast,
    G.applyCandidates(graph, candidates, {
      focusPairs: false,
      stats: previousStats,
    }),
  );
  assert.equal(fastStats.exactPairChecks, previousStats.exactPairChecks);
  assert.equal(fastStats.faceChecks, previousStats.faceChecks);
  assert.ok(fastStats.indexedQueries < previousStats.indexedQueries / 5);
  const full = G.applyCandidates(graph, candidates, {
    incremental: false,
    stats: fullStats,
  });
  assert.deepEqual(fast, full);
  assert.deepEqual(graph, copy);
  assert.ok(fast.decisions.some((d) => !d.ok));
  assert.ok(fast.decisions.some((d) => d.ok));
  assert.ok(fastStats.faceChecks < fullStats.faceChecks / 2);
  assert.equal(G.validate(fast.graph, graph).ok, true);
});
