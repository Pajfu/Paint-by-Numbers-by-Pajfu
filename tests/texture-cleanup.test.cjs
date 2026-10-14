const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");

function fixture(px = 20) {
  const W = (50 * px) / 10,
    H = W,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(cm.length).fill(3),
    pal = [50, 50.5].map((v) => ({ l: [v, 0, 0] })),
    pixels = [];
  for (let y = Math.round((20 * px) / 10); y < Math.round((24 * px) / 10); y++)
    for (
      let x = Math.round((20 * px) / 10);
      x < Math.round((21 * px) / 10);
      x++
    ) {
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
    options: {
      px,
      pri,
      sourceLabs,
      originalCM: cm.slice(),
      textureMode: true,
      regionAwareReduction: true,
      minFacetPixels: 0,
      maxFacets: cm.length + 1,
      glyphFootprint: {
        width: Math.ceil((2 * px) / 10),
        height: Math.ceil((2 * px) / 10),
      },
    },
  };
}
function run(f, options = {}) {
  return P.reduce(f.cm, f.W, f.H, f.pal, { ...f.options, ...options });
}

test("Weak texture islands join the same supported structure with a proven number box at physical scales", () => {
  for (const px of [10, 16, 20, 40]) {
    const f = fixture(px),
      result = run(f);
    assert.equal(P.facets(f.cm, f.W, f.H).n, 1);
    assert.equal(result.earlyThinMerges, 1);
    assert.equal(result.earlyThinPixels, f.pixels.length);
    assert(
      result.sourceBudget.meanPositiveLoss <=
        result.sourceBudget.limits.meanLoss,
    );
  }
});

test("Texture cleanup retains anatomy, mixed-mask components and distinct structures", () => {
  for (const kind of ["anatomy", "mixed", "distinct"]) {
    const f = fixture();
    if (kind === "anatomy") for (const p of f.pixels) f.pri[p] = 12;
    if (kind === "mixed") f.pri[f.pixels[0]] = 2;
    if (kind === "distinct")
      for (const p of f.pixels) {
        for (const q of [p - 1, p + 1, p - f.W, p + f.W])
          if (f.cm[q] === 0) f.pri[q] = 0;
      }
    run(f);
    assert.deepEqual(f.cm, f.options.originalCM, kind);
  }
});

test("Manual hard locks protect both the texture source and its whole recipient", () => {
  for (const source of [false, true]) {
    const f = fixture(),
      protect = new Uint8Array(f.cm.length);
    protect[source ? f.pixels[0] : 0] = 1;
    run(f, { protect });
    assert.deepEqual(f.cm, f.options.originalCM);
  }
});

test("A weak palette does not hide a strong boundary in the original photo", () => {
  const f = fixture();
  for (const p of f.pixels) f.options.sourceLabs.set([60, 0, 0], p * 3);
  run(f);
  assert.deepEqual(f.cm, f.options.originalCM);
});

test("Even an allowed edge contrast cannot spend more than the local source-loss cap", () => {
  const f = fixture();
  f.pal[1].l[0] = 55;
  for (const p of f.pixels) f.options.sourceLabs.set([55, 0, 0], p * 3);
  const result = run(f);
  assert.deepEqual(f.cm, f.options.originalCM);
  assert(result.textureChecks.sourceRejected > 0);
});

test("Palette centroids alone do not veto a weak source transition near an assignment tie", () => {
  const f = fixture();
  f.pal[1].l[0] = 65;
  for (let p = 0; p < f.cm.length; p++)
    f.options.sourceLabs.set([57.5, 0, 0], p * 3);
  const result = run(f);
  assert.equal(result.earlyThinMerges, 1);
  assert.equal(result.sourceBudget.meanPositiveLoss, 0);
});

test("Already certified texture numbers are not removed and a less compact thin bridge is rejected", () => {
  const readable = fixture();
  run(readable, { glyphFootprint: { width: 2, height: 2 } });
  assert.deepEqual(readable.cm, readable.options.originalCM);
  const W = 100,
    H = W,
    cm = new Uint8Array(W * H).fill(2),
    pri = new Uint8Array(cm.length).fill(3),
    pal = [50, 50.5, 80].map((v) => ({ l: [v, 0, 0] }));
  for (let y = 10; y < 80; y++)
    for (const x of [47, 48, 50, 51]) cm[y * W + x] = 0;
  for (let y = 44; y < 48; y++) cm[y * W + 49] = 1;
  const sourceLabs = new Float32Array(cm.length * 3),
    originalCM = cm.slice();
  for (let p = 0; p < cm.length; p++) sourceLabs.set(pal[cm[p]].l, p * 3);
  const r = P.reduce(cm, W, H, pal, {
    textureMode: true,
    pri,
    px: 20,
    minFacetPixels: 0,
    maxFacets: cm.length + 1,
    regionAwareReduction: true,
    sourceLabs,
    originalCM,
    glyphFootprint: { width: 4, height: 4 },
  });
  assert.deepEqual(cm, originalCM);
  assert(r.textureChecks.shapeRejected > 0);
});

test("Texture cleanup cannot erase measured contrast or operate without positive glyph evidence", () => {
  const measured = fixture();
  measured.pal.push({ l: [46.2, 0, 0] });
  for (const p of [0, 1, 2, 3]) {
    measured.cm[p] = 2;
    measured.pri[p] = 6;
    measured.options.sourceLabs.set([46.2, 0, 0], p * 3);
  }
  measured.options.originalCM = measured.cm.slice();
  const semanticEvidence = {
    features: [
      {
        foreground: measured.pixels,
        background: [0, 1, 2, 3],
        sourceContrast: 4.3,
      },
    ],
  };
  assert.deepEqual(
    P.semanticContrastFailures(semanticEvidence, measured.cm, measured.pal),
    [],
  );
  run(measured, { semanticEvidence });
  assert.deepEqual(measured.cm, measured.options.originalCM);
  const unknown = fixture();
  run(unknown, { glyphFootprint: { width: 1024, height: 1024 } });
  assert.deepEqual(unknown.cm, unknown.options.originalCM);
});
