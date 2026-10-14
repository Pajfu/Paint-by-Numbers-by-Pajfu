const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (text, font) => ({
  width: text.length * font * 0.7,
  height: font,
});
function makeRefresh(enabled) {
  const counts = { full: 0, selected: 0 },
    prepared = new WeakMap();
  const prepare = (r, a) => {
    r.a = a || P.facets(r.cm, r.W, r.H, r.pri);
    r.geometry = P.geometry(r.a, r.W, r.H, ((r.toleranceMm || 0) * r.px) / 10);
    prepared.set(r, r.cm);
  };
  const labels = (r, selected = null) => {
    if (selected) counts.selected++;
    return P.labels(
      r.a,
      r.geometry,
      r.cm,
      r.num,
      r.px,
      measure,
      {},
      r.minFontPt,
      selected,
    );
  };
  const refresh = (r) => {
    counts.full++;
    if (prepared.get(r) !== r.cm) prepare(r);
    prepared.delete(r);
    r.labels = labels(r);
    r.quality = P.quality(r.a, r.labels, r.px, r.brushMm, { minAreaMm2: 6.45 });
    r.quality.paintabilityBudget = { minAreaMm2: 6.45 };
  };
  if (enabled)
    Object.assign(refresh, {
      prepare,
      labels,
      quality: (r, glyphs) =>
        P.quality(r.a, glyphs, r.px, r.brushMm, { minAreaMm2: 6.45 }),
    });
  refresh.counts = counts;
  return refresh;
}
function fixture(mode) {
  const W = 80,
    H = 80,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H).fill(15);
  for (let y = 34; y < 38; y++) for (let x = 34; x < 38; x++) cm[y * W + x] = 1;
  if (mode % 3 === 0) {
    cm.fill(2);
    for (let y = 29; y < 43; y++)
      for (let x = 29; x < 43; x++) cm[y * W + x] = 0;
    for (let y = 34; y < 38; y++)
      for (let x = 34; x < 38; x++) cm[y * W + x] = 1;
  }
  if (mode % 3 === 1) for (let y = 27; y < 47; y++) cm[y * W + 36] = 1;
  const r = {
    W,
    H,
    cm,
    pri,
    px: mode % 2 ? 16 : 20,
    minFontPt: 4.5,
    brushMm: 1,
    toleranceMm: mode % 2 ? 0.6 : 0,
    pal: [80, 180, 110].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    num: { 0: 11, 1: mode % 2 ? 6 : 12, 2: 23 },
    repairReferenceCM: cm.slice(),
    originalCM: cm.slice(),
  };
  if (mode >= 6) {
    r.sourceRGB = new Uint8Array(cm.length * 3);
    for (let p = 0; p < cm.length; p++) r.sourceRGB.set(r.pal[cm[p]].c, p * 3);
  }
  if (mode === 9) {
    r.protect = new Uint8Array(cm.length);
    r.protect[0] = 1;
  }
  if (mode === 10) r.repairReferenceCM.fill(1);
  makeRefresh(false)(r);
  return r;
}
test("Selective preflight preserves exact shape search, budget and final glyph/brush QA", () => {
  let avoided = 0,
    selected = 0;
  for (let mode = 0; mode < 12; mode++) {
    const r = fixture(mode),
      a = structuredClone(r),
      b = structuredClone(r),
      full = makeRefresh(false),
      selective = makeRefresh(true),
      old = Q.repairUnreadableFields(a, measure, full, () => {}, {
        maxTrials: 128,
      }),
      modern = Q.repairUnreadableFields(b, measure, selective, () => {}, {
        maxTrials: 128,
      });
    assert.deepEqual(b.cm, a.cm, "map " + mode);
    assert.deepEqual(b.labels, a.labels, "labels " + mode);
    assert.deepEqual(b.quality, a.quality, "full QA " + mode);
    assert.deepEqual(b.repairState, a.repairState);
    assert.equal(modern.accepted, old.accepted);
    assert.equal(modern.trials, old.trials);
    assert.equal(modern.stopReason, old.stopReason);
    assert.deepEqual(P.sourceLedger(b).report(), P.sourceLedger(a).report());
    avoided += full.counts.full - selective.counts.full;
    selected += selective.counts.selected;
  }
  assert(selected > 0, "uses real subset glyph placement");
  assert(avoided >= 0, "never adds a complete refresh");
});
test("An already unreadable donor still has to fit its number after giving up pixels", () => {
  const a = fixture(0);
  a.cm.fill(2);
  for (let y = 31; y < 40; y++)
    for (let x = 32; x < 39; x++) a.cm[y * a.W + x] = 0;
  for (let y = 34; y < 38; y++)
    for (let x = 34; x < 38; x++) a.cm[y * a.W + x] = 1;
  a.originalCM = a.cm.slice();
  a.repairReferenceCM = a.cm.slice();
  makeRefresh(false)(a);
  const b = structuredClone(a),
    old = makeRefresh(false),
    modern = makeRefresh(true),
    part = { seed: 34 * a.W + 34, tag: 15 },
    before = Q.growSemanticMicrofield(a, part, [], measure, old, {
      labelRepair: true,
    }),
    after = Q.growSemanticMicrofield(b, part, [], measure, modern, {
      labelRepair: true,
    });
  assert.deepEqual(after, before);
  assert.deepEqual(b.cm, a.cm);
  assert.deepEqual(b.labels, a.labels);
  assert.deepEqual(b.quality, a.quality);
  assert(
    old.counts.full > modern.counts.full,
    "avoids full invalid-donor refreshes",
  );
});
test("Eye search preserves complete search and invalidates prepared context after an edit", () => {
  for (const mode of [0, 2, 6, 8, 9, 10]) {
    const a = fixture(mode),
      b = structuredClone(a),
      old = Q.repairEyeHighlights(a, measure, makeRefresh(false)),
      modern = Q.repairEyeHighlights(b, measure, makeRefresh(true));
    assert.deepEqual(
      modern.map((v) => v.result),
      old.map((v) => v.result),
    );
    assert.deepEqual(b.cm, a.cm);
    assert.deepEqual(b.labels, a.labels);
    assert.deepEqual(b.quality, a.quality);
    assert.deepEqual(b.repairState, a.repairState);
    const retry = Q.repairEyeHighlights(b, measure, makeRefresh(true));
    assert.equal(retry.length, modern.filter((v) => !v.result).length);
  }
});
test("Prepared glyph failure and exceptions do not publish partial changes or retain eye context", () => {
  const r = fixture(2),
    saved = r.cm.slice(),
    refresh = makeRefresh(true);
  refresh.labels = () => {
    throw Error("preflight test");
  };
  assert.throws(
    () => Q.repairEyeHighlights(r, measure, refresh),
    /preflight test/,
  );
  assert.deepEqual(r.cm, saved);
  const retry = fixture(2);
  assert(
    Q.repairEyeHighlights(retry, measure, makeRefresh(true)).some(
      (v) => v.result,
    ),
  );
});
