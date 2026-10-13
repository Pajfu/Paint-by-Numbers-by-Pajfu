const test = require("node:test"),
  assert = require("node:assert/strict");
const guard = require("../benchmark/lib/contour-graph.cjs");
// Every existing safety scenario must produce identical decisions and rollback
// with the indexed traversal and the exhaustive reference.
const G = { ...guard };
for (const name of ["validate", "applyCandidates"])
  G[name] = (...args) => {
    const result = guard[name](...args);
    const reference = [...args];
    reference[2] = {
      ...args[2],
      pairSearch: "all",
      incremental: false,
      distanceSearch: "linear",
      candidateCopy: "full",
      collisionAxes: false,
      segmentFlattenCache: false,
    };
    assert.deepEqual(result, guard[name](...reference));
    return result;
  };
const F = require("../benchmark/lib/adaptive-contour.cjs");
const line = (a, b) => ({ type: "L", points: [a, b] });
const curve = (x) => ({
  id: "mid",
  segments: [
    {
      type: "C",
      points: [
        [10, 0],
        [x, 5],
        [x, 15],
        [10, 20],
      ],
    },
  ],
});
function fixture() {
  const nodes = [
    ["tl", [0, 0]],
    ["tm", [10, 0]],
    ["tr", [20, 0]],
    ["br", [20, 20]],
    ["bm", [10, 20]],
    ["bl", [0, 20]],
  ].map(([id, point]) => ({ id, point }));
  const edges = [
    ["topL", "tl", "tm"],
    ["topR", "tm", "tr"],
    ["right", "tr", "br"],
    ["bottomR", "br", "bm"],
    ["bottomL", "bm", "bl"],
    ["left", "bl", "tl"],
    ["mid", "tm", "bm"],
  ].map(([id, from, to]) => ({
    id,
    from,
    to,
    segments: [
      line(
        nodes.find((n) => n.id === from).point,
        nodes.find((n) => n.id === to).point,
      ),
    ],
  }));
  const refs = (ids) => ids.map((id) => ({ id }));
  const faces = [
    {
      id: "l",
      rings: [refs(["topL", "mid", "bottomL", "left"])],
      labels: [
        {
          polygon: [
            [7, 8],
            [9, 8],
            [9, 12],
            [7, 12],
          ],
        },
      ],
    },
    {
      id: "r",
      rings: [
        [...refs(["topR", "right", "bottomR"]), { id: "mid", reverse: true }],
      ],
      labels: [],
    },
  ];
  return { nodes, edges, faces };
}
test("Private flatten reuse preserves exact output, precision and fresh public validation after caller edits", () => {
  const base = fixture(),
    input = [curve(10.5), curve(10.7)],
    flatten = F.flatten;
  let calls = 0;
  F.flatten = (...args) => {
    calls++;
    return flatten(...args);
  };
  try {
    const reference = guard.applyCandidates(base, input, {
      segmentFlattenCache: false,
    });
    const before = calls;
    calls = 0;
    const current = guard.applyCandidates(base, input);
    assert.deepEqual(current, reference);
    assert(
      calls < before,
      JSON.stringify({ reference: before, cached: calls }),
    );
    for (const flatMm of [0.002, 0.0005])
      assert.deepEqual(
        guard.validate(current.graph, base, { flatMm }),
        guard.validate(current.graph, base, {
          flatMm,
          segmentFlattenCache: false,
        }),
      );
    current.graph.edges.find((e) => e.id === "mid").segments[0].points[1][0] =
      -50;
    const edited = guard.validate(current.graph, base);
    assert.equal(edited.ok, false);
    assert.deepEqual(
      edited,
      guard.validate(current.graph, base, { segmentFlattenCache: false }),
    );
  } finally {
    F.flatten = flatten;
  }
});
test("Lazy retries stop at first safe candidate and preserve earlier accepted edits", () => {
  const base = fixture(),
    calls = [];
  const retryCandidate = (original, attempt) => {
    calls.push(attempt);
    return curve(10.5);
  };
  const out = guard.applyCandidates(base, [curve(11), curve(5)], {
    retryCandidate,
  });
  assert.deepEqual(calls, [1]);
  assert.equal(out.decisions[1].acceptedAttempt, 1);
  assert.equal(out.decisions[1].attempts[0].ok, false);
  assert.deepEqual(
    out.graph.edges.find((e) => e.id === "mid").segments,
    curve(10.5).segments,
  );
  assert.deepEqual(
    out,
    guard.applyCandidates(base, [curve(11), curve(5)], {
      retryCandidate,
      incremental: false,
      pairSearch: "all",
    }),
  );
});
test("Retries are bounded and all rejected variants leave the graph unchanged", () => {
  const base = fixture(),
    copy = structuredClone(base),
    calls = [];
  const out = guard.applyCandidates(base, [curve(5)], {
    retryCandidate: (c, i) => {
      calls.push(i);
      return curve(4);
    },
  });
  assert.deepEqual(calls, [1, 2]);
  assert.equal(out.decisions[0].attempts.length, 3);
  assert.equal(out.decisions[0].acceptedAttempt, null);
  assert.deepEqual(out.graph, base);
  assert.deepEqual(base, copy);
  assert.throws(
    () =>
      guard.applyCandidates(base, [curve(5)], {
        retryCandidate: () => ({ ...curve(11), id: "other" }),
      }),
    /same edge/,
  );
});
test("Safe shared curve is accepted once and reversed identically in its two faces", () => {
  const base = fixture(),
    copy = structuredClone(base),
    out = G.applyCandidates(base, [curve(11)]);
  assert.deepEqual(out.decisions, [{ id: "mid", ok: true }]);
  assert.deepEqual(base, copy);
  const edge = out.graph.edges.find((e) => e.id === "mid");
  const fit = { ...edge, anchors: [0, 1] };
  assert.deepEqual(F.reverseChain(F.reverseChain(fit)), fit);
  assert.ok(
    G.rings(out.graph, out.graph.faces[0], 0.002)[0].some(
      (p) => p[0] > 10 && p[0] < 11,
    ),
  );
});
test("Rejected candidate rolls back only its edge and retains earlier safe change", () => {
  const base = fixture(),
    out = G.applyCandidates(base, [curve(11), curve(5)]);
  assert.equal(out.decisions[0].ok, true);
  assert.equal(out.decisions[1].ok, false);
  assert.match(out.decisions[1].reason, /label/);
  assert.deepEqual(
    out.graph.edges.find((e) => e.id === "mid").segments,
    curve(11).segments,
  );
});
test("Manual boundaries and junction positions cannot move", () => {
  const base = fixture();
  base.edges.find((e) => e.id === "mid").manual = true;
  assert.equal(
    G.applyCandidates(base, [curve(11)]).decisions[0].reason,
    "manual",
  );
  delete base.edges.find((e) => e.id === "mid").manual;
  const bad = curve(11);
  bad.segments[0].points[0] = [10.1, 0];
  assert.equal(G.applyCandidates(base, [bad]).decisions[0].reason, "junction");
});
test("Control-hull collision check detects crossings and tangencies between samples", () => {
  const base = fixture();
  base.nodes.push(
    { id: "a", point: [10.5, 2] },
    { id: "b", point: [10.5, 18] },
  );
  base.edges.push({
    id: "wall",
    from: "a",
    to: "b",
    segments: [line([10.5, 2], [10.5, 18])],
  });
  assert.equal(
    G.applyCandidates(base, [curve(11)]).decisions[0].reason,
    "intersectionOrUncertain",
  );
  assert.equal(
    G.disjoint(
      {
        type: "C",
        points: [
          [0, 0],
          [1, 2],
          [2, 2],
          [3, 0],
        ],
      },
      line([0, 1.5], [3, 1.5]),
    ),
    false,
  );
  assert.equal(
    G.disjoint(line([0, 0], [1, 0]), line([1, 0], [2, 0]), [1, 0]),
    true,
  );
  assert.equal(
    G.disjoint(line([0, 0], [2, 0]), line([1, 0], [2, 0]), [2, 0]),
    false,
  );
});
test("A curve cannot jump over a hole even when its final boundary does not cross it", () => {
  const base = fixture();
  base.faces[0].labels = [];
  const p = [
    [7, 8],
    [8, 8],
    [8, 12],
    [7, 12],
    [7, 8],
  ];
  base.nodes.push({ id: "h", point: p[0] });
  base.edges.push({
    id: "hole",
    from: "h",
    to: "h",
    segments: p.slice(1).map((q, i) => line(p[i], q)),
  });
  base.faces[0].rings.push([{ id: "hole" }]);
  assert.equal(G.validate(base).ok, true);
  assert.equal(
    G.applyCandidates(base, [curve(3)]).decisions[0].reason,
    "holeOutside",
  );
});
test("Glyph envelope, not only its center, must stay inside the face", () => {
  const base = fixture();
  base.faces[0].labels = [
    {
      polygon: [
        [8, 9],
        [9.9, 9],
        [9.9, 11],
        [8, 11],
      ],
    },
  ];
  const r = G.applyCandidates(base, [curve(9.5)]);
  assert.equal(r.decisions[0].ok, false);
  assert.match(r.decisions[0].reason, /label/);
});
test("Invalid self-returning curve and unsupported baseline are rejected", () => {
  const base = fixture(),
    bad = curve(11);
  bad.segments = [
    {
      type: "C",
      points: [
        [10, 0],
        [20, 20],
        [0, 20],
        [10, 0],
      ],
    },
    line([10, 0], [10, 20]),
  ];
  assert.equal(G.applyCandidates(base, [bad]).decisions[0].ok, false);
  base.edges[0].segments[0].points[0] = [0.1, 0];
  assert.throws(() => G.applyCandidates(base, []), /Invalid baseline/);
});
test("Actual continuous fitter output passes graph and frozen glyph-envelope checks", () => {
  const base = fixture(),
    edge = base.edges.find((e) => e.id === "mid");
  const raw = [
    [10, 0],
    [10.2, 5],
    [9.8, 10],
    [10.2, 15],
    [10, 20],
  ];
  edge.segments = raw.slice(1).map((p, i) => line(raw[i], p));
  const fit = F.fitSharedChain(raw, { toleranceMm: 0.6 });
  const out = G.applyCandidates(base, [{ id: "mid", segments: fit.segments }]);
  assert.equal(out.decisions[0].ok, true);
  assert.deepEqual(base.faces[0].labels, out.graph.faces[0].labels);
});

test("Disconnected component cannot silently change containing face", () => {
  const base = fixture();
  base.nodes.push(
    { id: "a", point: [10.5, 5] },
    { id: "b", point: [10.5, 15] },
  );
  base.edges.push({
    id: "island",
    from: "a",
    to: "b",
    segments: [line([10.5, 5], [10.5, 15])],
  });
  assert.equal(
    G.applyCandidates(base, [curve(11)]).decisions[0].reason,
    "nodeEmbedding",
  );
});

test("A glyph too close for the flattening accuracy is uncertain, not certified", () => {
  const base = fixture();
  base.edges.find((e) => e.id === "mid").segments = curve(10).segments;
  base.faces[0].labels = [
    {
      polygon: [
        [8, 9],
        [9.999, 9],
        [9.999, 11],
        [8, 11],
      ],
    },
  ];
  assert.equal(
    G.validate(base, base, { refineMembership: false }).reason,
    "labelOutside",
  );
  assert.equal(G.validate(base).ok, true);
  assert.equal(G.validate(base, base, { flatMm: 0.0001 }).ok, true);
});

test("An exact linear snapshot has no invented flattening error at a valid glyph margin", () => {
  const base = fixture();
  base.faces[0].labels[0].polygon[1][0] = 9.999;
  base.faces[0].labels[0].polygon[2][0] = 9.999;
  assert.equal(G.validate(base).ok, true);
  assert.equal(G.validate(base, base, { flatMm: 0.1 }).ok, true);
});

test("Distance broad phase agrees at epsilon boxes, diagonals and near endpoints", () => {
  for (const delta of [-1e-8, -1e-10, 0, 1e-10, 1e-8]) {
    const base = fixture();
    base.faces[0].labels[0].polygon[1][0] = 10 - 0.002 - 1e-9 + delta;
    assert.deepEqual(
      guard.validate(base),
      guard.validate(base, base, { distanceSearch: "linear" }),
    );
    // Check the same uncertain contacts after a safe skew of the entire graph:
    // this exercises non-axis-aligned edges and endpoint projection.
    const skew = ([x, y]) => [x + y * 0.7, y];
    for (const n of base.nodes) n.point = skew(n.point);
    for (const e of base.edges)
      for (const s of e.segments) s.points = s.points.map(skew);
    for (const f of base.faces)
      for (const label of f.labels || [])
        label.polygon = label.polygon.map(skew);
    assert.deepEqual(
      guard.validate(base),
      guard.validate(base, base, { distanceSearch: "linear" }),
    );
  }
  assert.throws(
    () => guard.validate(fixture(), undefined, { distanceSearch: "invalid" }),
    /Invalid distance search/,
  );
});

test("Indexed long-ring membership preserves exact reference QA, retries and rollback", () => {
  const base = fixture();
  for (const edge of base.edges) {
    const [a, b] = edge.segments[0].points;
    const points = Array.from({ length: 41 }, (_, i) =>
      a.map((v, k) => (i === 40 ? b[k] : v + ((b[k] - v) * i) / 40)),
    );
    edge.segments = points.slice(1).map((p, i) => line(points[i], p));
  }
  const stats = {};
  assert.equal(guard.validate(base, base, { stats }).ok, true);
  assert.ok(stats.ringIndexQueries > 0);
  assert.ok(stats.ringIndexBuilds > 0);
  for (const mode of ["boxed", "linear"]) {
    assert.deepEqual(
      guard.validate(base),
      guard.validate(base, base, { distanceSearch: mode }),
    );
    const options = { retryCandidate: () => curve(10.5) };
    assert.deepEqual(
      guard.applyCandidates(base, [curve(11), curve(5)], options),
      guard.applyCandidates(base, [curve(11), curve(5)], {
        ...options,
        distanceSearch: mode,
      }),
    );
  }
  const mutated = structuredClone(base);
  mutated.faces[0].labels[0].polygon[1][0] = 10;
  assert.deepEqual(
    guard.validate(mutated),
    guard.validate(mutated, mutated, { distanceSearch: "linear" }),
  );
  assert.equal(guard.validate(mutated).reason, "labelOutside");
});

test("Curve uncertainty belongs only to curved chords, never to an exact distant straight boundary", () => {
  const base = {
    nodes: [{ id: 0, point: [0, 0] }],
    edges: [
      {
        id: 0,
        from: 0,
        to: 0,
        segments: [
          {
            type: "C",
            points: [
              [0, 0],
              [3, -0.2],
              [7, -0.2],
              [10, 0],
            ],
          },
          {
            type: "L",
            points: [
              [10, 0],
              [10, 10],
            ],
          },
          {
            type: "L",
            points: [
              [10, 10],
              [0, 10],
            ],
          },
          {
            type: "L",
            points: [
              [0, 10],
              [0, 0],
            ],
          },
        ],
      },
    ],
    faces: [
      {
        id: 0,
        rings: [[{ id: 0 }]],
        labels: [
          {
            polygon: [
              [0.001, 4],
              [2, 4],
              [2, 6],
              [0.001, 6],
            ],
          },
        ],
      },
    ],
  };
  for (const reverse of [false, true]) {
    base.faces[0].rings[0][0].reverse = reverse;
    assert.equal(guard.validate(base).ok, true);
    assert.equal(
      guard.validate(base, base, {
        segmentUncertainty: false,
        refineMembership: false,
      }).reason,
      "labelOutside",
    );
    assert.deepEqual(
      guard.validate(base),
      guard.validate(base, base, {
        distanceSearch: "linear",
        pairSearch: "all",
      }),
    );
  }
  base.faces[0].labels = [
    {
      polygon: [
        [5, -0.15],
        [5.1, -0.15],
        [5.1, 1],
        [5, 1],
      ],
    },
  ];
  assert.equal(guard.validate(base).reason, "labelOutside");
});
