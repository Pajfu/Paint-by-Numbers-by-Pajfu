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
test("Difficulty scales the scene budget; standard preserves the original limit", () => {
  const normal = budget(450, 650, 10, { sceneFaces: 2 });
  assert.equal(normal.limit, normal.baseLimit);
  assert.equal(normal.difficulty, 3);
  const limits = [];
  for (let difficulty = 1; difficulty <= 5; difficulty++) {
    const a = budget(450, 650, 10, { difficulty, sceneFaces: 2 }),
      b = budget(900, 1300, 20, { difficulty, sceneFaces: 2 });
    assert.equal(a.limit, b.limit);
    assert.equal(a.baseLimit, normal.limit);
    assert.equal(a.difficultyFactor, P.difficultyPreset(difficulty).factor);
    limits.push(a.limit);
  }
  assert(limits.every((v, i) => !i || v > limits[i - 1]));
  assert.equal(
    budget(450, 650, 10, { difficulty: 5 }).limit,
    Math.round((budget(450, 650, 10).limit * 1.5) / 50) * 50,
  );
  assert.throws(() => budget(50, 50, 10, { difficulty: 6 }));
  assert.throws(() => P.difficultyPreset(1.5));
  assert.throws(() => P.difficultyPreset("wrong"));
  assert.equal(P.difficultyPreset("3").label, "Standardowy");
});
test("Custom budget overrides difficulty and expert keeps a finite upper bound", () => {
  for (let difficulty = 1; difficulty <= 5; difficulty++)
    assert.equal(
      budget(100, 100, 10, {
        difficulty,
        fieldBudgetMode: "custom",
        fieldBudgetLimit: 1777,
      }).limit,
      1777,
    );
  assert.equal(budget(100, 100, 0.1, { difficulty: 5 }).limit, 9000);
});
test("Explicit standard difficulty preserves default core map, source and palette", () => {
  const W = 60,
    H = 60,
    data = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    const value = p % W < 30 ? 100 : 130;
    data.set([value, value + 5, value, 255], p * 4);
  }
  const opts = {
      px: 10,
      colors: 2,
      seed: 42,
      detail: 3,
      minFacetPixels: 16,
      fieldBudgetMode: "auto",
    },
    a = P.process(data, W, H, opts),
    b = P.process(data, W, H, { ...opts, difficulty: 3 });
  for (const key of ["cm", "originalCM", "sourceRGB", "pal"])
    assert.deepEqual(b[key], a[key]);
  assert.equal(b.fieldBudget.limit, a.fieldBudget.limit);
});
test("Difficulty affects actual Picarta segmentation, without changing quantization or colors", () => {
  const W = 200,
    H = 200,
    data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const value =
        x % 10 >= 3 && x % 10 < 7 && y % 10 >= 3 && y % 10 < 7 ? 110 : 100;
      data.set([value, value, value, 255], (y * W + x) * 4);
    }
  const run = (difficulty) =>
      P.process(data, W, H, {
        seed: 42,
        colors: 2,
        px: 10,
        detail: 3,
        minFacetPixels: 0,
        refineColors: false,
        microfieldCleanup: false,
        fieldBudgetMode: "auto",
        difficulty,
      }),
    a = run(1),
    b = run(3),
    c = run(5);
  assert(a.fieldBudget.actual < b.fieldBudget.actual);
  assert(b.fieldBudget.actual < c.fieldBudget.actual);
  for (const r of [a, b, c]) {
    assert(r.fieldBudget.actual <= r.fieldBudget.limit);
    assert.deepEqual(r.originalCM, b.originalCM);
    assert.deepEqual(r.pal, b.pal);
    assert(r.fieldBudget.reduced.sourceBudget.meanPositiveLoss <= 2.4);
    assert(r.fieldBudget.reduced.sourceBudget.semanticMeanPositiveLoss <= 1.2);
  }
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
test("Automatic count conflict promotes to expert without mutating the requested budget", () => {
  const requested = {
      mode: "auto",
      difficulty: 3,
      baseLimit: 2350,
      limit: 2350,
    },
    next = P.expertFieldBudget(requested, 3109);
  assert.equal(requested.limit, 2350);
  assert.equal(requested.difficulty, 3);
  assert.equal(next.difficulty, 5);
  assert.equal(next.limit, 3550);
  assert.equal(next.exceeded, false);
  assert.equal(next.adjustment.requestedDifficulty, 3);
  assert.equal(next.adjustment.requestedLimit, 2350);
  assert.equal(P.expertFieldBudget(next, 3109), null);
  assert.equal(
    P.expertFieldBudget({ mode: "custom", limit: 2000 }, 3109),
    null,
  );
  assert.equal(P.expertFieldBudget(requested, 2000), null);
});
test("Expert allowance is explicit and preserves the initial requested level", () => {
  const a = P.expertFieldBudget({ mode: "auto", limit: 2350 }, 4001);
  assert.equal(a.limit, 4050);
  assert.equal(a.adjustment.extraAllowance, true);
  assert.equal(a.adjustment.expertLimit, 3550);
  const b = P.expertFieldBudget(a, 4101);
  assert.equal(b.limit, 4150);
  assert.equal(b.adjustment.requestedDifficulty, 3);
  assert.equal(b.adjustment.requestedLimit, 2350);
  assert.throws(() =>
    P.expertFieldBudget({ mode: "auto", limit: 200 }, Infinity),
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
