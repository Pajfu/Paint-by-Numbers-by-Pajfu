const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
test("An exhausted shared source account rejects repair before constructing any trial geometry", () => {
  const W = 64,
    H = 64,
    cm = new Uint8Array(W * H).fill(2),
    pal = [80, 100, 105].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    measure = (text, font) => ({
      width: text.length * font * 0.7,
      height: font,
    });
  for (let y = 20; y < 40; y++) cm[y * W + 32] = 1;
  const r = {
    W,
    H,
    cm,
    pri: new Uint8Array(cm.length),
    pal,
    sourceRGB: new Uint8Array(cm.length * 3).fill(80),
    originalCM: new Uint8Array(cm.length),
    repairReferenceCM: cm.slice(),
    num: { 0: 1, 1: 2, 2: 3 },
    px: 20,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
  };
  r.a = P.facets(cm, W, H, r.pri);
  r.geometry = P.geometry(r.a, W, H, 0);
  r.labels = P.labels(r.a, r.geometry, cm, r.num, r.px, measure, {}, 4.5);
  r.quality = P.quality(r.a, r.labels, r.px, 1, { minAreaMm2: 6.45 });
  const account = P.sourceLedger(r).report();
  assert(account.meanPositiveLoss > account.limits.meanLoss);
  assert.equal(r.quality.unresolvedLabels, 1);
  const before = cm.slice(),
    saved = P.geometry;
  let calls = 0;
  P.geometry = (...args) => {
    calls++;
    return saved(...args);
  };
  let batch;
  try {
    batch = Q.repairBatch(r, measure, {});
  } finally {
    P.geometry = saved;
  }
  assert.equal(
    calls,
    0,
    "Source-forbidden proposals must never build union paths or run typography",
  );
  assert.equal(batch.accepted.length, 0);
  assert.deepEqual(cm, before);
  assert(
    Object.values(batch.candidateRejections)
      .flat()
      .some(
        (v) =>
          v.reason === "changeBudgetExceeded" && v.basis === "sharedSourceLoss",
      ),
  );
});
