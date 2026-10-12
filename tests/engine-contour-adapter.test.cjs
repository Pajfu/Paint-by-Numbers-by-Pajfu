const test = require("node:test"),
  assert = require("node:assert/strict");
const P = require("../src/engine/core.js"),
  A = require("../benchmark/lib/engine-contour-adapter.cjs"),
  G = require("../benchmark/lib/contour-graph.cjs");
function snapshot(px = 20) {
  const W = 40,
    H = 40,
    cm = Uint8Array.from({ length: W * H }, (_, p) => {
      const x = p % W,
        y = Math.floor(p / W);
      return x > 4 && x < 10 && y > 12 && y < 22 ? 2 : x < 20 ? 0 : 1;
    });
  return {
    px,
    geometry: P.geometry(P.facets(cm, W, H), W, H, 0.3),
    labels: [],
  };
}
test("Retry fitter lowers budgets for labels/collisions and never bypasses manual or structural failures", () => {
  const raw = Array.from({ length: 41 }, (_, i) => [i / 4, Math.sin(i / 20)]);
  const graph = { edges: [{ id: 1, from: 0, to: 1, raw }] };
  const retry = A.retryFactory(graph, { toleranceMm: 0.6 });
  for (const attempt of [1, 2]) {
    const c = retry({ id: 1 }, attempt, { reason: "labelOutside" });
    assert.equal(c.id, 1);
    assert.ok(
      c.segments.every(
        (s) => s.errorUpperMm <= 0.6 * (attempt === 1 ? 2 / 3 : 1 / 3),
      ),
    );
  }
  assert.equal(retry({ id: 1 }, 3, { reason: "labelOutside" }), null);
  assert.equal(retry({ id: 1 }, 1, { reason: "intersection" }), null);
  assert.equal(
    retry({ id: 1 }, 1, { reason: "intersectionOrUncertain" }).id,
    1,
  );
  assert.equal(retry({ id: 1 }, 1, { reason: "manual" }), null);
  assert.equal(retry({ id: 1 }, 1, { reason: "junction" }), null);
  graph.edges[0].manual = true;
  assert.equal(retry({ id: 1 }, 1, { reason: "labelOutside" }), null);
});
test("Engine paths reconstruct from shared-chain references, with holes and mm conversion", () => {
  const s = snapshot(),
    g = A.adapt(s),
    scale = 10 / s.px;
  assert.equal(G.validate(g).ok, true);
  assert.ok(g.faces.some((f) => f.rings.length > 1));
  for (const f of g.faces) {
    const got = G.rings(g, f, 0.002).map((r) => r.slice(0, -1));
    const expected = s.geometry.paths[f.id].map((r) =>
      r.map((p) => p.map((v) => v * scale)),
    );
    for (const ring of got)
      assert.ok(
        expected.some((r) => JSON.stringify(r) === JSON.stringify(ring)),
      );
  }
  const shared = s.geometry.chains.findIndex(
    (c) => c.left >= 0 && c.right >= 0,
  );
  const references = g.faces
    .flatMap((f) => f.rings.flat())
    .filter((r) => r.id === shared);
  assert.deepEqual(references.map((r) => r.reverse).sort(), [false, true]);
});
test("Adapter rotates measured width and height exactly once and retains physical margin/font", () => {
  const s = snapshot();
  s.labels = [
    {
      r: 0,
      text: "22",
      x: 10,
      y: 10,
      font: 4,
      angle: 90,
      metrics: { width: 3, height: 4 },
    },
  ];
  const l = A.adapt(s).faces[0].labels[0];
  const xs = l.polygon.map((p) => p[0]),
    ys = l.polygon.map((p) => p[1]);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 2.3) < 1e-12);
  assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - 1.8) < 1e-12);
  assert.equal(l.fontPt, (2 * 72) / 25.4);
  assert.equal(l.marginMm, 0.15);
  delete s.labels[0].metrics;
  assert.throws(() => A.adapt(s), /Real measured metrics/);
});
test("Locked engine fields freeze their existing contour snapshot, including shared neighbors", () => {
  const s = snapshot();
  s.lockedFields = [0];
  const g = A.adapt(s);
  g.edges.forEach((e, i) =>
    assert.equal(
      e.manual,
      s.geometry.chains[i].left === 0 || s.geometry.chains[i].right === 0,
    ),
  );
  assert.ok(A.fitCandidates(g).every((c) => !g.edges[c.id].manual));
});

test("Brush-core policy uses the actual padded label rectangle at physical scale and any angle", () => {
  for (const px of [10, 16, 20, 40]) {
    const metrics = (w, h) => ({ width: (w * px) / 10, height: (h * px) / 10 });
    const labels = [
      { r: 0, angle: 0, metrics: metrics(0.8, 1.6) },
      { r: 1, angle: 90, metrics: metrics(0.8, 1.6) },
      { r: 2, angle: 47, metrics: metrics(0.8, 1.6) },
      { r: 3, metrics: metrics(0.7, 1.6) }, // no flattening allowance
      { r: 4, unresolved: true, metrics: metrics(5, 5) },
      { r: 5, metrics: metrics(0.8, 0.65) },
      { r: 6, metrics: { width: Infinity, height: 10 } },
      { r: 7 },
      { r: 0, metrics: metrics(2, 2) },
    ];
    assert.deepEqual(A.brushCoreFields(labels, px, 1, 0.002), [0, 1, 2]);
    assert.deepEqual(A.brushCoreFields(labels, px, 3, 0.002), []);
  }
  for (const args of [
    [[], 0, 1, 0.002],
    [[], 20, NaN, 0.002],
    [[], 20, 1, 0],
  ])
    assert.throws(() => A.brushCoreFields(...args), /measurement/);
});

test("Unfit raw spans cannot overwrite the already accepted rounded engine baseline", () => {
  const input = snapshot(),
    before = structuredClone(input),
    graph = A.adapt(input);
  assert.equal(A.fitCandidates(graph, { toleranceMm: 0.0001 }).length, 0);
  assert.deepEqual(input, before);
  assert.deepEqual(A.adapt(input), graph);
});

test("Label-aware fitting chooses a safe alternative instead of retaining a whole stepped boundary", () => {
  const W = 100,
    H = 100,
    cm = Uint8Array.from({ length: W * H }, (_, i) =>
      i % W < 50 + 15 * Math.sin(Math.floor(i / W) / 22) ? 0 : 1,
    ),
    graph = A.adapt({
      px: 20,
      geometry: P.geometry(P.facets(cm, W, H), W, H, 0.4),
      labels: [],
    }),
    edge = graph.edges.find((e) => !e.outer && e.from !== e.to),
    x = 25 + 7.5 * Math.sin(30 / 22) - 0.7,
    y = 15;
  graph.faces[0].labels = [
    {
      polygon: [
        [-0.6, -0.95],
        [0.6, -0.95],
        [0.6, 0.95],
        [-0.6, 0.95],
      ].map((p) => [p[0] + x, p[1] + y]),
    },
  ];
  const before = structuredClone(graph),
    options = { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 };
  assert.equal(G.validate(graph).ok, true);
  const old = A.fitCandidates(
    { ...graph, edges: [edge] },
    { ...options, respectLabels: false, baselineFit: false },
  );
  assert.equal(
    G.applyCandidates(graph, old).decisions[0].reason,
    "labelOutside",
  );
  const candidate = A.fitCandidates({ ...graph, edges: [edge] }, options),
    out = G.applyCandidates(graph, candidate);
  assert.equal(out.decisions[0].ok, true);
  assert(candidate[0].segments.some((s) => s.type === "C"));
  assert(
    candidate[0].segments.every((s) => s.errorUpperMm <= 0.6 && !s.rawFallback),
  );
  assert.deepEqual(out.graph.faces, graph.faces);
  assert.deepEqual(graph, before);
  assert.equal(G.validate(out.graph, graph).ok, true);
  assert.deepEqual(
    A.fitCandidates({ ...graph, edges: [edge] }, options),
    candidate,
  );
});
