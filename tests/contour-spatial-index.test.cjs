const test = require("node:test"),
  assert = require("node:assert/strict");
const S = require("../benchmark/lib/contour-spatial-index.cjs"),
  G = require("../benchmark/lib/contour-graph.cjs");
const { grid } = require("./fixtures/contour-grid.cjs");
test("Index omits only pairs certified disjoint, including control-hull bulges and epsilon contacts", () => {
  let seed = 42;
  const random = () =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 2 ** 32;
  const pieces = Array.from({ length: 50 }, () => ({
    s: {
      type: "C",
      points: Array.from({ length: 4 }, () => [random() * 30, random() * 30]),
    },
  }));
  pieces.push(
    ...[0, 5e-10, 2e-9, 1].map((y) => ({
      s: {
        type: "L",
        points: [
          [0, y],
          [30, y],
        ],
      },
    })),
  );
  const pairs = [...S.pairs(pieces)],
    keys = new Set(pairs.map((p) => p.join("/")));
  assert.equal(keys.size, pairs.length);
  assert.deepEqual(
    pairs,
    [...pairs].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
  );
  for (let i = 0; i < pieces.length; i++)
    for (let j = i + 1; j < pieces.length; j++)
      if (!keys.has(i + "/" + j))
        assert.equal(G.disjoint(pieces[i].s, pieces[j].s), true);
  assert.ok(keys.has("50/51"), "Near-touching pairs must reach exact check");
  assert.deepEqual([...S.pairs([])], []);
});
test("Separated fields retain identical decisions with far fewer exact checks", () => {
  const graph = grid(64),
    a = {},
    b = {};
  const all = G.validate(graph, graph, { pairSearch: "all", stats: a }),
    indexed = G.validate(graph, graph, { stats: b });
  assert.deepEqual(indexed, all);
  assert.equal(all.ok, true);
  assert.ok(b.exactPairChecks < a.exactPairChecks / 50);
  const first = structuredClone(graph.edges[0]);
  first.segments[0] = {
    type: "C",
    points: [
      [0, 0],
      [2, -1],
      [4, -1],
      [6, 0],
    ],
  };
  const second = structuredClone(first);
  second.segments[0].points[1] = [20, 2];
  assert.deepEqual(
    G.applyCandidates(graph, [first, second]),
    G.applyCandidates(graph, [first, second], { pairSearch: "all" }),
  );
});

test("Focused queries match filtered full pairs in exact order, including earlier unchanged indices", () => {
  let seed = 51;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const dense of [true, false]) {
    const pieces = Array.from({ length: 80 }, (_, i) => ({
      s: {
        type: "C",
        points: Array.from({ length: 4 }, () => [
          rand() * 5 + (dense ? 0 : i * 3),
          rand() * 5,
        ]),
      },
    }));
    // EPS contact and bulging controls must not disappear from focused search.
    pieces.push(
      ...[0, 5e-10].map((y) => ({
        s: {
          type: "L",
          points: [
            [0, y],
            [5, y],
          ],
        },
      })),
    );
    const all = [...S.pairs(pieces)];
    for (const ids of [
      [81],
      [79, 10, 81],
      [0, 1],
      [81, 80],
      [...pieces.keys()],
      [],
    ]) {
      const focus = new Set(ids),
        stats = {};
      const got = [...S.pairs(pieces, stats, focus)];
      assert.deepEqual(
        got,
        all.filter(([i, j]) => focus.has(i) || focus.has(j)),
      );
      assert.equal(stats.indexedQueries || 0, focus.size);
      assert.equal(new Set(got.map((p) => p.join("/"))).size, got.length);
    }
  }
  assert.throws(() => [...S.pairs([], {}, new Set([0]))], /Invalid focused/);
});

test("Full-image segment counts do not exceed JS argument limits while building the index", () => {
  const count = 150000;
  const pieces = Array.from({ length: count }, (_, i) => ({
    s: {
      type: "L",
      points: [
        [i * 3, 0],
        [i * 3 + 1, 1],
      ],
    },
  }));
  // Only this final segment touches its predecessor. This also verifies the
  // large tree still returns a smaller unchanged index for a focused query.
  pieces[count - 1].s.points[0] = pieces[count - 2].s.points[1];
  const stats = {};
  assert.deepEqual(
    [...S.pairs(pieces, stats, new Set([count - 1]))],
    [[count - 2, count - 1]],
  );
  assert.equal(stats.indexedQueries, 1);
});
