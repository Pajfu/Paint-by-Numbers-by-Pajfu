const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (t, f) => ({ width: t.length * f * 0.7, height: f });
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H, r.pri);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    measure,
    {},
    r.minFontPt,
  );
  r.quality = P.quality(r.a, r.labels, r.px, r.brushMm, { minAreaMm2: 6.45 });
  r.quality.paintabilityBudget = { minAreaMm2: 6.45 };
}
function fixture() {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    protect = new Uint8Array(W * H);
  protect[0] = 1;
  for (let x = 40; x < 44; x++)
    for (let y = 40; y < 56; y++) cm[y * W + x] = x - 39;
  const pal = [230, 100, 102, 104, 106].map((v) => ({
    c: [v, v, v],
    l: P.lab([v, v, v]),
  }));
  const sourceRGB = new Uint8Array(W * H * 3);
  for (let p = 0; p < cm.length; p++) sourceRGB.set(pal[cm[p]].c, p * 3);
  const r = {
    W,
    H,
    cm,
    protect,
    sourceRGB,
    pal,
    num: { 0: 1, 1: 11, 2: 12, 3: 13, 4: 14 },
    px: 20,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
  };
  refresh(r);
  return r;
}
test("Consolidation permits necessary intermediate unions and finishes with a real glyph", () => {
  const r = fixture(),
    initial = Q.diagnose(r).blockingTotal;
  assert.equal(initial, 4);
  const old = structuredClone(r),
    finalOnly = Q.repairBatch(old, measure, {});
  assert.equal(
    finalOnly.accepted.length,
    0,
    "No pair is wide enough for a number",
  );
  const result = Q.consolidateRegions(r, measure, refresh);
  assert.ok(result.accepted >= 3);
  assert.equal(result.finalBlockers, 0);
  assert.equal(result.stopReason, "complete");
  assert.equal(r.a.n, 2);
  assert.equal(r.cm[0], 0);
  assert.equal(r.cm[40 * 100 + 39], 0);
  assert.equal(Q.microfieldMetrics(r).remainingHardMicrofields, 0);
});
test("Consolidation stops honestly when a manual component prevents every merge", () => {
  const r = fixture();
  r.protect.fill(1);
  const before = r.cm.slice();
  const result = Q.consolidateRegions(r, measure, refresh);
  assert.equal(result.accepted, 0);
  assert.equal(result.stopReason, "noAdmissibleConsolidation");
  assert.deepEqual(r.cm, before);
});
