const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (t, f) => ({ width: t.length * f * 0.6, height: f });
test("Two failed grows reproduce the old abort, then fall back to merge", () => {
  const src = eye(),
    W = src.W * 2,
    H = src.H,
    r = { ...src, W, cm: new Uint8Array(W * H), pri: new Uint8Array(W * H) };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      r.cm[y * W + x] = src.cm[y * src.W + (x % src.W)];
      r.pri[y * W + x] = src.pri[y * src.W + (x % src.W)];
    }
  r.originalCM = r.cm.slice();
  refresh(r);
  const huge = () => ({ width: 10000, height: 10000 });
  const old = require("./fixtures/legacy-grow-first.cjs")(P, Q);
  assert.throws(
    () => old.resolveMicrofields(structuredClone(r), huge, refresh),
    /bezpiecznie powiększyć 2 ważnych mikropól/,
  );
  const result = Q.resolveMicrofields(r, huge, refresh);
  assert.equal(result.failedFeatures.length, 2);
  assert.equal(result.resolvedByGrow, 0);
  assert.equal(result.after.nonManualSingletons, 0);
  assert.equal(result.after.remainingHardMicrofields, 0);
  assert.ok(result.warnings.includes("growFallbackToMerge"));
  assert.ok(r.cm.length > 0);
});
for (const tag of [12, 15])
  test("Two-pixel tonal shade merges inside a larger component: " + tag, () => {
    const r = eye();
    for (let y = 23; y < 37; y++)
      for (let x = 23; x < 37; x++) {
        r.cm[y * r.W + x] = 2;
        r.pri[y * r.W + x] = tag;
      }
    r.pal.push({ l: [18, 0, 0], c: [18, 18, 18] });
    r.num[3] = 4;
    const p = 29 * r.W + 29;
    r.cm[p] = r.cm[p + 1] = 3;
    r.originalCM = r.cm.slice();
    refresh(r);
    const result = Q.resolveMicrofields(r, measure, refresh);
    assert.equal(result.resolvedByGrow, 0);
    assert.equal(r.cm[p], 2);
    assert.equal(result.after.nonManualSingletons, 0);
  });
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H, r.pri);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(r.a, r.geometry, r.cm, r.num, r.px, measure, {}, 4.5);
  r.quality = P.quality(r.a, r.labels, r.px, 1);
}
function eye(scale = 1) {
  const W = 60 * scale,
    H = 60 * scale,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H),
    pal = [85, 55, 15].map((l) => ({ l: [l, 0, 0], c: [l, l, l] }));
  for (let y = 15 * scale; y < 45 * scale; y++)
    for (let x = 12 * scale; x < 48 * scale; x++) pri[y * W + x] = 7;
  for (let y = 22 * scale; y < 38 * scale; y++)
    for (let x = 22 * scale; x < 38 * scale; x++) {
      cm[y * W + x] = 1;
      pri[y * W + x] = 12;
    }
  for (let y = 29 * scale; y < 30 * scale; y++)
    for (let x = 29 * scale; x < 31 * scale; x++) {
      cm[y * W + x] = 2;
      pri[y * W + x] = 15;
    }
  const r = {
    W,
    H,
    px: 20 * scale,
    cm,
    originalCM: cm.slice(),
    pri,
    pal,
    num: { 0: 1, 1: 2, 2: 3 },
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
  };
  refresh(r);
  return r;
}
test("Unique two-pixel pupil uses exceptional growth after merge assessment", () => {
  const r = eye(),
    report = Q.resolveMicrofields(r, measure, refresh);
  assert.equal(report.after.nonManualSingletons, 0);
  assert.equal(report.resolvedByGrow, 1);
  assert.equal(report.failedFeatures.length, 0);
  const fields = r.a.fields;
  for (const color of [0, 1, 2])
    assert.ok(fields.some((f) => f.color === color));
  const pupil = fields.find((f) => f.color === 2);
  assert.ok(pupil.area >= 11);
  assert.equal(r.quality.fields[pupil.id].unresolvedLabel, false);
});
test("Singleton iris speck merges without a forced grow", () => {
  const r = eye();
  r.cm.fill(0);
  r.pri.fill(7);
  const p = 29 * r.W + 29;
  r.cm[p] = 1;
  r.pri[p] = 12;
  r.originalCM = r.cm.slice();
  refresh(r);
  const report = Q.resolveMicrofields(r, measure, refresh);
  assert.equal(report.after.remainingHardMicrofields, 0);
  assert.equal(report.resolvedByGrow, 0);
  assert.equal(r.cm[p], 0);
  assert.ok(r.a.fields.some((f) => f.color === 0));
});
test("Physical growth decision is consistent at 1x and 2x sampling", () => {
  const areas = [];
  for (const scale of [1, 2]) {
    const r = eye(scale),
      report = Q.resolveMicrofields(r, measure, refresh);
    assert.equal(report.resolvedByGrow, 1);
    assert.equal(report.after.nonManualSingletons, 0);
    areas.push(r.a.fields.find((f) => f.color === 2).area * (10 / r.px) ** 2);
  }
  assert.ok(Math.abs(areas[0] - areas[1]) < 2);
});
test("Ordinary singleton surrounded by four colors merges deterministically", () => {
  const cm = new Uint8Array(100),
    pal = Array.from({ length: 6 }, (_, i) => ({ l: [i * 18, 0, 0] }));
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 10; x++)
      cm[y * 10 + x] =
        Math.abs(x - 5) >= Math.abs(y - 5) ? (x < 5 ? 0 : 1) : y < 5 ? 2 : 3;
  cm[55] = 5;
  assert.equal(new Set([cm[54], cm[56], cm[45], cm[65]]).size, 4);
  const other = cm.slice();
  for (const data of [cm, other])
    P.microfieldCleanup(data, 10, 10, pal, {
      px: 10,
      resolveHardMicrofields: true,
    });
  assert.deepEqual(cm, other);
  assert.equal(
    P.facets(cm, 10, 10).fields.filter((f) => f.area === 1).length,
    0,
  );
});
test("Manual singleton remains and is explicitly counted as a manual conflict", () => {
  const r = eye();
  r.cm[29 * r.W + 30] = 1;
  r.pri[29 * r.W + 30] = 12;
  r.protect = new Uint8Array(r.cm.length);
  r.protect[29 * r.W + 29] = 1;
  const report = Q.resolveMicrofields(r, measure, refresh);
  assert.equal(report.after.nonManualSingletons, 0);
  assert.equal(report.after.manualConflicts, 1);
  assert.equal(report.after.singletons, 1);
});
test("Manual neighbors can leave a QA conflict but never suppress the preview", () => {
  const r = eye();
  r.cm.fill(0);
  r.pri.fill(0);
  const p = 29 * r.W + 29;
  r.cm[p] = 2;
  r.originalCM = r.cm.slice();
  r.protect = new Uint8Array(r.cm.length);
  r.protect[0] = 1;
  const result = Q.resolveMicrofields(r, measure, refresh);
  assert.equal(result.after.nonManualSingletons, 1);
  assert.ok(result.warnings.includes("noAdmissibleMicrofieldMerge"));
  assert.equal(r.cm[p], 2);
  assert.ok(r.geometry);
});
test("A false isolated semantic fleck is merged instead of grown", () => {
  const r = eye();
  r.cm[65] = 2;
  r.pri[65] = 9;
  r.originalCM = r.cm.slice();
  refresh(r);
  const report = Q.resolveMicrofields(r, measure, refresh);
  assert.equal(r.cm[65], 0);
  assert.equal(report.after.nonManualSingletons, 0);
  assert.ok(report.semanticResolvedByMerge > 0);
});
