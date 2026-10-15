const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (text, font) => ({
  width: text.length * font * 0.7,
  height: font,
});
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
  const W = 120,
    H = 120,
    cm = new Uint8Array(W * H);
  for (const x of [20, 50, 80])
    for (let y = 50; y < 60; y++)
      for (let dx = 0; dx < 10; dx++) cm[y * W + x + dx] = 1;
  const pal = [100, 102].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    sourceRGB = new Uint8Array(cm.length * 3);
  for (let p = 0; p < cm.length; p++) sourceRGB.set(pal[cm[p]].c, p * 3);
  const r = {
    W,
    H,
    cm,
    pal,
    sourceRGB,
    originalCM: cm.slice(),
    repairReferenceCM: cm.slice(),
    pri: new Uint8Array(cm.length),
    num: { 0: 1, 1: 2 },
    px: 10,
    minFontPt: 4.5,
    brushMm: 1,
    fieldBudget: { mode: "auto", limit: 3 },
  };
  refresh(r);
  return r;
}
test("Final count reduction reaches the limit with complete QA and the same original source account", () => {
  const r = fixture(),
    before = structuredClone(r),
    original = r.originalCM.slice(),
    ref = r.repairReferenceCM.slice(),
    state = { pixels: 0, cost: 0, semanticCost: 0 };
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  const result = Q.finishFieldBudget(r, measure, refresh, state);
  assert(result.accepted);
  assert.equal(result.stopReason, "complete");
  assert(r.a.n <= 3);
  assert(Q.validFieldBudgetReduction(before, r));
  assert.deepEqual(r.originalCM, original);
  assert.deepEqual(r.repairReferenceCM, ref);
  assert.equal(
    state.pixels,
    r.cm.reduce((sum, c, p) => sum + Number(c !== ref[p]), 0),
  );
  assert(state.cost > 0);
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  assert.equal(r.labels.length, r.a.n);
  assert(P.sourceLedger(r).report().meanPositiveLoss <= 2.4);
});
test("An unattainable count does not publish a partial reduction or reset source/repair history", () => {
  const r = fixture();
  r.fieldBudget.limit = 1;
  r.protect = new Uint8Array(r.cm.length);
  r.protect[0] = 1;
  const cm = r.cm.slice(),
    original = r.originalCM.slice(),
    ref = r.repairReferenceCM.slice(),
    state = { pixels: 7, cost: 3, semanticCost: 2 };
  const result = Q.finishFieldBudget(r, measure, refresh, state);
  assert.equal(result.accepted, false);
  assert.equal(result.stopReason, "fieldLimitUnreachable");
  assert.deepEqual(r.cm, cm);
  assert.deepEqual(r.originalCM, original);
  assert.deepEqual(r.repairReferenceCM, ref);
  assert.deepEqual(state, { pixels: 7, cost: 3, semanticCost: 2 });
});
test("Fresh glyph failure rolls back the whole final-count proposal", () => {
  const r = fixture(),
    cm = r.cm.slice(),
    state = { pixels: 0, cost: 0, semanticCost: 0 };
  const result = Q.finishFieldBudget(
    r,
    measure,
    (candidate) => {
      refresh(candidate);
      if (candidate !== r) {
        candidate.labels[0].unresolved = true;
        candidate.quality.fields[0].unresolvedLabel = true;
      }
    },
    state,
  );
  assert.equal(result.accepted, false);
  assert.equal(result.stopReason, "fullGeometryRejected");
  assert.deepEqual(r.cm, cm);
  assert.deepEqual(state, { pixels: 0, cost: 0, semanticCost: 0 });
});
test("Manual protection rejects indirect growth of the entire protected component", () => {
  const before = fixture();
  before.protect = new Uint8Array(before.cm.length);
  before.protect[0] = 1;
  const after = structuredClone(before);
  after.cm.fill(0);
  refresh(after);
  assert.equal(before.cm[0], after.cm[0]);
  assert.equal(Q.validFieldBudgetReduction(before, after), false);
});
test("Missing source or unreadable baseline cannot use count cleanup to bypass repair", () => {
  for (const kind of ["source", "labels"]) {
    const r = fixture();
    if (kind === "source") r.sourceRGB = null;
    else {
      r.cm.fill(0);
      for (const x of [20, 50, 80])
        for (let y = 50; y < 70; y++) r.cm[y * r.W + x] = 1;
      refresh(r);
    }
    const cm = r.cm.slice(),
      result = Q.finishFieldBudget(r, measure, refresh);
    assert.equal(result.accepted, false);
    assert.equal(result.stopReason, "baselineNotReady");
    assert.deepEqual(r.cm, cm);
  }
});
test("Explicit same-paint region boundaries are not merged away by count cleanup", () => {
  const r = fixture(),
    cm = r.cm.slice();
  r.pal.forEach((p) => (p.id = "shared-paint"));
  const result = Q.finishFieldBudget(r, measure, refresh);
  assert.equal(result.stopReason, "explicitRegionBoundaries");
  assert.equal(result.accepted, false);
  assert.deepEqual(r.cm, cm);
});
test("Late count reduction cannot replenish the cumulative repair budget from imported counters", () => {
  const r = fixture();
  r.cm.fill(0);
  for (const x of [5, 45, 85])
    for (let y = 40; y < 75; y++)
      for (let dx = 0; dx < 35; dx++) r.cm[y * r.W + x + dx] = 1;
  r.originalCM = r.cm.slice();
  r.repairReferenceCM = r.cm.slice();
  for (let p = 0; p < r.cm.length; p++)
    r.sourceRGB.set(r.pal[r.cm[p]].c, p * 3);
  refresh(r);
  const cm = r.cm.slice(),
    state = { pixels: 6000, cost: 0, semanticCost: 0 };
  const result = Q.finishFieldBudget(r, measure, refresh, state);
  assert.equal(result.proposed, 3);
  assert.equal(result.accepted, false);
  assert.equal(result.stopReason, "repairBudgetLimited");
  assert.deepEqual(r.cm, cm);
  assert.equal(state.pixels, 6000);
});

function reducedPair() {
  const before = fixture(),
    after = structuredClone(before);
  for (let y = 50; y < 60; y++)
    for (let x = 20; x < 30; x++) after.cm[y * after.W + x] = 0;
  refresh(after);
  assert(Q.validFieldBudgetReduction(before, after));
  return { before, after };
}

test("Final count QA rejects reference, photograph or evidence replacement", () => {
  for (const key of [
    "originalCM",
    "repairReferenceCM",
    "sourceRGB",
    "pri",
    "protect",
    "semanticEvidence",
  ]) {
    const { before, after } = reducedPair();
    if (key === "protect") after.protect = new Uint8Array(after.cm.length);
    else if (key === "semanticEvidence")
      after.semanticEvidence = { features: [] };
    else after[key][0] = (after[key][0] + 1) % 2;
    assert.equal(Q.validFieldBudgetReduction(before, after), false, key);
  }
});

test("Final count QA rejects changed paint, numbering or physical settings", () => {
  for (const key of [
    "px",
    "W",
    "minFontPt",
    "brushMm",
    "toleranceMm",
    "smoothing",
    "palette",
    "number",
  ]) {
    const { before, after } = reducedPair();
    if (key === "palette") after.pal[0].c[0]++;
    else if (key === "number") after.num[0]++;
    else if (key === "smoothing") after.smoothing = "off";
    else after[key] = (after[key] || 0) + 1;
    assert.equal(Q.validFieldBudgetReduction(before, after), false, key);
  }
});

test("An important measured contrast cannot be traded for fewer fields", () => {
  const before = fixture();
  before.pal[1].c = [160, 160, 160];
  before.pal[1].l = P.lab(before.pal[1].c);
  for (let p = 0; p < before.cm.length; p++)
    before.sourceRGB.set(before.pal[before.cm[p]].c, p * 3);
  before.semanticEvidence = {
    features: [
      {
        foreground: [50 * before.W + 20],
        background: [0],
        sourceContrast: 60,
      },
    ],
  };
  refresh(before);
  const after = structuredClone(before);
  for (let y = 50; y < 60; y++)
    for (let x = 20; x < 30; x++) after.cm[y * after.W + x] = 0;
  refresh(after);
  assert.equal(Q.diagnose(after).blockingTotal, 0);
  assert.equal(after.quality.unresolvedLabels, 0);
  assert(P.sourceLedger(after).report().meanPositiveLoss < 2.4);
  assert.equal(Q.validFieldBudgetReduction(before, after), false);
  const control = structuredClone(before);
  for (let y = 50; y < 60; y++)
    for (let x = 80; x < 90; x++) control.cm[y * control.W + x] = 0;
  refresh(control);
  assert(Q.validFieldBudgetReduction(before, control));
  after.semanticEvidence = null;
  assert.equal(Q.validFieldBudgetReduction(before, after), false);
});

test("Lower field count cannot hide excess source loss or unreliable brush QA", () => {
  const { before, after } = reducedPair();
  after.quality.widthMetricReliable = false;
  assert.equal(Q.validFieldBudgetReduction(before, after), false);
  after.quality.widthMetricReliable = true;
  before.pal[1] = { c: [240, 240, 240], l: P.lab([240, 240, 240]) };
  after.pal = structuredClone(before.pal);
  before.cm.fill(0);
  after.cm.fill(0);
  for (const x of [5, 45, 85])
    for (let y = 40; y < 75; y++)
      for (let dx = 0; dx < 35; dx++) before.cm[y * before.W + x + dx] = 1;
  after.cm.set(before.cm);
  for (let y = 40; y < 75; y++)
    for (let x = 5; x < 40; x++) after.cm[y * after.W + x] = 0;
  before.originalCM = before.cm.slice();
  before.repairReferenceCM = before.cm.slice();
  for (let p = 0; p < before.cm.length; p++)
    before.sourceRGB.set(before.pal[before.cm[p]].c, p * 3);
  after.originalCM = before.originalCM.slice();
  after.repairReferenceCM = before.repairReferenceCM.slice();
  after.sourceRGB = before.sourceRGB.slice();
  refresh(before);
  refresh(after);
  assert.equal(after.quality.unresolvedLabels, 0);
  assert(P.sourceLedger(after).report().meanPositiveLoss > 2.4);
  assert.equal(Q.validFieldBudgetReduction(before, after), false);
});
