const test = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../benchmark/lib/contour-graph.cjs"),
  { grid } = require("./fixtures/contour-grid.cjs");

function loop(id, ps) {
  return {
    id,
    seamPoint: ps[0],
    segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
  };
}
function rotate(edge, offset = 1) {
  const ss = [
    ...edge.segments.slice(offset),
    ...edge.segments.slice(0, offset),
  ];
  return { id: edge.id, seamPoint: ss[0].points[0], segments: ss };
}
function compare(base, candidates, options = {}) {
  const before = structuredClone(base),
    input = structuredClone(candidates),
    stats = {};
  const out = G.applyCandidates(base, candidates, { ...options, stats });
  for (const reference of [
    { localSeams: false },
    { incremental: false, candidateCopy: "full" },
    { incremental: false, pairSearch: "all", distanceSearch: "linear" },
  ])
    assert.deepEqual(
      G.applyCandidates(base, candidates, { ...options, ...reference }),
      out,
    );
  assert.deepEqual(base, before);
  assert.deepEqual(candidates, input);
  assert.equal(G.validate(out.graph, base).ok, true);
  return { ...out, stats };
}

test("Seam-only membership matches exhaustive validation while reusing unrelated geometry", () => {
  const base = grid(8);
  for (const e of base.edges) e.seamMovable = true;
  const candidates = base.edges.map((e, i) => rotate(e, 1 + (i % 3)));
  const out = compare(base, candidates);
  assert.ok(out.decisions.every((d) => d.ok));
  assert.equal(out.stats.faceChecks, 2 * base.faces.length + candidates.length);
  assert.equal(
    out.stats.seamNodeChecks,
    candidates.length * (base.faces.length - 1),
  );
  assert.ok(out.stats.seamGeometryHits > out.stats.seamGeometryBuilds);
});

test("Cached unrelated geometry is rebuilt after an accepted contour deformation", () => {
  const base = grid(2);
  for (const e of base.edges) e.seamMovable = true;
  base.faces[1].labels = [];
  const expanded = loop(0, [
    [0, 0],
    [9, 0],
    [9, 6],
    [0, 6],
    [0, 0],
  ]);
  const nested = loop(1, [
    [7, 1],
    [8, 1],
    [8, 2],
    [7, 2],
    [7, 1],
  ]);
  // Prime face 0's cache, change it, then jump into only its NEW portion.
  // No boundaries cross; a stale cache would incorrectly accept this overlap.
  const out = compare(base, [rotate(base.edges[1]), expanded, nested]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, true, false],
  );
  assert.equal(out.decisions[2].reason, "nodeEmbedding");
  assert.deepEqual(out.graph.edges[0].segments, expanded.segments);
  assert.deepEqual(out.graph.nodes[1].point, rotate(base.edges[1]).seamPoint);
  assert.ok(out.stats.seamGeometryBuilds >= 2);
});

test("Rejected deformation cannot contaminate the cache used by a later safe seam move", () => {
  const base = grid(3);
  for (const e of base.edges) e.seamMovable = true;
  base.faces[1].labels = [];
  const bad = loop(0, [
    [0, 0],
    [30, 0],
    [30, 6],
    [0, 6],
    [0, 0],
  ]);
  const safe = loop(1, [
    [8, 1],
    [9, 1],
    [9, 2],
    [8, 2],
    [8, 1],
  ]);
  const out = compare(base, [rotate(base.edges[1]), bad, safe]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, false, true],
  );
  assert.deepEqual(out.graph.edges[0], base.edges[0]);
});

test("Nested holes and a moved loop preserve original node membership, including rollback and retry", () => {
  const base = grid(3);
  base.edges[0].segments = loop(0, [
    [0, 0],
    [18, 0],
    [18, 8],
    [0, 8],
    [0, 0],
  ]).segments;
  base.edges[1].segments = loop(1, [
    [10, 1],
    [16, 1],
    [16, 6],
    [10, 6],
    [10, 1],
  ]).segments;
  base.nodes[1].point = [10, 1];
  base.faces[0].rings.push([{ id: 1, reverse: true }]);
  base.faces[2].labels = [];
  for (const e of base.edges) e.seamMovable = true;
  const bad = loop(2, [
    [7, 2],
    [8, 2],
    [8, 3],
    [7, 3],
    [7, 2],
  ]);
  const safe = rotate(base.edges[2], 2);
  const out = compare(base, [rotate(base.edges[1]), bad], {
    retryCandidate: (c, attempt) => (c === bad && attempt === 1 ? safe : null),
  });
  assert.equal(out.decisions[1].attempts[0].reason, "nodeEmbedding");
  assert.equal(out.decisions[1].acceptedAttempt, 1);
  assert.deepEqual(out.graph.nodes[2].point, safe.seamPoint);
});

test("A moved loop cannot enter another field's hole even without any boundary crossing", () => {
  const base = grid(3);
  base.edges[0].segments = loop(0, [
    [0, 0],
    [18, 0],
    [18, 8],
    [0, 8],
    [0, 0],
  ]).segments;
  base.edges[1].segments = loop(1, [
    [10, 1],
    [16, 1],
    [16, 6],
    [10, 6],
    [10, 1],
  ]).segments;
  base.nodes[1].point = [10, 1];
  base.faces[0].rings.push([{ id: 1, reverse: true }]);
  base.faces[2].labels = [];
  for (const e of base.edges) e.seamMovable = true;
  const bad = loop(2, [
    [11, 2],
    [12, 2],
    [12, 3],
    [11, 3],
    [11, 2],
  ]);
  const out = compare(base, [rotate(base.edges[0]), bad]);
  assert.equal(out.decisions[1].reason, "nodeEmbedding");
  assert.deepEqual(out.graph.edges[2], base.edges[2]);
});

test("Manual locks and glyph envelopes remain hard constraints for seam transactions", () => {
  const base = grid(3);
  for (const e of base.edges) e.seamMovable = true;
  base.edges[0].manual = true;
  const tooSmall = loop(1, [
    [10, 0],
    [11, 0],
    [11, 1],
    [10, 1],
    [10, 0],
  ]);
  const out = compare(base, [
    rotate(base.edges[2]),
    rotate(base.edges[0]),
    tooSmall,
  ]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, false, false],
  );
  assert.equal(out.decisions[1].reason, "manual");
  assert.equal(out.decisions[2].reason, "labelOutside");
});

test("A seam cache is private to one call and cannot survive caller mutation or a different flatten tolerance", () => {
  const base = grid(2);
  for (const e of base.edges) e.seamMovable = true;
  base.faces[1].labels = [];
  compare(base, [rotate(base.edges[1])]);
  base.edges[0].segments = loop(0, [
    [0, 0],
    [9, 0],
    [9, 6],
    [0, 6],
    [0, 0],
  ]).segments;
  const bad = loop(1, [
    [7, 1],
    [8, 1],
    [8, 2],
    [7, 2],
    [7, 1],
  ]);
  const out = compare(base, [bad], { flatMm: 0.01 });
  assert.equal(out.decisions[0].reason, "nodeEmbedding");
});
