const test = require("node:test"),
  assert = require("node:assert/strict"),
  B = require("../src/engine/contours/brush-core.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs");
const rectangle = (width, height, x = 0, y = 0) => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
  [x, y],
];
const rotate = (ring, angle) =>
  ring.map(([x, y]) => [
    x * Math.cos(angle) - y * Math.sin(angle),
    x * Math.sin(angle) + y * Math.cos(angle),
  ]);

test("Physical vector disk core handles rotated rectangles and uncertain exact thresholds", () => {
  for (const angle of [0, Math.PI / 7, Math.PI / 2]) {
    for (const [width, status] of [
      [0.8, "tooNarrow"],
      [1, "uncertain"],
      [1.4, "fits"],
    ]) {
      const q = B.measureFace([rotate(rectangle(width, 5), angle)]);
      assert.equal(q.status, status, `${width} ${angle}`);
      if (status === "tooNarrow") assert(q.clearanceUpperMm < 0.5);
      if (status === "fits") assert(q.witness.clearanceLowerMm >= 0.5);
    }
  }
});
test("Holes exclude apparent centers; ring orientation and order do not change certificates", () => {
  const outer = rectangle(10, 10),
    hole = rectangle(9.4, 9.4, 0.3, 0.3);
  for (const rings of [
    [outer, hole],
    [hole.reverse(), outer.reverse()],
  ]) {
    const q = B.measureFace(rings, { seeds: [[5, 5]], maxCells: 20000 });
    assert.equal(q.status, "tooNarrow");
    assert.equal(q.witness, null);
    assert(q.clearanceUpperMm < 0.5);
  }
});
test("A long thin strip cannot pass just because its area is large", () => {
  const q = B.measureFace([rotate(rectangle(100, 0.8), Math.PI / 7)]);
  assert.equal(q.status, "tooNarrow");
  assert(q.clearanceUpperMm < 0.5);
});
test("Disk fit in a dumbbell or terminal-tail shape does not certify the corridor or tail", () => {
  const dumbbell = [
      [0, 0],
      [4, 0],
      [4, 1.8],
      [8, 1.8],
      [8, 0],
      [12, 0],
      [12, 4],
      [8, 4],
      [8, 2.2],
      [4, 2.2],
      [4, 4],
      [0, 4],
      [0, 0],
    ],
    tail = [
      [0, 0],
      [4, 0],
      [4, 1.8],
      [14, 1.8],
      [14, 2.2],
      [4, 2.2],
      [4, 4],
      [0, 4],
      [0, 0],
    ];
  for (const ring of [dumbbell, tail]) {
    const before = structuredClone(ring),
      q = B.measureFace([ring]);
    assert.equal(q.status, "fits");
    assert.deepEqual(ring, before);
    assert(q.witness.centerMm[0] < 4 || q.witness.centerMm[0] > 8);
  }
});
test("Cell and precision limits report uncertainty, never success or a forced blocker", () => {
  const triangle = [
    [0, 0],
    [4, 0],
    [0, 4],
    [0, 0],
  ];
  const q = B.measureFace([triangle], { maxCells: 1, brushMm: 2.4 });
  assert.equal(q.status, "uncertain");
  assert.equal(q.stopReason, "cellBudget");
  assert.equal(q.witness, null);
  const border = B.measureFace([rectangle(1, 2)]);
  assert.equal(border.stopReason, "measurementPrecision");
});
test("Flattening uncertainty applies to both positive and negative certificates", () => {
  assert.equal(
    B.measureFace([rectangle(1.003, 3)], { flattenErrorMm: 0.002 }).status,
    "uncertain",
  );
  assert.equal(
    B.measureFace([rectangle(0.997, 3)], { flattenErrorMm: 0.002 }).status,
    "uncertain",
  );
  assert.equal(
    B.measureFace([rectangle(1.01, 3)], { flattenErrorMm: 0.002 }).status,
    "fits",
  );
  assert.equal(
    B.measureFace([rectangle(0.99, 3)], { flattenErrorMm: 0.002 }).status,
    "tooNarrow",
  );
});
test("Same physical geometry at 10/16/20/40 px per cm and lattice translations has consistent status", () => {
  for (const px of [10, 16, 20, 40])
    for (const phase of [0, 0.37]) {
      const mm = 10 / px;
      for (const [width, status] of [
        [0.8, "tooNarrow"],
        [1.4, "fits"],
      ]) {
        const pixels = rectangle(width / mm, 5 / mm, phase, phase),
          physical = pixels.map((p) => p.map((v) => v * mm));
        assert.equal(B.measureFace([physical]).status, status);
      }
    }
});
test("Indexed and exhaustive distance/crossing queries give identical physical evidence", () => {
  const ring = [];
  for (let i = 0; i < 128; i++) {
    const t = (i * Math.PI * 2) / 128;
    ring.push([5 + 3 * Math.cos(t), 5 + 0.4 * Math.sin(t)]);
  }
  ring.push(ring[0].slice());
  const options = { maxCells: 10000 };
  assert.deepEqual(
    B.measureFace([ring], options),
    B.measureFace([ring], { ...options, spatial: false }),
  );
});
test("Final cubic paths are measured with physical flattening bounds, independent of renderer pixels", () => {
  const k = 0.5522847498307936,
    r = 2;
  const points = [
      [r, 0],
      [0, r],
      [-r, 0],
      [0, -r],
      [r, 0],
    ],
    controls = [
      [
        [r, k * r],
        [k * r, r],
      ],
      [
        [-k * r, r],
        [-r, k * r],
      ],
      [
        [-r, -k * r],
        [-k * r, -r],
      ],
      [
        [k * r, -r],
        [r, -k * r],
      ],
    ],
    graph = {
      nodes: [{ id: 0, point: points[0] }],
      edges: [
        {
          id: 0,
          from: 0,
          to: 0,
          segments: controls.map((c, i) => ({
            type: "C",
            points: [points[i], ...c, points[i + 1]],
          })),
        },
      ],
      faces: [{ id: 0, rings: [[{ id: 0 }]], labels: [] }],
    };
  assert.equal(G.validate(graph, graph).ok, true);
  const before = structuredClone(graph),
    q = B.graphCores(graph);
  assert.deepEqual(graph, before);
  assert.equal(q.counts.fits, 1);
  assert(Math.abs(q.fields[0].witness.clearanceLowerMm - r) < 0.01);
  assert.match(q.scope, /tails, necks.*not certified/);
});
test("Invalid physical parameters and open/malformed rings fail explicitly", () => {
  for (const options of [
    { brushMm: 0 },
    { brushMm: NaN },
    { flattenErrorMm: -1 },
    { precisionMm: Infinity },
    { maxCells: 0 },
  ])
    assert.throws(() => B.measureFace([rectangle(3, 3)], options));
  assert.throws(() =>
    B.measureFace([
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    ]),
  );
});
test("Only a validated convex label box can replace repeated boundary searches", () => {
  const ring = rectangle(4, 4),
    graph = {
      nodes: [{ id: 0, point: ring[0] }],
      edges: [
        {
          id: 0,
          from: 0,
          to: 0,
          segments: ring
            .slice(1)
            .map((p, i) => ({ type: "L", points: [ring[i], p] })),
        },
      ],
      faces: [
        {
          id: 0,
          rings: [[{ id: 0 }]],
          labels: [{ polygon: rectangle(1.4, 1.6, 1, 1).slice(0, -1) }],
        },
      ],
    };
  assert.equal(G.validate(graph, graph).ok, true);
  const ordinary = B.graphCores(graph),
    fast = B.graphCores(graph, { validatedLabelBoxes: true });
  assert.equal(ordinary.counts.fits, fast.counts.fits);
  assert.equal(ordinary.labelCertificates, 0);
  assert.equal(fast.labelCertificates, 1);
  assert.equal(fast.distanceEvaluations, 0);
  assert(fast.fields[0].witness.clearanceLowerMm >= 0.5);
  assert.equal(
    B.graphCores(graph, { validatedLabelBoxes: true, brushMm: 3 })
      .labelCertificates,
    0,
  );
  assert.throws(() =>
    B.graphCores(graph, { validatedLabelBoxes: true, brushMm: 0 }),
  );
  // A bow-tie is not a disk certificate, even if this diagnostic caller lies
  // about having validated its labels. The public boundary path stays default.
  graph.faces[0].labels[0].polygon = [
    [1, 1],
    [3, 3],
    [1, 3],
    [3, 1],
  ];
  assert.equal(
    B.graphCores(graph, { validatedLabelBoxes: true }).labelCertificates,
    0,
  );
});
