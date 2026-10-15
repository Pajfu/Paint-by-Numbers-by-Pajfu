const test = require("node:test"),
  assert = require("node:assert/strict");
const T = require("../benchmark/lib/contour-transaction-index.cjs"),
  S = require("../benchmark/lib/contour-spatial-index.cjs"),
  G = require("../benchmark/lib/contour-graph.cjs"),
  { grid } = require("./fixtures/contour-grid.cjs");
const pieces = (edges) =>
  edges.flatMap((edge) =>
    edge.segments.map((s, index) => ({ edge, s, index })),
  );
function match(index, current, replacement) {
  const trial = index.trial(replacement),
    edges = current.map((e) => (e.id === replacement.id ? replacement : e)),
    flat = pieces(edges),
    focus = new Set(
      flat.flatMap((p, i) => (p.edge.id === replacement.id ? [i] : [])),
    );
  const got = [...trial.pairs()];
  assert.equal(trial.length, flat.length);
  for (let i = 0; i < flat.length; i++)
    assert.deepEqual(trial.piece(i), flat[i]);
  for (const invalid of [-1, flat.length, 0.5, NaN])
    assert.throws(() => trial.piece(invalid), /Invalid indexed piece/);
  assert.deepEqual(got, [...S.pairs(flat, {}, focus)]);
  assert.equal(new Set(got.map((p) => p.join("/"))).size, got.length);
  return { trial, edges };
}
test("Persistent refits preserve EXACT ordered reference pairs across count changes, accepts and rejected trials", () => {
  let seed = 31;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const dense of [true, false]) {
    const edge = (id, step) => ({
      id,
      segments: Array.from({ length: 1 + Math.floor(rand() * 10) }, () => ({
        type: "C",
        points: Array.from({ length: 4 }, () => [
          rand() * 10 + (dense ? 0 : step * 12),
          rand() * 10,
        ]),
      })),
    });
    let current = Array.from({ length: 40 }, (_, i) => edge(`edge-${i}`, i));
    const initial = current,
      before = structuredClone(current),
      stats = {},
      index = T.create(current, stats);
    for (let i = 0; i < 65; i++) {
      const id = Math.floor(rand() * current.length),
        candidate = edge(current[id].id, i % 7);
      const result = match(index, current, candidate);
      if (i % 3 !== 0) {
        result.trial.commit();
        current = result.edges;
      }
      // Also query an unrelated edge after every rejected/accepted trial.
      match(
        index,
        current,
        structuredClone(current[(id + 1) % current.length]),
      );
    }
    assert.equal(stats.transactionIndexBuilds, 1);
    assert.deepEqual(initial, before);
  }
});
test("Control-hull bulges and EPS contacts survive two-level queries in canonical numeric order", () => {
  const edges = [0, 5e-10, 2e-9, 1].map((y, id) => ({
    id,
    segments: [
      {
        type: "L",
        points: [
          [0, y],
          [30, y],
        ],
      },
    ],
  }));
  edges[3].segments.push({
    type: "C",
    points: [
      [31, 1],
      [-20, 0],
      [10, 0],
      [32, 1],
    ],
  });
  const index = T.create(edges);
  for (const edge of edges) match(index, edges, structuredClone(edge));
  const trial = index.trial(edges[1]),
    got = [...trial.pairs()];
  assert.ok(got.some(([a, b]) => a === 0 && b === 1));
});
test("A rejected or stale trial cannot replace the committed index, even while pairs are being iterated", () => {
  const edges = [0, 1, 2].map((id) => ({
    id,
    segments: [
      {
        type: "L",
        points: [
          [0, 0],
          [10, 0],
        ],
      },
    ],
  }));
  const index = T.create(edges),
    a = index.trial(edges[0]),
    b = index.trial(edges[1]);
  const iterator = a.pairs();
  assert.equal(iterator.next().done, false);
  b.commit();
  assert.throws(() => iterator.next(), /Stale/);
  assert.throws(() => a.commit(), /Stale/);
  assert.throws(() => a.piece(0), /Stale/);
  assert.throws(() => b.commit(), /Stale/);
  match(index, edges, edges[2]);
});
function loop(id, ps) {
  return {
    id,
    seamPoint: ps[0],
    segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
  };
}
function graphCompare(base, candidates) {
  const original = structuredClone(base),
    stats = {};
  const result = G.applyCandidates(base, candidates, { stats });
  for (const options of [
    { transactionIndex: false },
    { incremental: false },
    { pairSearch: "all" },
  ])
    assert.deepEqual(result, G.applyCandidates(base, candidates, options));
  assert.deepEqual(base, original);
  return { ...result, stats };
}
test("Later candidates detect collisions with earlier accepted contours and do not retain rejected boxes", () => {
  const base = grid(2);
  for (const e of base.edges) e.seamMovable = true;
  base.faces[1].labels = [];
  const expanded = loop(0, [
      [0, 0],
      [9, 0],
      [9, 6],
      [0, 6],
      [0, 0],
    ]),
    crossing = loop(1, [
      [8, -1],
      [12, -1],
      [12, 3],
      [8, 3],
      [8, -1],
    ]),
    safe = loop(1, [
      [11, 1],
      [15, 1],
      [15, 5],
      [11, 5],
      [11, 1],
    ]);
  const out = graphCompare(base, [expanded, crossing, safe]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, false, true],
  );
  assert.equal(out.decisions[1].reason, "intersectionOrUncertain");
  assert.equal(out.stats.transactionIndexBuilds, 1);
});
test("Removed segments cannot remain in the index or shift another edge's numeric pair offsets", () => {
  const base = grid(3);
  for (const e of base.edges) e.seamMovable = true;
  base.faces[0].labels = [];
  base.faces[1].labels = [];
  const shrunk = loop(0, [
      [0, 0],
      [3, 0],
      [0, 3],
      [0, 0],
    ]),
    safe = loop(1, [
      [4, 1],
      [5, 1],
      [5, 2],
      [4, 2],
      [4, 1],
    ]);
  const out = graphCompare(base, [shrunk, safe]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, true],
  );
});
test("A lazy segment tree handles 150000 segments and finds an earlier unchanged touching piece", () => {
  const big = {
      id: "big",
      segments: Array.from({ length: 150000 }, (_, i) => ({
        type: "L",
        points: [
          [i * 3, 0],
          [i * 3 + 1, 1],
        ],
      })),
    },
    small = {
      id: "small",
      segments: [
        {
          type: "L",
          points: [
            [149999 * 3 + 1, 1],
            [149999 * 3 + 2, 2],
          ],
        },
      ],
    };
  const stats = {},
    index = T.create([big, small], stats),
    trial = index.trial(small);
  assert.deepEqual([...trial.pairs(stats)], [[149999, 150000]]);
  assert.equal(stats.indexedQueries, 1);
  assert.equal(stats.transactionSegmentTreeBuilds, 2);
});
