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
test("Retry fitter lowers budgets, respects manual locks and only retries label failures", () => {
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
