const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../src/engine/core.js");
const palette = [
  [220, 210, 200],
  [200, 190, 180],
].map((c) => ({ c, l: P.lab(c) }));

test("Physical area and automatic field budget are independent of raster resolution", () => {
  const minAreaMm2 = 16 * (650 / 1024) ** 2;
  const a = P.physicalBudget(709, 1024, {
    px: 1024 / 65,
    minAreaMm2,
    fieldsPerDm2: 41,
  });
  const b = P.physicalBudget(1385, 2000, {
    px: 2000 / 65,
    minAreaMm2,
    fieldsPerDm2: 41,
  });
  assert.ok(Math.abs(a.minAreaPixels - 16) < 1e-10);
  assert.ok(Math.abs(b.minAreaPixels - 61.03515625) < 1e-10);
  assert.ok(Math.abs(a.targetFacets - b.targetFacets) <= 1); // raster rounding
  assert.equal(
    P.physicalBudget(1385, 2000, { px: 2000 / 65, minAreaMm2, maxFacets: 800 })
      .targetFacets,
    800,
  );
  assert.throws(() => P.physicalBudget(10, 10, { px: 0, minAreaMm2: 6 }));
  assert.throws(() => P.physicalBudget(10, 10, { px: 10, minAreaMm2: -6 }));
});

test("Scaled micro-islands are removed consistently instead of surviving at higher resolution", () => {
  for (const scale of [1, 2]) {
    const W = 40 * scale,
      H = 40 * scale,
      cm = new Uint8Array(W * H);
    for (let y = 10 * scale; y < 12 * scale; y++)
      for (let x = 10 * scale; x < 12 * scale; x++) cm[y * W + x] = 1;
    P.reduce(cm, W, H, palette, {
      px: 10 * scale,
      minAreaMm2: 5,
      maxFacets: 100000,
    });
    assert.equal(P.facets(cm, W, H).n, 1);
  }
});

test("A real budget reduces unprotected islands and preserves manual and semantic detail", () => {
  const W = 40,
    H = 40,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H),
    protect = new Uint8Array(W * H);
  for (let y = 3; y < 38; y += 4)
    for (let x = 3; x < 38; x += 4) cm[y * W + x] = 1;
  const original = cm.slice();
  P.reduce(cm, W, H, palette, { px: 10, minAreaMm2: 0.1, maxFacets: 8 });
  assert.ok(P.facets(cm, W, H).n <= 8);
  cm.set(original);
  pri[3 * W + 3] = 15;
  protect[7 * W + 7] = 1;
  P.reduce(cm, W, H, palette, {
    px: 10,
    minAreaMm2: 5,
    maxFacets: 1,
    pri,
    protect,
  });
  assert.equal(cm[3 * W + 3], 1);
  assert.equal(cm[7 * W + 7], 1);
  assert.ok(P.facets(cm, W, H).n > 1);
});
