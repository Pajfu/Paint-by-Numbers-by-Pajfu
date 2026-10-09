const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const budget = (W, H, px, extra = {}) =>
  P.sceneFieldBudget(
    W,
    H,
    { px, fieldBudgetMode: "auto", ...extra },
    new Float32Array(W * H * 3),
  );
test("Automatic budget grows with canvas and subjects, not output pixel density", () => {
  assert.ok(budget(450, 650, 10).limit > budget(450, 550, 10).limit);
  assert.equal(budget(900, 1100, 20).limit, budget(450, 550, 10).limit);
  assert.ok(
    budget(450, 550, 10, { sceneFaces: 4 }).limit >
      budget(450, 550, 10, { sceneFaces: 1 }).limit,
  );
});
test("Pixel noise averages away and custom limits are validated", () => {
  const W = 100,
    H = 100,
    L = new Float32Array(W * H * 3);
  for (let p = 0; p < W * H; p++)
    L[p * 3] = (((p % W) + Math.floor(p / W)) % 2) * 100;
  const b = P.sceneFieldBudget(W, H, { px: 20, fieldBudgetMode: "auto" }, L);
  assert.equal(b.structure, 0);
  assert.equal(
    P.sceneFieldBudget(
      W,
      H,
      { px: 20, fieldBudgetMode: "custom", fieldBudgetLimit: 1400 },
      L,
    ).limit,
    1400,
  );
  assert.throws(() =>
    P.sceneFieldBudget(
      W,
      H,
      { px: 20, fieldBudgetMode: "custom", fieldBudgetLimit: 0 },
      L,
    ),
  );
});
function fixture() {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    L = new Float32Array(W * H * 3);
  for (let p = 0; p < W * H; p++) L[p * 3] = 50;
  for (let y = 10; y < 90; y += 20)
    for (let x = 10; x < 90; x += 20)
      for (let dy = 0; dy < 4; dy++)
        for (let dx = 0; dx < 4; dx++) cm[(y + dy) * W + x + dx] = 1;
  const pal = [{ l: [50, 0, 0] }, { l: [51, 0, 0] }];
  return { W, H, cm, L, pal };
}
test("Budget reduction reaches target without changing manual components", () => {
  const { W, H, cm, L, pal } = fixture(),
    protect = new Uint8Array(cm.length);
  protect[1010] = 1;
  const opts = {
    px: 20,
    minFacetPixels: 0,
    maxFacets: 3,
    budgetOnly: true,
    sourceLabs: L,
    originalCM: cm.slice(),
    protect,
  };
  const r = P.reduce(cm, W, H, pal, opts);
  assert.equal(P.facets(cm, W, H).n, 3);
  assert.equal(cm[1010], 1);
  assert.ok(r.budgetPixels <= cm.length * 0.2);
});
test("Impossible protected budget leaves map intact for explicit conflict", () => {
  const { W, H, cm, L, pal } = fixture(),
    before = cm.slice();
  P.reduce(cm, W, H, pal, {
    px: 20,
    minFacetPixels: 0,
    maxFacets: 1,
    budgetOnly: true,
    sourceLabs: L,
    protect: new Uint8Array(cm.length).fill(1),
  });
  assert.deepEqual(cm, before);
  assert.ok(P.facets(cm, W, H).n > 1);
});

test("Budget cannot erase a source-matching contrasting detail to meet the count", () => {
  const { W, H, cm, L, pal } = fixture();
  pal[1].l = [70, 0, 0];
  for (let p = 0; p < cm.length; p++) L[p * 3] = pal[cm[p]].l[0];
  const before = cm.slice();
  P.reduce(cm, W, H, pal, {
    px: 20,
    minFacetPixels: 0,
    maxFacets: 1,
    budgetOnly: true,
    sourceLabs: L,
    originalCM: before,
  });
  assert.deepEqual(cm, before);
});
