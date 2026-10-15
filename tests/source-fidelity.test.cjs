const test = require("node:test"),
  assert = require("node:assert/strict");
const P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (t, f) => ({ width: t.length * f * 0.7, height: f });
function fixture(colors = [190, 80]) {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H).fill(10);
  for (let y = 40; y < 44; y++) for (let x = 40; x < 44; x++) cm[y * W + x] = 1;
  const pal = colors.map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) }));
  const sourceRGB = new Uint8Array(W * H * 3).fill(140);
  const r = {
    W,
    H,
    cm,
    pri,
    pal,
    sourceRGB,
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
test("Source-aware merge resolves a false palette-distance rejection without reducing glyph requirements", () => {
  const r = fixture(),
    legacy = structuredClone(r);
  assert.equal(Q.diagnose(r).blockingTotal, 1);
  delete legacy.sourceRGB;
  assert.equal(Q.repairBatch(legacy, measure).accepted.length, 0);
  const saved = { ...r, cm: r.cm.slice(), repairState: {} };
  const step = Q.repairBatch(r, measure);
  assert.equal(step.accepted.length, 1);
  assert.equal(Q.validateBatch(r, saved, step, refresh).accepted.length, 1);
  assert.equal(Q.diagnose(r).blockingTotal, 0);
});
test("Positive source loss cannot be cancelled by improvements on other pixels", () => {
  const r = fixture(),
    id = r.a.id[4040];
  for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++)
    r.sourceRGB.set(j % 2 ? [80, 80, 80] : [190, 190, 190], r.a.od[j] * 3);
  const before = r.cm.slice(),
    step = Q.repairBatch(r, measure);
  assert.equal(step.accepted.length, 0);
  assert.ok(
    step.candidateRejections[id].some(
      (v) => v.basis === "sourcePositiveLossRms",
    ),
  );
  assert.deepEqual(r.cm, before);
});
test("Source peak guard preserves an isolated high-contrast pixel despite low average loss", () => {
  const r = fixture([255, 0]);
  r.sourceRGB.fill(255);
  r.sourceRGB.set([0, 0, 0], 4040 * 3);
  const step = Q.repairBatch(r, measure);
  assert.equal(step.accepted.length, 0);
  assert.ok(
    step.candidateRejections[r.a.id[4040]].some(
      (v) => v.basis === "sourcePeakLoss",
    ),
  );
});
test("A favorable source objective never overrides a manual component lock", () => {
  const r = fixture();
  r.protect = new Uint8Array(r.cm.length);
  r.protect[0] = 1;
  assert.equal(Q.repairBatch(r, measure).accepted.length, 0);
});
