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
test("Early area and budget reducers retain a detected bright pupil island", () => {
  for (const budgetOnly of [false, true]) {
    const f = fixture({ minFacetPixels: 20, budgetOnly, maxFacets: 1 });
    f.cm.fill(0);
    f.pal[0].l = [30, 0, 0];
    f.pal[1].l = [80, 0, 0];
    f.opts.pri = new Uint8Array(f.cm.length);
    for (let y = 25; y < 65; y++)
      for (let x = 25; x < 65; x++) f.opts.pri[y * 100 + x] = 15;
    for (let y = 44; y < 48; y++)
      for (let x = 44; x < 48; x++) f.cm[y * 100 + x] = 1;
    f.opts.originalCM = f.cm.slice();
    const before = f.cm.slice();
    run(f);
    assert.deepEqual(f.cm, before, String(budgetOnly));
  }
});
test("Early catchlight evidence requires a pupil, not just a bright iris shade", () => {
  const f = fixture({ minFacetPixels: 20 });
  f.cm.fill(0);
  f.pal[0].l = [30, 0, 0];
  f.pal[1].l = [80, 0, 0];
  f.opts.pri = new Uint8Array(f.cm.length).fill(12);
  for (let y = 44; y < 48; y++)
    for (let x = 44; x < 48; x++) f.cm[y * 100 + x] = 1;
  const r = {
    a: P.facets(f.cm, 100, 100, f.opts.pri),
    cm: f.cm,
    pri: f.opts.pri,
    px: 20,
    pal: f.pal,
  };
  const id = r.a.id[4444];
  assert.equal(P.isEyeHighlight(r, id), true);
  assert.equal(
    P.isEyeHighlight(r, id, undefined, { requirePupil: true }),
    false,
  );
  f.opts.pri.fill(15);
  assert.equal(
    P.isEyeHighlight(r, id, undefined, { requirePupil: true }),
    true,
  );
});
test("Strip preprocessing respects whole manual components and cannot join a manual recipient", () => {
  for (const protectTarget of [false, true]) {
    const W = 9,
      H = 9,
      cm = new Uint8Array(W * H),
      protect = new Uint8Array(W * H);
    for (let y = 1; y < 8; y++) cm[y * W + 4] = 1;
    protect[protectTarget ? 0 : W + 4] = 1;
    const before = cm.slice();
    P.cleanStrips(cm, W, H, null, protect);
    assert.deepEqual(cm, before);
  }
});
test("Semantic scan pruning keeps complete core maps and original fidelity budgets identical", () => {
  const W = 60,
    H = 60,
    data = new Uint8Array(W * H * 4),
    pri = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const x = p % W,
      y = Math.floor(p / W),
      value = (x + y) % 11 === 0 ? 110 : x < 30 ? 95 : 100;
    data.set([value, value, value, 255], p * 4);
    if (x > 20 && x < 35 && y > 20 && y < 35) pri[p] = x < 28 ? 7 : 15;
  }
  const opts = {
    px: 20,
    colors: 4,
    minFacetPixels: 16,
    fieldBudgetMode: "custom",
    fieldBudgetLimit: 12,
    pri,
  };
  const a = P.process(data, W, H, { ...opts, semanticScanReference: true }),
    b = P.process(data, W, H, opts);
  assert.deepEqual(b.cm, a.cm);
  assert.deepEqual(b.pal, a.pal);
  assert.deepEqual(b.originalCM, a.originalCM);
  assert.deepEqual(b.stats.microfields, a.stats.microfields);
  assert.equal(
    b.fieldBudget.reduced.budgetLoss,
    a.fieldBudget.reduced.budgetLoss,
  );
});
