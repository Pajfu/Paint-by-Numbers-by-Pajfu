const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
function fixture(extra = {}) {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    pal = [{ l: [50, 0, 0] }, { l: [51, 0, 0] }],
    L = new Float32Array(W * H * 3);
  for (let p = 0; p < cm.length; p++) L[p * 3] = 50;
  for (let y = 30; y < 50; y++) cm[y * W + 50] = 1;
  return {
    cm,
    W,
    H,
    pal,
    opts: {
      regionAwareReduction: true,
      px: 20,
      minFacetPixels: 16,
      maxFacets: 100000,
      minFontPt: 4.5,
      sourceLabs: L,
      originalCM: cm.slice(),
      ...extra,
    },
  };
}
function run(f) {
  return P.reduce(f.cm, f.W, f.H, f.pal, f.opts);
}
test("Early reducer merges a low-value 1x20 strand above the pixel area threshold", () => {
  const f = fixture();
  const s = run(f);
  assert.equal(s.earlyThinMerges, 1);
  assert.equal(s.earlyThinPixels, 20);
  assert.equal(P.facets(f.cm, f.W, f.H).n, 1);
});
test("Legacy comparison keeps the same strand", () => {
  const f = fixture({ regionAwareReduction: false });
  run(f);
  assert.equal(P.facets(f.cm, f.W, f.H).n, 2);
});
test("Early merge never crosses manual, semantic or strong source boundaries", () => {
  for (const kind of ["manual", "semantic", "contrast", "loss", "noSource"]) {
    const f = fixture();
    if (kind === "manual") {
      f.opts.protect = new Uint8Array(f.cm.length);
      f.opts.protect[3050] = 1;
    }
    if (kind === "semantic") {
      f.opts.pri = new Uint8Array(f.cm.length);
      f.opts.pri[3050] = 15;
    }
    if (kind === "contrast") {
      for (let p = 0; p < f.cm.length; p++)
        if (f.cm[p]) f.opts.sourceLabs[p * 3] = 65;
    }
    if (kind === "loss") {
      f.pal[1].l = [55, 0, 0];
      for (let p = 0; p < f.cm.length; p++)
        if (f.cm[p]) f.opts.sourceLabs[p * 3] = 55;
    }
    if (kind === "noSource") delete f.opts.sourceLabs;
    const before = f.cm.slice();
    assert.equal(run(f).earlyThinMerges, 0, kind);
    assert.deepEqual(f.cm, before, kind);
  }
});
test("Compact small details survive the early width hint", () => {
  const f = fixture();
  f.cm.fill(0);
  for (let y = 30; y < 35; y++)
    for (let x = 30; x < 35; x++) f.cm[y * 100 + x] = 1;
  f.opts.originalCM = f.cm.slice();
  assert.equal(run(f).earlyThinMerges, 0);
});

test("Early merges respect the cumulative changed-pixel budget", () => {
  const f = fixture();
  f.cm.fill(0);
  for (let x = 10; x <= 70; x += 10)
    for (let y = 30; y < 50; y++) f.cm[y * 100 + x] = 1;
  f.opts.originalCM = f.cm.slice();
  const stats = run(f);
  assert.ok(stats.earlyThinMerges > 0);
  assert.ok(stats.earlyThinPixels <= f.cm.length * 0.005);
});
test("Unmarked same-paint bridge cannot absorb a manual component", () => {
  const f = fixture();
  f.cm.fill(1);
  for (let y = 30; y < 50; y++) f.cm[y * 100 + 50] = 0;
  f.opts.protect = new Uint8Array(f.cm.length);
  f.opts.protect[0] = 1;
  f.opts.originalCM = f.cm.slice();
  const before = f.cm.slice();
  run(f);
  assert.deepEqual(f.cm, before);
});
