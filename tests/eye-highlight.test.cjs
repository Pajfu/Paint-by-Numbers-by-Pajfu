const test = require("node:test"),
  assert = require("node:assert/strict");
const P = require("../src/engine/core.js"),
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
    pri = new Uint8Array(W * H);
  for (let y = 35; y < 60; y++)
    for (let x = 35; x < 60; x++) pri[y * W + x] = 15;
  for (let y = 44; y < 48; y++) for (let x = 44; x < 48; x++) cm[y * W + x] = 1;
  const pal = [80, 180].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) }));
  const r = {
    W,
    H,
    cm,
    pri,
    pal,
    px: 20,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
    num: { 0: 11, 1: 12 },
    repairReferenceCM: cm.slice(),
  };
  refresh(r);
  return r;
}
test("Unreadable catchlight grows locally, retaining contrast and valid donor labels", () => {
  const r = fixture(),
    seed = 4444;
  assert.equal(Q.isEyeHighlight(r, r.a.id[seed]), true);
  assert.equal(Q.diagnose(r).blockingTotal, 1);
  const steps = Q.repairEyeHighlights(r, measure, refresh);
  assert.ok(steps[0].result);
  assert.equal(r.cm[seed], 1);
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  assert.equal(Q.microfieldMetrics(r).remainingHardMicrofields, 0);
  assert.ok(r.repairState.pixels > 0);
  assert.equal(
    r.repairState.pixels,
    r.cm.reduce((n, c, i) => n + (c !== r.repairReferenceCM[i]), 0),
  );
});
test("Catchlight repair respects the existing global change budget", () => {
  const r = fixture(),
    before = r.cm.slice();
  r.repairReferenceCM.fill(1);
  let expensiveRefreshes = 0;
  const steps = Q.repairEyeHighlights(r, measure, (candidate) => {
    expensiveRefreshes++;
    refresh(candidate);
  });
  assert.equal(
    expensiveRefreshes,
    0,
    "Budget-inadmissible proposals do not build full glyph/brush geometry",
  );
  assert.equal(steps[0].result, null);
  assert.deepEqual(r.cm, before);
});
test("A geometric merge cannot erase a catchlight even when its glyph would fit", () => {
  const r = fixture(),
    id = r.a.id[4444],
    neighbor = r.a.id[0];
  const result = Q.evaluateLocalMerge(r, [id, neighbor], 0, measure);
  assert.equal(result.after.unresolvedLabel, false);
  assert.equal(result.featurePreserved, false);
  assert.equal(result.admissible, false);
});
test("A failed catchlight repair cannot silently erase the reflection", () => {
  const r = fixture();
  r.protect = new Uint8Array(r.cm.length);
  r.protect[0] = 1;
  const before = r.cm.slice();
  const steps = Q.repairEyeHighlights(r, measure, refresh);
  assert.equal(steps[0].result, null);
  assert.deepEqual(r.cm, before);
  assert.equal(Q.repairBatch(r, measure).accepted.length, 0);
  assert.equal(Q.diagnose(r).blockingTotal, 1);
});
test("Catchlight guard is specific to light pupil islands, not lips or dark pupils", () => {
  const r = fixture(),
    id = r.a.id[4444];
  r.pri.fill(10);
  assert.equal(Q.isEyeHighlight(r, id), false);
  r.pri.fill(15);
  r.pal.reverse();
  assert.equal(Q.isEyeHighlight(r, id), false);
});
test("Final shape fallback also repairs a pattern field without erasing its paint", () => {
  const r = fixture();
  r.pri.fill(3);
  refresh(r);
  assert.equal(Q.isEyeHighlight(r, r.a.id[4444]), false);
  assert.equal(Q.repairBatch(r, measure).accepted.length, 0);
  const result = Q.repairUnreadableFields(r, measure, refresh);
  assert.equal(result.accepted, 1);
  assert.equal(r.cm[4444], 1);
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  assert.ok(result.state.pixels > 0);
});
test("Existing partial brush warnings do not veto a safe number pocket", () => {
  const r = fixture();
  r.cm.fill(0);
  r.pri.fill(3);
  for (let y = 30; y < 65; y++) r.cm[y * 100 + 45] = 1;
  r.repairReferenceCM = r.cm.slice();
  refresh(r);
  const before = Q.diagnose(r);
  assert.ok(before.counts.unresolvedLabel > 0);
  const result = Q.repairUnreadableFields(r, measure, refresh);
  assert.equal(result.accepted, 1);
  const after = Q.diagnose(r);
  assert.equal(after.blockingTotal, 0);
  assert.ok(
    after.counts.brushInaccessible > 0,
    "the advisory warning stays visible",
  );
  assert.equal(r.cm[4545], 1);
});
