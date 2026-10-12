const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const palette = [95, 100, 105].map((v) => ({
  c: [v, v, v],
  l: P.lab([v, v, v]),
}));
function fixture() {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    L = new Float32Array(W * H * 3);
  for (let p = 0; p < cm.length; p++) {
    const x = p % W,
      y = Math.floor(p / W);
    cm[p] = x < 50 ? 0 : 2;
    if (x === 50 && y > 20 && y < 75) cm[p] = 1;
    L.set(palette[cm[p]].l, p * 3);
  }
  return { W, H, cm, L };
}
test("Budget prefers an unnumberable long strip over a smaller compact field at equivalent physical scales", () => {
  for (const scale of [1, 2, 4]) {
    const W = 80 * scale,
      H = W,
      paints = [100, 101, 102].map((v) => ({
        c: [v, v, v],
        l: P.lab([v, v, v]),
      })),
      before = new Uint8Array(W * H),
      L = new Float32Array(W * H * 3);
    for (let y = 10 * scale; y < 16 * scale; y++)
      for (let x = 10 * scale; x < 16 * scale; x++) before[y * W + x] = 1;
    for (let y = 30 * scale; y < 70 * scale; y++)
      for (let x = 40 * scale; x < 41 * scale; x++) before[y * W + x] = 2;
    for (let p = 0; p < before.length; p++) L.set(paints[before[p]].l, p * 3);
    for (const glyphAware of [false, true]) {
      const cm = before.slice(),
        stats = P.reduce(cm, W, H, paints, {
          px: 20 * scale,
          minFacetPixels: 0,
          maxFacets: 2,
          budgetOnly: true,
          sourceLabs: L,
          originalCM: before,
          glyphFootprint: glyphAware
            ? { width: 4 * scale, height: 4 * scale }
            : undefined,
        });
      assert.equal(P.facets(cm, W, H).n, 2);
      assert.equal(cm[12 * scale * W + 12 * scale], glyphAware ? 1 : 0);
      assert.equal(cm[50 * scale * W + 40 * scale], glyphAware ? 0 : 2);
      assert(stats.budgetPixels <= cm.length * 0.2);
      assert(stats.budgetLoss <= cm.length * 0.8);
    }
  }
});
test("Glyph-aware budget uses bounded positive boxes and keeps manual components unchanged", () => {
  const r = fixture(),
    protect = new Uint8Array(r.cm.length);
  protect[0] = 1;
  const before = r.cm.slice();
  const result = P.reduce(r.cm, r.W, r.H, palette, {
    px: 20,
    minFacetPixels: 0,
    maxFacets: 2,
    budgetOnly: true,
    sourceLabs: r.L,
    originalCM: before,
    protect,
    glyphFootprint: { width: 4, height: 4 },
  });
  assert(result.glyphChecks > 0);
  for (let y = 0; y < r.H; y++)
    for (let x = 0; x < 50; x++)
      assert.equal(r.cm[y * r.W + x], before[y * r.W + x]);
  const actual = P.facets(r.cm, r.W, r.H);
  assert(actual.n <= 3); // a lock can legitimately prevent a requested cap
});
test("Impossible glyph footprint does not become a new hard blocker or change font/brush", () => {
  const a = fixture(),
    b = fixture(),
    options = {
      px: 20,
      minFacetPixels: 0,
      maxFacets: 2,
      budgetOnly: true,
      sourceLabs: a.L,
      originalCM: a.cm.slice(),
    };
  P.reduce(a.cm, a.W, a.H, palette, options);
  const r = P.reduce(b.cm, b.W, b.H, palette, {
    ...options,
    glyphFootprint: { width: 1024, height: 1024 },
  });
  assert.deepEqual(a.cm, b.cm);
  assert(r.glyphChecks > 0);
  assert.throws(
    () =>
      P.reduce(b.cm, b.W, b.H, palette, {
        ...options,
        glyphFootprint: { width: 0.5, height: 4 },
      }),
    /glyph/,
  );
});
