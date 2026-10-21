const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
function fixture() {
  const cm = new Uint8Array(100);
  return {
    cm,
    originalCM: cm.slice(),
    sourceRGB: new Uint8Array(300),
    pri: new Uint8Array(100),
    pal: [0, 128, 255].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
  };
}
test("Report-only source accounting exactly matches the owned proposal ledger", () => {
  for (const source of ["rgb", "lab", "none"])
    for (const priority of [0, 3, 4, 15]) {
      const r = fixture();
      r.pri.fill(priority);
      r.cm.fill(1, 0, 17);
      r.originalCM.fill(2, 40, 55);
      if (source !== "rgb") delete r.sourceRGB;
      if (source === "lab")
        r.sourceLabs = Float32Array.from({ length: 300 }, (_, i) =>
          i % 3 ? 0 : 35,
        );
      const full = P.sourceLedger(r),
        report = P.sourceLedger(r, { reportOnly: true });
      assert.deepEqual(report.report(), full.report());
      assert.deepEqual(Object.keys(report), ["report"]);
    }
});
test("A later source account includes earlier changes instead of resetting its allowance", () => {
  const r = fixture(),
    early = P.sourceLedger(r);
  const p = early.preview([0, 1], 2);
  assert(p.admissible);
  early.apply(p);
  const later = P.sourceLedger(r),
    next = later.preview([2], 2);
  assert(!next.admissible);
  assert(later.report().meanPositiveLoss > 1.9);
  const restore = later.preview([0, 1], 0);
  assert(restore.admissible);
  later.apply(restore);
  assert.equal(later.report().meanPositiveLoss, 0);
});
test("Multi-paint proposals share one allowance and own their exact changes", () => {
  const r = fixture(),
    l = P.sourceLedger(r),
    map = r.cm.slice();
  map[0] = 1;
  map[1] = 2;
  const p = l.previewMap(map, [0, 1]);
  assert(p.admissible);
  map[0] = 2;
  l.apply(p);
  assert.equal(r.cm[0], 1);
  assert.equal(r.cm[1], 2);
  assert(!l.preview([2], 2).admissible);
  assert.throws(() => l.previewMap(new Uint8Array(2), []));
});
test("Source improvements elsewhere cannot cancel positive loss, and semantic allowance is separate", () => {
  const r = fixture();
  for (let i = 0; i < 50; i++) r.originalCM[i] = r.cm[i] = 2;
  const l = P.sourceLedger(r);
  assert(
    !l.preview(
      Array.from({ length: 100 }, (_, i) => i),
      2,
    ).admissible,
  );
  const s = fixture();
  s.pri[0] = 15;
  assert(!P.sourceLedger(s).preview([0], 2).admissible);
});
test("Pixel volume does not veto harmless texture simplification, but anatomical loss keeps its stronger account", () => {
  const r = fixture();
  r.pal[1] = { c: [1, 1, 1], l: P.lab([1, 1, 1]) };
  const p = P.sourceLedger(r).preview(
    Array.from({ length: 30 }, (_, i) => i),
    1,
  );
  assert(p.admissible);
  assert.equal(p.after.changedFraction, 0.3);
  assert(p.after.meanPositiveLoss < 0.1);
  const texture = fixture();
  texture.pri[0] = 3;
  assert(P.sourceLedger(texture).preview([0], 1).admissible);
  texture.pri[0] = 15;
  assert(!P.sourceLedger(texture).preview([0], 1).admissible);
});
test("Owned source/paint snapshots and private proposal versions cannot be forged or reused", () => {
  const r = fixture(),
    l = P.sourceLedger(r),
    a = l.preview([0], 1),
    b = l.preview([1], 1);
  l.apply(a);
  assert.throws(() => l.apply(b), /Stale/);
  r.sourceRGB.fill(255);
  r.pal[2].c.fill(0);
  const bad = l.preview([2, 3, 4], 2);
  bad.admissible = true;
  assert.throws(() => l.apply(bad), /inadmissible/);
  assert.throws(() => l.preview([100], 0), /pixel/);
  assert.throws(() => l.preview([0], 100), /paint/);
});
test("Mandatory cleanup is accounted, while source improvements do not consume a damage allowance", () => {
  const r = fixture(),
    l = P.sourceLedger(r),
    p = l.preview([0, 1, 2], 2);
  assert(!p.admissible);
  l.apply(p, true);
  assert(l.report().meanPositiveLoss > 2.4);
  assert(!P.sourceLedger(r).preview([3], 2).admissible);
  const better = fixture();
  better.cm.fill(2);
  better.originalCM.fill(2);
  const b = P.sourceLedger(better),
    change = b.preview(better.cm.keys(), 0);
  assert(change.admissible);
  b.apply(change);
  assert.equal(b.report().meanPositiveLoss, 0);
});
test("Measured anatomical contrast detects loss despite two remaining colors and permits internal simplification", () => {
  const r = fixture();
  r.cm.fill(2);
  r.cm.fill(0, 0, 8);
  r.semanticEvidence = {
    features: [
      {
        name: "źrenica",
        foreground: [0, 1, 2, 3, 4, 5, 6, 7],
        background: [8, 9, 10, 11],
        sourceContrast: -30,
      },
    ],
  };
  assert(P.preservesMeasuredFeatures(r, [0, 1, 2], 1));
  assert(!P.preservesMeasuredFeatures(r, [0, 1, 2, 3, 4, 5, 6], 2));
  assert.deepEqual(
    P.semanticContrastFailures(r.semanticEvidence, r.cm, r.pal),
    [],
  );
  r.cm.fill(2, 0, 8);
  r.cm[20] = 0;
  assert.equal(new Set(r.cm).size, 2);
  assert.deepEqual(
    P.semanticContrastFailures(r.semanticEvidence, r.cm, r.pal),
    [0],
  );
  assert(
    P.preservesMeasuredFeatures(r, [0], 2),
    "Already uncertain evidence is not a new hard component lock",
  );
});
test("Stage-local feature index agrees exactly with fresh checks after every map edit", () => {
  const r = fixture();
  r.semanticEvidence = {
    features: [
      {
        foreground: [0, 1, 2, 3],
        background: [4, 5, 6, 7],
        sourceContrast: -30,
      },
      {
        foreground: [10, 11, 12, 13],
        background: [14, 15, 16, 17],
        sourceContrast: 30,
      },
    ],
  };
  r.cm.fill(2);
  r.cm.fill(0, 0, 4);
  const guard = P.measuredFeatureGuard(r);
  for (let i = 0; i < 120; i++) {
    const pixels = [i % 20, (i * 7) % 20],
      color = i % 3;
    assert.equal(
      guard(pixels, color),
      P.preservesMeasuredFeatures(r, pixels, color),
    );
    for (const p of pixels) r.cm[p] = color;
  }
});
