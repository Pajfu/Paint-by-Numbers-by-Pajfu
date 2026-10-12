const test = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../benchmark/lib/contour-graph.cjs"),
  { grid } = require("./fixtures/contour-grid.cjs");
function rotate(edge) {
  const segments = [...edge.segments.slice(1), edge.segments[0]];
  return { id: edge.id, seamPoint: segments[0].points[0], segments };
}
function loop(id, ps) {
  return {
    id,
    seamPoint: ps[0],
    segments: ps.slice(1).map((p, i) => ({ type: "L", points: [ps[i], p] })),
  };
}
function compare(base, candidates, options = {}) {
  const before = structuredClone(base),
    input = structuredClone(candidates),
    stats = {};
  const out = G.applyCandidates(base, candidates, { ...options, stats });
  for (const reference of [
    { geometryLookup: false, baselineGeometry: false },
    { collisionBounds: false },
    { nodeBounds: false },
    { localStructure: false },
    { transactionIndex: false },
    { candidateCopy: "full", incremental: false },
    { pairSearch: "all", incremental: false, distanceSearch: "linear" },
  ])
    assert.deepEqual(
      out,
      G.applyCandidates(base, candidates, { ...options, ...reference }),
    );
  assert.deepEqual(base, before);
  assert.deepEqual(candidates, input);
  assert.equal(G.validate(out.graph, base).ok, true);
  return { ...out, stats };
}
test("Owned structure supports sparse ids, changing counts, earlier accepts, manual and glyph rollback", () => {
  const base = grid(6);
  for (const e of base.edges) {
    const id = e.id;
    e.id = `edge-${id * 23}`;
    e.from = e.to = `node-${id * 37}`;
    e.seamMovable = true;
    base.nodes[id].id = e.from;
    base.faces[id].rings[0][0].id = e.id;
  }
  base.edges[2].manual = true;
  const shrunk = loop(base.edges[1].id, [
    [10, 0],
    [11, 0],
    [11, 1],
    [10, 1],
    [10, 0],
  ]);
  const first = rotate(base.edges[0]);
  // A count change shifts every subsequent numeric collision offset.
  const s = first.segments[0],
    m = s.points[0].map((v, k) => (v + s.points[1][k]) / 2);
  first.segments.splice(
    0,
    1,
    { type: "L", points: [s.points[0], m] },
    { type: "L", points: [m, s.points[1]] },
  );
  const out = compare(base, [
    first,
    shrunk,
    rotate(base.edges[2]),
    rotate(base.edges[3]),
    rotate(base.edges[0]),
  ]);
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, false, false, true, true],
  );
  assert.equal(out.decisions[2].reason, "manual");
  assert.equal(out.stats.structureBuilds, 1);
});
test("Invalid candidate segments and endpoints give identical rejection reasons without cached exemptions", () => {
  const base = grid(2),
    edge = base.edges[0];
  edge.seamMovable = true;
  const candidates = [
    { id: 0, segments: [] },
    {
      id: 0,
      segments: [
        {
          type: "Q",
          points: [
            [0, 0],
            [1, 1],
          ],
        },
      ],
    },
    {
      id: 0,
      segments: [
        {
          type: "L",
          points: [
            [0, 0],
            [NaN, 1],
          ],
        },
      ],
    },
    {
      id: 0,
      segments: [
        {
          type: "L",
          points: [
            [0, 0],
            [0, 0],
          ],
        },
      ],
    },
    {
      id: 0,
      segments: [
        {
          type: "L",
          points: [
            [0, 0],
            [1, 1],
          ],
        },
        {
          type: "L",
          points: [
            [2, 2],
            [0, 0],
          ],
        },
      ],
    },
    {
      id: 0,
      segments: [
        {
          type: "L",
          points: [
            [1, 1],
            [2, 2],
          ],
        },
      ],
    },
    rotate(edge),
  ];
  const out = compare(base, candidates);
  assert.deepEqual(
    out.decisions.map((d) => d.reason || "ok"),
    [
      "empty",
      "invalidSegment",
      "invalidSegment",
      "selfIntersectionOrUncertain",
      "openChain",
      "junction",
      "ok",
    ],
  );
});
test("Node movement still requires an explicitly movable isolated seam", () => {
  const base = grid(3);
  const out = compare(base, [rotate(base.edges[0])]);
  assert.equal(out.decisions[0].reason, "graphChanged");
  assert.deepEqual(out.graph, base);
});
test("Retry callback cannot alter owned manual, node or label baseline through caller objects", () => {
  for (const options of [
    {},
    { localStructure: false },
    { incremental: false },
  ]) {
    const base = grid(2);
    base.edges[0].manual = true;
    base.edges[1].seamMovable = true;
    const original = structuredClone(base),
      bad = loop(1, [
        [10, 0],
        [11, 0],
        [11, 1],
        [10, 1],
        [10, 0],
      ]);
    let calls = 0;
    const out = G.applyCandidates(base, [bad, rotate(original.edges[0])], {
      ...options,
      retryCandidate: (candidate) => {
        if (candidate.id !== 1) return null;
        calls++;
        base.edges[0].manual = false;
        base.edges[0].segments = [];
        base.nodes[0].point = [100, 100];
        base.faces[0].labels = [];
        return { id: 1, segments: original.edges[1].segments };
      },
    });
    assert.equal(calls, 1);
    assert.equal(out.decisions[0].acceptedAttempt, 1);
    assert.equal(out.decisions[1].reason, "manual");
    assert.deepEqual(out.graph, original);
    assert.equal(G.validate(out.graph, original).ok, true);
  }
});
test("Private structure cannot survive another call or bypass public validation of externally modified input", () => {
  const base = grid(2);
  base.edges[0].seamMovable = true;
  compare(base, [rotate(base.edges[0])]);
  base.edges[1].segments[0].points[1][0] = NaN;
  assert.equal(G.validate(base).reason, "invalidSegment");
  assert.throws(
    () => G.applyCandidates(base, []),
    /Invalid baseline: invalidSegment/,
  );
});
test("Diagnostic coordinates are detached from graph curves and node snapshots", () => {
  const base = grid(2);
  base.edges[1].manual = true;
  base.edges[1].segments = base.edges[1].segments.map((s) => ({
    type: "C",
    points: [
      s.points[0],
      s.points[0].map((v, k) => v + (s.points[1][k] - v) / 3),
      s.points[0].map((v, k) => v + (2 * (s.points[1][k] - v)) / 3),
      s.points[1],
    ],
  }));
  base.faces[0].rings.push([{ id: 1 }]); // deliberately outside its containing face
  const original = structuredClone(base),
    diagnostics = {};
  assert.equal(G.validate(base, base, { diagnostics }).reason, "holeOutside");
  assert.deepEqual(diagnostics.point, [10, 0]);
  diagnostics.point[0] += 100;
  assert.deepEqual(base, original);
});
test("Switching reference modes during a retry still checks collisions and commits the index for later focused QA", () => {
  const run = (localStructure) => {
    const base = grid(2);
    base.edges.forEach((e) => (e.seamMovable = true));
    const options = { localStructure };
    options.retryCandidate = () => {
      options.pairSearch = "all";
      options.focusPairs = false;
      return loop(1, [
        [8, 0],
        [16, 0],
        [16, 6],
        [8, 6],
        [8, 0],
      ]);
    };
    function* candidates() {
      yield loop(1, [
        [10, 0],
        [11, 0],
        [11, 1],
        [10, 1],
        [10, 0],
      ]);
      options.pairSearch = "indexed";
      options.focusPairs = true;
      options.retryCandidate = null;
      yield loop(0, [
        [0, 0],
        [9, 0],
        [9, 6],
        [0, 6],
        [0, 0],
      ]);
    }
    return G.applyCandidates(base, candidates(), options);
  };
  const out = run(true);
  assert.deepEqual(out, run(false));
  assert.equal(out.decisions[0].acceptedAttempt, 1);
  assert.equal(out.decisions[1].reason, "intersectionOrUncertain");
});
test("Full baseline/final still inspect every segment while private trials inspect only their replacement", () => {
  const base = grid(40),
    candidates = base.edges.map((e) => {
      e.seamMovable = true;
      return rotate(e);
    });
  const fast = compare(base, candidates),
    stats = {};
  const reference = G.applyCandidates(base, candidates, {
    localStructure: false,
    stats,
  });
  assert.deepEqual(fast.graph, reference.graph);
  assert.equal(fast.stats.structuralSegmentsChecked, 2 * 40 * 4 + 40 * 4);
  assert.equal(stats.structuralSegmentsChecked, (2 + 40) * 40 * 4);
  assert.equal(fast.stats.exactPairChecks, stats.exactPairChecks);
  assert.equal(fast.stats.structuralNodesChecked, 2 * 40 + 40);
  assert.equal(fast.stats.faceChecks, stats.faceChecks);
});

test("Original geometry is cached only within an owned session; full entry and exit stay fresh", () => {
  const base = grid(5);
  base.edges.forEach((e) => (e.seamMovable = true));
  const fastStats = {},
    slowStats = {},
    candidates = base.edges.map(rotate);
  const fast = G.applyCandidates(base, candidates, { stats: fastStats });
  const slow = G.applyCandidates(base, candidates, {
    stats: slowStats,
    geometryLookup: false,
    baselineGeometry: false,
  });
  assert.deepEqual(fast, slow);
  assert.ok(fastStats.baselineGeometryHits > 0);
  assert.ok(
    fastStats.baselineGeometryBuilds < slowStats.baselineGeometryBuilds,
  );
  assert.equal(fastStats.faceChecks, slowStats.faceChecks);
  const empty = {};
  G.applyCandidates(base, [], { stats: empty });
  assert.equal(empty.baselineGeometryBuilds, 2 * base.faces.length);
  assert.equal(empty.baselineGeometryHits || 0, 0);
  const altered = structuredClone(base);
  altered.faces[0].labels = [
    {
      polygon: [
        [100, 100],
        [101, 100],
        [101, 101],
        [100, 101],
      ],
    },
  ];
  assert.throws(
    () => G.applyCandidates(altered, candidates),
    /Invalid baseline: labelOutside/,
  );
});

test("Changing flatten precision invalidates owned baseline and seam geometry", () => {
  const base = grid(2);
  base.edges.forEach((e) => (e.seamMovable = true));
  base.edges[0].segments[0] = {
    type: "C",
    points: [
      [0, 0],
      [2, 0.9],
      [4, 0.9],
      [6, 0],
    ],
  };
  function run(reference = false) {
    const options = {
      refineMembership: false,
      flatMm: 0.002,
      ...(reference
        ? { localSeams: false, baselineGeometry: false, geometryLookup: false }
        : {}),
    };
    function* candidates() {
      yield rotate(base.edges[0]);
      yield rotate(base.edges[1]);
      options.flatMm = 0.1;
      yield loop(1, [
        [6.05, 0],
        [16, 0],
        [16, 6],
        [6.05, 6],
        [6.05, 0],
      ]);
    }
    return G.applyCandidates(base, candidates(), options);
  }
  const out = run();
  assert.deepEqual(out, run(true));
  assert.deepEqual(
    out.decisions.map((d) => d.ok),
    [true, true, false],
  );
  assert.equal(out.decisions[2].reason, "nodeEmbedding");
});
