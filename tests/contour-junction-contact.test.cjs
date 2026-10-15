const test = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../benchmark/lib/contour-graph.cjs");
const { grid } = require("./fixtures/contour-grid.cjs");
function fixture() {
  const outer = [
    [10, 0],
    [20, 0],
    [20, 20],
    [0, 20],
    [0, 0],
    [10, 0],
  ];
  const hole = [
    [10, 0],
    [8, 4],
    [12, 4],
    [10, 0],
  ];
  return {
    nodes: [{ id: 0, point: [10, 0] }],
    edges: [outer, hole].map((points, id) => ({
      id,
      from: 0,
      to: 0,
      segments: points
        .slice(1)
        .map((p, i) => ({ type: "L", points: [points[i], p] })),
    })),
    faces: [
      {
        id: 0,
        rings: [[{ id: 0 }], [{ id: 1 }]],
        labels: [
          {
            polygon: [
              [2, 2],
              [4, 2],
              [4, 4],
              [2, 4],
            ],
          },
        ],
      },
    ],
  };
}
function check(graph, baseline = graph) {
  const result = G.validate(graph, baseline);
  assert.deepEqual(
    result,
    G.validate(graph, baseline, {
      pairSearch: "all",
      distanceSearch: "linear",
    }),
  );
  return result;
}
test("A hole may contact its outer ring at a certified shared graph junction", () => {
  const base = fixture();
  assert.equal(check(base).ok, true);
  const edge = structuredClone(base.edges[0]);
  edge.segments[0] = {
    type: "C",
    points: [
      [10, 0],
      [12, -0.3],
      [18, -0.3],
      [20, 0],
    ],
  };
  const out = G.applyCandidates(base, [edge]);
  assert.equal(out.decisions[0].ok, true);
  assert.deepEqual(
    out,
    G.applyCandidates(base, [edge], {
      candidateCopy: "full",
      incremental: false,
    }),
  );
  assert.equal(check(out.graph, base).ok, true);
});
test("A loop outside the outer ring is rejected even if it shares the same junction and orientation", () => {
  const base = fixture(),
    bad = structuredClone(base);
  const ps = [
    [10, 0],
    [12, -4],
    [8, -4],
    [10, 0],
  ];
  bad.edges[1].segments = ps
    .slice(1)
    .map((p, i) => ({ type: "L", points: [ps[i], p] }));
  assert.equal(check(bad, base).reason, "holeOutside");
  const out = G.applyCandidates(base, [bad.edges[1]]);
  assert.equal(out.decisions[0].reason, "holeOutside");
  assert.deepEqual(out.graph, base);
});
test("Coincident coordinates without a shared junction ID cannot bypass collision safety", () => {
  const base = fixture();
  base.nodes.push({ id: 1, point: [10, 0] });
  base.edges[1].from = base.edges[1].to = 1;
  assert.equal(check(base).reason, "intersectionOrUncertain");
});
test("Distinct holes may touch at a shared junction without being classified as nested", () => {
  const base = fixture();
  const ps = [
    [10, 0],
    [2, 8],
    [4, 8],
    [10, 0],
  ];
  base.edges.push({
    id: 2,
    from: 0,
    to: 0,
    segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
  });
  base.faces[0].rings.push([{ id: 2 }]);
  assert.equal(check(base).ok, true);
});

test("Containment cannot change across several shared junctions", () => {
  const chains = [
    [
      [10, 0],
      [20, 0],
      [20, 20],
      [10, 20],
    ],
    [
      [10, 20],
      [0, 20],
      [0, 0],
      [10, 0],
    ],
    [
      [10, 0],
      [8, 10],
      [10, 20],
    ],
    [
      [10, 20],
      [25, 25],
      [25, -5],
      [10, 0],
    ],
  ];
  const graph = {
    nodes: [
      { id: 0, point: [10, 0] },
      { id: 1, point: [10, 20] },
    ],
    edges: chains.map((ps, id) => ({
      id,
      from: id % 2,
      to: 1 - (id % 2),
      segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
    })),
    faces: [
      {
        id: 0,
        rings: [
          [{ id: 0 }, { id: 1 }],
          [{ id: 2 }, { id: 3 }],
        ],
        labels: [],
      },
    ],
  };
  assert.equal(check(graph).reason, "holeOutside");
});

test("Moving an isolated loop completely inside an unrelated face cannot create an overlap", () => {
  const base = grid(2);
  base.edges[0].seamMovable = true;
  base.faces[0].labels = [];
  const ps = [
    [11, 1],
    [15, 1],
    [15, 5],
    [11, 5],
    [11, 1],
  ];
  const candidate = {
    id: 0,
    seamPoint: ps[0],
    segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
  };
  const bad = structuredClone(base);
  bad.edges[0].segments = candidate.segments;
  bad.nodes[0].point = candidate.seamPoint;
  const details = {};
  assert.equal(check(bad, base).reason, "nodeEmbedding");
  assert.equal(
    G.validate(bad, base, { diagnostics: details }).reason,
    "nodeEmbedding",
  );
  assert.deepEqual(details, {
    stage: "face",
    face: 1,
    node: 0,
    reason: "nodeEmbedding",
  });
  const out = G.applyCandidates(base, [candidate]);
  assert.equal(out.decisions[0].reason, "nodeEmbedding");
  assert.deepEqual(out.graph, base);
});
