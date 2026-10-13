const test = require("node:test"),
  assert = require("node:assert/strict"),
  B = require("../src/engine/contours/brush-opening.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs");
const rect = (w, h, x = 0, y = 0) => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ],
  rotate = (r, t) =>
    r.map(([x, y]) => [
      x * Math.cos(t) - y * Math.sin(t),
      x * Math.sin(t) + y * Math.cos(t),
    ]);
test("Indexed ring distances preserve all opening bounds and components on many holes, rotations and translations", () => {
  const rings = [
    rect(22, 18),
    ...Array.from({ length: 20 }, (_, i) =>
      rect(0.7, 0.9, 2 + (i % 5) * 3, 2 + Math.floor(i / 5) * 3),
    ),
  ];
  for (const angle of [0, 0.37])
    for (const squaredDistances of [false, true]) {
      const transformed = rings.map((r) =>
        rotate(r, angle).map(([x, y]) => [x + 12.3, y - 4.7]),
      );
      assert.deepEqual(
        B.measureFace(transformed, { squaredDistances }),
        B.measureFace(transformed, {
          squaredDistances,
          ringDistanceIndex: false,
        }),
      );
    }
});
test("Squared Euclidean transform matches every brute-force lattice distance, including no seeds", () => {
  let seed = 32;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let k = 0; k < 30; k++) {
    const W = 3 + (k % 5),
      H = 4 + (k % 7),
      s = Uint8Array.from({ length: W * H }, () =>
        k && random() < 0.2 ? 1 : 0,
      ),
      q = B.distances(s, W, H);
    for (let i = 0; i < q.length; i++) {
      let d = Infinity;
      for (let j = 0; j < s.length; j++)
        if (s[j])
          d = Math.min(
            d,
            ((i % W) - (j % W)) ** 2 +
              (Math.floor(i / W) - Math.floor(j / W)) ** 2,
          );
      assert.equal(q[i], d, `${k} ${i}`);
    }
  }
});
test("Weighted disk transform returns an actual minimizing seed with exact brute-force power values", () => {
  for (let k = 0; k < 15; k++) {
    const W = 7,
      H = 6,
      cost = Float64Array.from({ length: W * H }, (_, i) =>
        i % (k + 2) ? Infinity : -(((i + k) % 9) ** 2),
      ),
      q = B.distances(cost, W, H, { costs: true, nearest: true });
    for (let i = 0; i < cost.length; i++) {
      let value = Infinity;
      for (let j = 0; j < cost.length; j++)
        if (Number.isFinite(cost[j]))
          value = Math.min(
            value,
            ((i % W) - (j % W)) ** 2 +
              (Math.floor(i / W) - Math.floor(j / W)) ** 2 +
              cost[j],
          );
      assert.equal(q.values[i], value);
      const j = q.ids[i];
      assert(j >= 0 && Number.isFinite(cost[j]));
      assert.equal(
        ((i % W) - (j % W)) ** 2 +
          (Math.floor(i / W) - Math.floor(j / W)) ** 2 +
          cost[j],
        value,
      );
    }
  }
});
test("Run components and flood reference produce identical evidence for holes, diagonal strips and necks", () => {
  const shapes = [
    rect(7, 3),
    [...rotate(rect(15, 0.4), 0.7)],
    [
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
  ];
  for (const r of shapes)
    assert.deepEqual(
      B.measureFace([r], { convexShortcut: false }),
      B.measureFace([r], { convexShortcut: false, runComponents: false }),
    );
  for (const r of shapes)
    assert.deepEqual(
      B.measureFace([r], { convexShortcut: false }),
      B.measureFace([r], { convexShortcut: false, reuseClearance: false }),
      "Reusing clearance cannot change disk witnesses, bounds or fragments",
    );
  assert.deepEqual(
    B.measureFace([rect(6, 6), rect(2, 2, 2, 2)]),
    B.measureFace([rect(6, 6), rect(2, 2, 2, 2)], { runComponents: false }),
  );
});
test("Squared-distance brush kernel retains reference bounds and warnings on rotated/curved physical shapes", () => {
  const rings = [
    rotate(rect(20, 0.9, 0.04, 0.02), 0.7),
    rect(8, 4),
    Array.from({ length: 130 }, (_, i) => [
      4 + 3 * Math.cos((i * 2 * Math.PI) / 130),
      4 + 2 * Math.sin((i * 2 * Math.PI) / 130),
    ]),
  ];
  rings[2].push(rings[2][0]);
  for (const r of rings)
    assert.deepEqual(
      B.measureFace([r], { convexShortcut: false }),
      B.measureFace([r], { convexShortcut: false, squaredDistances: false }),
    );
});
test("Convex clipping bound agrees with independent analytic triangle erosion and sampled bounds", () => {
  const triangle = [
      [0, 0],
      [8, 0],
      [0, 8],
      [0, 0],
    ],
    r = 0.5,
    side = 8 - r * (2 + Math.SQRT2),
    opening = (side * side) / 2 + r * side * (2 + Math.SQRT2) + Math.PI * r * r,
    q = B.measureFace([triangle]),
    sampled = B.measureFace([triangle], {
      convexShortcut: false,
      stepMm: 0.03125,
    });
  assert(
    q.openingAreaMm2.lower <= opening && q.openingAreaMm2.upper >= opening,
  );
  assert(
    sampled.openingAreaMm2.lower <= opening &&
      sampled.openingAreaMm2.upper >= opening,
  );
  assert.equal(q.warning, false);
});

function islandGraph(ring) {
  const outside = rect(40, 20),
    segments = (r) =>
      r.slice(1).map((p, i) => ({ type: "L", points: [r[i], p] }));
  return {
    nodes: [
      { id: 0, point: outside[0] },
      { id: 1, point: ring[0] },
    ],
    edges: [
      { id: 0, from: 0, to: 0, outer: true, segments: segments(outside) },
      { id: 1, from: 1, to: 1, seamMovable: true, segments: segments(ring) },
    ],
    faces: [
      {
        id: 0,
        rings: [[{ id: 1 }]],
        labels: [{ polygon: rect(1.2, 1.5, 7, 7).slice(0, -1) }],
      },
      { id: 1, rings: [[{ id: 0 }], [{ id: 1, reverse: true }]], labels: [] },
    ],
  };
}
test("New proven disk-opening deterioration preserves baseline contours and revalidates both shared faces", () => {
  const baseline = islandGraph(rect(4, 4, 6, 6)),
    final = islandGraph([
      [6, 6],
      [10, 6],
      [10, 7.8],
      [28, 7.8],
      [28, 8.2],
      [10, 8.2],
      [10, 10],
      [6, 10],
      [6, 6],
    ]),
    before = structuredClone({ baseline, final });
  assert.equal(G.validate(final, baseline).ok, true);
  const result = B.review(baseline, final);
  assert.deepEqual({ baseline, final }, before);
  assert.deepEqual(result.report.provenWorseFields, [0]);
  assert(result.report.fallbackEdges.includes(1));
  assert.deepEqual(result.graph.edges[1].segments, baseline.edges[1].segments);
  assert.equal(result.report.finalValidation.ok, true);
  assert.equal(G.validate(result.graph, baseline).ok, true);
});
test("Existing neck warnings and resource uncertainty cannot force a fallback", () => {
  const ring = [
      [6, 6],
      [10, 6],
      [10, 7.8],
      [28, 7.8],
      [28, 8.2],
      [10, 8.2],
      [10, 10],
      [6, 10],
      [6, 6],
    ],
    graph = islandGraph(ring),
    same = B.review(graph, graph),
    unknown = B.review(graph, graph, { maxWorkCells: 1 });
  assert.equal(same.report.fallbackEdges.length, 0);
  assert.equal(unknown.report.fallbackEdges.length, 0);
  assert(unknown.report.opening.counts.unknown > 0);
});
test("Inner/outer cells enclose translated, rotated polygons and their true boundaries", () => {
  for (const angle of [0, 0.34, Math.PI / 2]) {
    const r = rotate(rect(4, 2, 0.037, 0.08), angle),
      g = B.enclose([r], 0.125);
    let areaIn = 0,
      areaOut = 0;
    for (let i = 0; i < g.cells; i++) {
      areaIn += g.inner[i] * 0.125 ** 2;
      areaOut += g.outer[i] * 0.125 ** 2;
    }
    assert(areaIn <= 8 && areaOut >= 8);
    for (let i = 1; i < r.length; i++)
      for (let j = 0; j <= 100; j++) {
        const p = r[i - 1].map((x, k) => x + ((r[i][k] - x) * j) / 100),
          x = Math.floor(p[0] / 0.125) - g.sx,
          y = Math.floor(p[1] / 0.125) - g.sy;
        assert.equal(g.outer[y * g.W + x], 1);
      }
  }
});
test("Opening bounds contain analytic rectangle disk opening and regular fields are not forced into warnings", () => {
  for (const angle of [0, 0.34])
    for (const phase of [0, 0.03]) {
      const r = rotate(rect(10, 2, phase, phase), angle),
        q = B.measureFace([r], { stepMm: 0.03125, convexShortcut: false }),
        trueArea = 20,
        opening = trueArea - (4 - Math.PI) * 0.5 ** 2,
        fraction = 1 - opening / trueArea;
      assert(q.areaMm2.lower <= trueArea && q.areaMm2.upper >= trueArea);
      assert(
        q.openingAreaMm2.lower <= opening && q.openingAreaMm2.upper >= opening,
      );
      assert(
        q.inaccessibleFraction.lower <= fraction &&
          q.inaccessibleFraction.upper >= fraction,
      );
      assert.equal(q.warning, false);
      assert.equal(q.uncertainWarning, false);
      assert.equal(q.narrowNeckWarning, false);
    }
});
test("A long thin strip is certainly inaccessible to a reference disk despite large area", () => {
  const q = B.measureFace([rect(30, 0.3)], { stepMm: 0.03125 });
  assert.equal(q.warning, true);
  assert(q.inaccessibleFraction.lower > 0.9);
  assert.equal(q.substantialCoreComponentsLowerBound, 0);
});
test("Long dumbbell neck has distinct large disk-core groups; wide bridge does not", () => {
  const shape = (neck) => [
    [0, 0],
    [8, 0],
    [8, 4 - neck / 2],
    [16, 4 - neck / 2],
    [16, 0],
    [24, 0],
    [24, 8],
    [16, 8],
    [16, 4 + neck / 2],
    [8, 4 + neck / 2],
    [8, 8],
    [0, 8],
    [0, 0],
  ];
  for (const px of [10, 16, 20, 40]) {
    const physical = shape(0.4)
        .map((p) => p.map((v) => (v * px) / 10))
        .map((p) => p.map((v) => (v * 10) / px)),
      q = B.measureFace([physical], { stepMm: 0.125 });
    assert.equal(q.narrowNeckWarning, true);
    assert.equal(q.substantialCoreComponentsLowerBound, 2);
  }
  assert.equal(
    B.measureFace([shape(2)], { stepMm: 0.125 }).narrowNeckWarning,
    false,
  );
});
test("Terminal appendage is reported as a difficult fragment; rounded corners are not called tails", () => {
  const tail = [
      [0, 0],
      [8, 0],
      [8, 3.85],
      [18, 3.85],
      [18, 4.15],
      [8, 4.15],
      [8, 8],
      [0, 8],
      [0, 0],
    ],
    q = B.measureFace([tail], { stepMm: 0.0625 });
  assert(q.thinFragmentCount >= 1);
  assert(q.thinFragmentAreaLowerMm2 > 1);
  assert.equal(q.narrowNeckWarning, false);
  assert.equal(
    B.measureFace([rect(8, 8)], { stepMm: 0.0625 }).thinFragmentCount,
    0,
  );
});
test("Small holes are included in the outer uncertainty even if no lattice center sees them", () => {
  const rings = [rect(4, 4), rect(0.02, 0.02, 1.01, 1.01)],
    g = B.enclose(rings, 0.25),
    x = Math.floor(1.01 / 0.25) - g.sx,
    y = Math.floor(1.01 / 0.25) - g.sy;
  assert.equal(g.inner[y * g.W + x], 0);
  const q = B.measureFace(rings, { stepMm: 0.0625 });
  assert(q.areaMm2.lower <= 16 - 0.0004 && q.areaMm2.upper >= 16 - 0.0004);
});
test("Curve flattening, resource limits and uncertain warnings remain explicit without mutating geometry", () => {
  const ring = rect(5, 2),
    before = structuredClone(ring),
    a = B.measureFace([ring], { stepMm: 0.125, convexShortcut: false }),
    b = B.measureFace([ring], {
      stepMm: 0.125,
      flattenErrorMm: 0.01,
      convexShortcut: false,
    });
  assert(
    b.areaMm2.lower <= a.areaMm2.lower && b.areaMm2.upper >= a.areaMm2.upper,
  );
  assert.equal(
    B.measureFace([ring], { maxCells: 1, convexShortcut: false }).status,
    "unknown",
  );
  assert.deepEqual(ring, before);
  assert.equal(a.warning, false);
  assert.equal(a.uncertainWarning, false);
  assert.equal(
    B.measureFace([rect(5, 1)], { convexShortcut: false }).uncertainWarning,
    true,
  );
});
