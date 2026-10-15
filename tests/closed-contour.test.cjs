const test = require("node:test"),
  assert = require("node:assert/strict");
const { fitClosed } = require("../benchmark/lib/closed-contour.cjs"),
  F = require("../benchmark/lib/adaptive-contour.cjs"),
  G = require("../benchmark/lib/contour-graph.cjs"),
  C = require("./fixtures/contour-contract.cjs");
function circle() {
  const ps = Array.from({ length: 64 }, (_, i) => [
    8 * Math.cos((i * Math.PI) / 32),
    8 * Math.sin((i * Math.PI) / 32),
  ]);
  return [...ps, ps[0]];
}
function graph(raw) {
  return {
    nodes: [{ id: 0, point: raw[0] }],
    edges: [
      {
        id: 0,
        from: 0,
        to: 0,
        seamMovable: true,
        segments: raw
          .slice(1)
          .map((p, i) => ({ type: "L", points: [raw[i], p] })),
      },
    ],
    faces: [
      {
        id: 0,
        rings: [[{ id: 0 }]],
        labels: [
          {
            polygon: [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ],
          },
        ],
      },
    ],
  };
}
function mixedLoop() {
  const arc = Array.from({ length: 65 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 64;
    return [8 * Math.cos(angle), 8 * Math.sin(angle)];
  });
  arc[0] = [0, -8];
  arc[64] = [0, 8];
  return [...arc, arc[0]];
}
test("Closed corner spans smooth the arc and retain both intentional corners", () => {
  const raw = mixedLoop(),
    fit = fitClosed(raw, { toleranceMm: 0.4 });
  assert.equal(fit.reason, "cornerSpansCandidateOnly");
  const A = require("../benchmark/lib/engine-contour-adapter.cjs");
  const candidates = A.fitCandidates(
    { edges: [{ id: 7, from: 0, to: 0, seamMovable: true, raw }] },
    { toleranceMm: 0.4 },
  );
  assert.equal(candidates.length, 1);
  assert.deepEqual(candidates[0].segments, fit.segments);
  assert.deepEqual(candidates[0].seamPoint, fit.segments[0].points[0]);
  assert.ok(fit.segments.some((s) => s.type === "C"));
  const flat = F.flattenChain(fit);
  for (const corner of [raw[0], raw[64]])
    assert.ok(
      fit.segments.some(
        (s) => s.points[0][0] === corner[0] && s.points[0][1] === corner[1],
      ),
    );
  assert.deepEqual(flat[0], flat.at(-1));
  assert.ok(C.boundaryDistance(raw, flat, 0.02).upperBoundMm + 0.005 <= 0.4);
  const ring = raw.slice(0, -1);
  for (const shift of [1, 19, 64]) {
    const rotated = [...ring.slice(shift), ...ring.slice(0, shift)];
    assert.deepEqual(
      fitClosed([...rotated, rotated[0]], { toleranceMm: 0.4 }),
      fit,
    );
  }
  assert.deepEqual(F.flattenChain(fitClosed(raw, { manual: true })), raw);
  assert.deepEqual(
    F.flattenChain(fitClosed(raw, { anchorIndices: [12] })),
    raw,
  );
});
test("Corner-span graph acceptance and rollback use the full shared-boundary safeguards", () => {
  const raw = mixedLoop(),
    base = graph(raw);
  base.faces[0].labels[0].polygon = [
    [2, -1],
    [4, -1],
    [4, 1],
    [2, 1],
  ];
  const fit = fitClosed(raw),
    candidate = { id: 0, ...fit, seamPoint: fit.segments[0].points[0] };
  const result = G.applyCandidates(base, [candidate]);
  assert.equal(result.decisions[0].ok, true);
  assert.deepEqual(
    result,
    G.applyCandidates(base, [candidate], {
      incremental: false,
      pairSearch: "all",
      candidateCopy: "full",
    }),
  );
  const bad = {
    ...candidate,
    segments: candidate.segments.map((s) => ({
      ...s,
      points: s.points.map((p) => [p[0] + 20, p[1]]),
    })),
  };
  bad.seamPoint = bad.segments[0].points[0];
  const rejected = G.applyCandidates(base, [bad]);
  assert.equal(rejected.decisions[0].ok, false);
  assert.deepEqual(rejected.graph, base);
  const retry = G.applyCandidates(base, [bad], {
    retryCandidate: () => candidate,
  });
  assert.equal(retry.decisions[0].acceptedAttempt, 1);
  assert.deepEqual(retry.graph, result.graph);
  assert.deepEqual(
    retry,
    G.applyCandidates(base, [bad], {
      retryCandidate: () => candidate,
      incremental: false,
      pairSearch: "all",
      candidateCopy: "full",
    }),
  );
});
test("Small smooth loops are not classified as corners merely by accumulated turning", () => {
  for (const radius of [1, 1.5, 2, 3]) {
    const raw = Array.from({ length: 241 }, (_, i) => {
      const angle = (2 * Math.PI * (i % 240)) / 240;
      return [radius * Math.cos(angle), radius * Math.sin(angle)];
    });
    const fit = fitClosed(raw, { toleranceMm: 0.4 });
    assert.equal(fit.reason, "periodicCandidateOnly", `radius ${radius}`);
    assert.ok(
      C.boundaryDistance(raw, F.flattenChain(fit), 0.02).upperBoundMm + 0.005 <=
        0.4,
    );
  }
});
test("Corner classification protects small and rotated square islands", () => {
  for (const side of [1, 2, 4, 10])
    for (const angle of [0, 0.37, 0.85]) {
      const raw = [
        [0, 0],
        [side, 0],
        [side, side],
        [0, side],
        [0, 0],
      ].map(([x, y]) => [
        x * Math.cos(angle) - y * Math.sin(angle),
        x * Math.sin(angle) + y * Math.cos(angle),
      ]);
      const fit = fitClosed(raw);
      assert.equal(fit.reason, "cornerLoop");
      assert.deepEqual(F.flattenChain(fit), raw);
    }
});
test("Rasterized round islands retain bounded fits across physical resolutions", () => {
  const P = require("../src/engine/core.js");
  for (const px of [10, 16, 20, 40])
    for (const radius of [1, 2, 3]) {
      const mm = 10 / px,
        W = Math.ceil((2 * radius + 8) / mm);
      const cm = new Uint8Array(W * W);
      for (let y = 0; y < W; y++)
        for (let x = 0; x < W; x++)
          if (
            Math.hypot((x + 0.5 - W / 2) * mm, (y + 0.5 - W / 2) * mm) < radius
          )
            cm[y * W + x] = 1;
      const raw = P.geometry(P.facets(cm, W, W), W, W, 0)
        .chains.find((c) => c.left >= 0 && c.right >= 0)
        .raw.map((p) => p.map((v) => v * mm));
      const fit = fitClosed(raw, { toleranceMm: 0.4 });
      if (px === 10 && radius === 1) {
        // Only a 2x2 pixel square remains in this accepted raster. Do not
        // invent an unobserved round shape by discarding its real corners.
        assert.equal(fit.reason, "cornerLoop");
        assert.deepEqual(F.flattenChain(fit), raw);
      } else {
        assert.equal(fit.reason, "periodicCandidateOnly", `${px}/${radius}`);
        assert.ok(
          C.boundaryDistance(raw, F.flattenChain(fit), 0.02).upperBoundMm +
            0.005 <=
            0.4,
        );
      }
    }
});
test("Periodic curve has identical seam derivatives and certified physical error", () => {
  const raw = circle(),
    copy = structuredClone(raw),
    fit = fitClosed(raw);
  assert.equal(fit.reason, "periodicCandidateOnly");
  assert.ok(fit.segments.length < 64);
  const a = fit.segments.at(-1).points,
    b = fit.segments[0].points;
  assert.deepEqual(a[3], b[0]);
  for (let k = 0; k < 2; k++)
    assert.ok(Math.abs(a[3][k] - a[2][k] - (b[1][k] - b[0][k])) < 1e-12);
  assert.ok(
    C.boundaryDistance(raw, F.flattenChain(fit), 0.02).upperBoundMm + 0.005 <=
      0.6,
  );
  assert.deepEqual(raw, copy);
});
test("Cyclic shifts give exactly the same fitted geometry", () => {
  const raw = circle(),
    ring = raw.slice(0, -1),
    expected = fitClosed(raw);
  for (const shift of [1, 17, 31]) {
    const rotated = [...ring.slice(shift), ...ring.slice(0, shift)];
    rotated.push(rotated[0]);
    assert.deepEqual(fitClosed(rotated), expected);
  }
});
test("Manual, explicit anchors, sharp corners and tight budgets preserve the original loop", () => {
  const raw = circle();
  for (const options of [
    { manual: true },
    { anchorIndices: [5] },
    { toleranceMm: 0.0001 },
  ])
    assert.deepEqual(F.flattenChain(fitClosed(raw, options)), raw);
  const box = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
    [0, 0],
  ];
  assert.equal(fitClosed(box).reason, "cornerLoop");
  assert.deepEqual(F.flattenChain(fitClosed(box)), box);
});
test("Only an isolated virtual seam may move, never a true junction or manual boundary", () => {
  const raw = circle(),
    base = graph(raw),
    fit = fitClosed(raw),
    candidate = { id: 0, ...fit, seamPoint: fit.segments[0].points[0] };
  const result = G.applyCandidates(base, [candidate]);
  assert.equal(result.decisions[0].ok, true);
  assert.deepEqual(
    result,
    G.applyCandidates(base, [candidate], {
      pairSearch: "all",
      incremental: false,
      candidateCopy: "full",
    }),
  );
  const fixed = graph(raw);
  fixed.edges[0].manual = true;
  assert.equal(G.applyCandidates(fixed, [candidate]).decisions[0].ok, false);
  const joined = graph(raw);
  joined.nodes.push({ id: 1, point: [15, 0] });
  joined.edges.push({
    id: 1,
    from: 0,
    to: 1,
    segments: [{ type: "L", points: [raw[0], [15, 0]] }],
  });
  assert.equal(G.applyCandidates(joined, [candidate]).decisions[0].ok, false);
});
test("Unsafe closed-loop change rolls back its seam together with the curve", () => {
  const base = graph(circle()),
    fit = fitClosed(circle());
  const segments = fit.segments.map((s) => ({
    ...s,
    points: s.points.map((p) => [p[0] + 20, p[1]]),
  }));
  const result = G.applyCandidates(base, [
    { id: 0, segments, seamPoint: segments[0].points[0] },
  ]);
  assert.equal(result.decisions[0].ok, false);
  assert.deepEqual(result.graph, base);
});

test("A loop attached to another contour is smoothed with its actual junction fixed", () => {
  const raw = circle(),
    base = graph(raw);
  base.edges[0].seamMovable = false;
  base.edges[0].raw = raw;
  base.nodes.push({ id: 1, point: [15, 0] });
  base.edges.push({
    id: 1,
    from: 0,
    to: 1,
    raw: [raw[0], [15, 0]],
    outer: true,
    segments: [{ type: "L", points: [raw[0], [15, 0]] }],
  });
  const A = require("../benchmark/lib/engine-contour-adapter.cjs"),
    candidates = A.fitCandidates(base, { toleranceMm: 0.6 }),
    out = G.applyCandidates(base, candidates);
  assert.equal(candidates.length, 1);
  assert.deepEqual(candidates[0].segments[0].points[0], raw[0]);
  assert.deepEqual(candidates[0].segments.at(-1).points.at(-1), raw[0]);
  assert(candidates[0].segments.some((s) => s.type === "C"));
  assert.equal(out.decisions[0].ok, true);
  assert.deepEqual(out.graph.nodes, base.nodes);
  assert.deepEqual(out.graph.edges[1], base.edges[1]);
  base.edges[0].manual = true;
  assert.equal(A.fitCandidates(base, { toleranceMm: 0.6 }).length, 0);
});
