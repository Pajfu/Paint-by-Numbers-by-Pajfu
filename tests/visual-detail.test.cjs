const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");

function fixture(px = 20, tag = 0) {
  const W = 5 * px,
    H = W,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(cm.length).fill(tag),
    pal = [50, 50.5].map((v) => ({ l: [v, 0, 0] })),
    pixels = [];
  // A readable 5x5 mm tonal island, not a microfield or a label repair.
  for (let y = 2 * px; y < 2.5 * px; y++)
    for (let x = 2 * px; x < 2.5 * px; x++) {
      const p = y * W + x;
      cm[p] = 1;
      pixels.push(p);
    }
  const sourceLabs = new Float32Array(cm.length * 3);
  for (let p = 0; p < cm.length; p++) sourceLabs.set(pal[cm[p]].l, p * 3);
  return {
    W,
    H,
    cm,
    pri,
    pal,
    pixels,
    opts: {
      px,
      pri,
      sourceLabs,
      originalCM: cm.slice(),
      difficulty: 3,
      glyphFootprint: { width: Math.ceil(px / 5), height: Math.ceil(px / 5) },
    },
  };
}
const run = (f, opts = {}) =>
  P.simplifyVisualDetail(f.cm, f.W, f.H, f.pal, { ...f.opts, ...opts });

test("Standard simplifies a readable weak island, Expert retains it at the same palette and physical scales", () => {
  for (const px of [10, 16, 20, 40])
    for (const tag of [0, 2, 3]) {
      const standard = fixture(px, tag),
        expert = fixture(px, tag);
      const a = run(standard),
        b = run(expert, { difficulty: 5 });
      assert.equal(P.facets(standard.cm, standard.W, standard.H).n, 1);
      assert.equal(P.facets(expert.cm, expert.W, expert.H).n, 2);
      assert.deepEqual(expert.cm, expert.opts.originalCM);
      assert.equal(a.changedPixels, standard.pixels.length);
      assert.equal(b.changedPixels, 0);
      assert(a.sourceBudget.meanPositiveLoss <= a.sourceBudget.limits.meanLoss);
      assert(
        a.sourceBudget.semanticMeanPositiveLoss <=
          a.sourceBudget.limits.semanticMeanLoss,
      );
    }
});

test("Detail simplification respects manual fields on both sides, skin, anatomy and semantic boundaries", () => {
  for (const kind of [
    "manualSource",
    "manualTarget",
    "skin",
    "eye",
    "mixed",
    "distinct",
  ]) {
    const f = fixture(20, 3),
      protect = new Uint8Array(f.cm.length);
    if (kind === "manualSource") protect[f.pixels[0]] = 1;
    if (kind === "manualTarget") protect[0] = 1;
    if (kind === "skin") for (const p of f.pixels) f.pri[p] = 1;
    if (kind === "eye") for (const p of f.pixels) f.pri[p] = 12;
    if (kind === "mixed") f.pri[f.pixels[0]] = 0;
    if (kind === "distinct") for (const p of f.pixels) f.pri[p] = 2;
    run(f, { protect });
    assert.deepEqual(f.cm, f.opts.originalCM, kind);
  }
});

test("Source evidence, positive recipient glyph and physical area are mandatory, independent of field count", () => {
  for (const kind of ["edge", "loss", "area", "glyph", "source"]) {
    const f = fixture(),
      overrides = {};
    if (kind === "edge")
      for (const p of f.pixels) f.opts.sourceLabs.set([60, 0, 0], p * 3);
    if (kind === "loss") {
      f.pal[1].l[0] = 54;
      for (const p of f.pixels) f.opts.sourceLabs.set([54, 0, 0], p * 3);
    }
    if (kind === "area") overrides.px = 10; // 100mm² > Standard's 80mm²
    if (kind === "glyph")
      overrides.glyphFootprint = { width: 1024, height: 1024 };
    if (kind === "source") overrides.sourceLabs = null;
    run(f, overrides);
    assert.deepEqual(f.cm, f.opts.originalCM, kind);
  }
});

test("Difficulty changes visual eligibility without changing palette, brush or font", () => {
  const f = fixture();
  f.pal[1].l[0] = 51.5;
  for (const p of f.pixels) f.opts.sourceLabs.set([51.5, 0, 0], p * 3);
  run(f, { difficulty: 4 });
  assert.deepEqual(f.cm, f.opts.originalCM);
  const originalPal = structuredClone(f.pal);
  run(f, { difficulty: 3, brushMm: 1, minFontPt: 4.5 });
  assert.equal(P.facets(f.cm, f.W, f.H).n, 1);
  assert.deepEqual(f.pal, originalPal);
  assert.throws(() => P.difficultyDetailPolicy(6));
});

test("Optional detail cleanup cannot erase measured contrast or spend an already exceeded source account", () => {
  const f = fixture(20, 3);
  f.pal.push({ l: [46.2, 0, 0] });
  for (const p of [0, 1, 2, 3]) {
    f.cm[p] = 2;
    f.pri[p] = 6;
    f.opts.sourceLabs.set([46.2, 0, 0], p * 3);
  }
  f.opts.originalCM = f.cm.slice();
  run(f, {
    semanticEvidence: {
      features: [
        { foreground: f.pixels, background: [0, 1, 2, 3], sourceContrast: 4.3 },
      ],
    },
  });
  assert.deepEqual(f.cm, f.opts.originalCM);
  const spent = fixture();
  spent.pal.push({ l: [47.4, 0, 0] });
  for (let p = 0; p < spent.cm.length; p++)
    if (!spent.cm[p]) {
      spent.opts.originalCM[p] = 2;
      spent.opts.sourceLabs.set([47.4, 0, 0], p * 3);
    }
  const before = spent.cm.slice();
  run(spent);
  assert.deepEqual(spent.cm, before);
});

test("Legacy callers without an explicit difficulty and ablations preserve their map", () => {
  const f = fixture();
  assert.equal(run(f, { difficulty: undefined }), null);
  assert.equal(run(f, { difficultyCleanup: false }), null);
  assert.deepEqual(f.cm, f.opts.originalCM);
});

test("Expert's full core is identical to disabling optional detail simplification", () => {
  const W = 80,
    H = 80,
    data = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    const value = p % W < 35 ? 70 : p % W < 45 ? 75 : 180;
    data.set([value, value, value, 255], p * 4);
  }
  const opts = {
    px: 20,
    seed: 42,
    colors: 6,
    difficulty: 5,
    minFacetPixels: 16,
    glyphFootprint: { width: 4, height: 4 },
    fieldBudgetMode: "custom",
    fieldBudgetLimit: 10000,
  };
  const expert = P.process(data, W, H, opts),
    disabled = P.process(data, W, H, { ...opts, difficultyCleanup: false });
  assert.deepEqual(expert.cm, disabled.cm);
  assert.deepEqual(expert.pal, disabled.pal);
  assert.deepEqual(expert.originalCM, disabled.originalCM);
  assert.deepEqual(expert.stats.sourceBudget, disabled.stats.sourceBudget);
  assert.equal(expert.stats.visualDetail.changedPixels, 0);
});

test("A readable weak connector cannot join two previously separate recipients", () => {
  const f = fixture();
  f.cm.fill(1);
  f.pal.push({ l: [90, 0, 0] });
  // Separate same-paint lobes on either side of a small connector.
  for (let y = 0; y < f.H; y++)
    for (let x = 0; x < f.W; x++) f.cm[y * f.W + x] = x < 40 || x >= 50 ? 0 : 2;
  for (const p of f.pixels) f.cm[p] = 1;
  f.opts.originalCM = f.cm.slice();
  for (let p = 0; p < f.cm.length; p++)
    f.opts.sourceLabs.set(f.pal[f.cm[p]].l, p * 3);
  run(f);
  assert.deepEqual(f.cm, f.opts.originalCM);
});
