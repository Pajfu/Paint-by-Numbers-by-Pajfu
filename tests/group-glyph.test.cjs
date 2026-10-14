const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
function fixture(scale = 1, long = false) {
  const W = 100 * scale,
    H = W,
    cm = new Uint8Array(W * H).fill(2),
    pal = [50, 50.2, 51.2].map((v) => ({ l: [v, 0, 0] }));
  for (let y = (long ? 10 : 44) * scale; y < (long ? 80 : 48) * scale; y++)
    for (const [lo, hi] of [
      [47, 49],
      [50, 52],
    ])
      for (let x = lo * scale; x < hi * scale; x++) cm[y * W + x] = 0;
  for (let y = 44 * scale; y < 48 * scale; y++)
    for (let x = 49 * scale; x < 50 * scale; x++) cm[y * W + x] = 1;
  const sourceLabs = new Float32Array(cm.length * 3);
  for (let p = 0; p < cm.length; p++) sourceLabs.set(pal[cm[p]].l, p * 3);
  return {
    W,
    H,
    cm,
    pal,
    seed: 44 * scale * W + 49 * scale,
    options: {
      px: 20 * scale,
      minFacetPixels: 5 * scale * scale,
      maxFacets: 100000,
      sourceLabs,
      originalCM: cm.slice(),
      glyphFootprint: { width: 4 * scale, height: 4 * scale },
    },
  };
}
test("Three-field glyph proof evaluates the actual same-paint coalescence, not either insufficient pair", () => {
  for (const scale of [1, 2, 4]) {
    const a = fixture(scale),
      b = fixture(scale);
    P.reduce(a.cm, a.W, a.H, a.pal, {
      ...a.options,
      groupGlyphObjective: false,
    });
    const report = P.reduce(b.cm, b.W, b.H, b.pal, b.options);
    assert.equal(
      a.cm[a.seed],
      2,
      "Pair-only hint chooses the already numberable background",
    );
    assert.equal(
      b.cm[b.seed],
      0,
      "Actual union gains a complete number box inside the three regions",
    );
    assert(report.groupGlyphProofs > 0);
    assert.equal(P.facets(b.cm, b.W, b.H).n, 2);
    assert(
      report.sourceBudget.meanPositiveLoss <=
        report.sourceBudget.limits.meanLoss,
    );
  }
});
test("Group evidence cannot erase a protected source or bridge into a manually locked recipient", () => {
  for (const pixel of [44 * 100 + 49, 44 * 100 + 50]) {
    const f = fixture(),
      protect = new Uint8Array(f.cm.length);
    protect[pixel] = 1;
    P.reduce(f.cm, f.W, f.H, f.pal, { ...f.options, protect });
    if (pixel === f.seed) assert.deepEqual(f.cm, f.options.originalCM);
    else {
      assert.equal(f.cm[f.seed], 2);
      for (let p = 0; p < f.cm.length; p++)
        if (f.options.originalCM[p] === 0) assert.equal(f.cm[p], 0);
    }
  }
});
test("A number box in a bridge cannot reward a less compact union of long thin lobes", () => {
  const a = fixture(1, true),
    b = fixture(1, true);
  P.reduce(a.cm, a.W, a.H, a.pal, { ...a.options, groupGlyphObjective: false });
  const report = P.reduce(b.cm, b.W, b.H, b.pal, b.options);
  assert.deepEqual(b.cm, a.cm);
  assert.equal(report.groupGlyphProofs, 0);
});
test("A numberable group never overrides measured semantic contrast", () => {
  const f = fixture(),
    fg = [];
  f.pal[1].l[0] = 30;
  for (let p = 0; p < f.cm.length; p++)
    if (f.cm[p] === 1) {
      fg.push(p);
      f.options.sourceLabs.set([30, 0, 0], p * 3);
    }
  const semanticEvidence = {
    features: [
      { foreground: fg, background: [0, 1, 2, 3], sourceContrast: -21.2 },
    ],
  };
  P.reduce(f.cm, f.W, f.H, f.pal, { ...f.options, semanticEvidence });
  assert.equal(f.cm[f.seed], 1);
  assert.deepEqual(
    P.semanticContrastFailures(semanticEvidence, f.cm, f.pal),
    [],
  );
});
