const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (t, f) => ({ width: t.length * f * 0.7, height: f });
test("Readable ordinary specks are consolidated early only with weak source boundaries and full glyph QA", () => {
  for (const mode of [
    "weak",
    "sourceEdge",
    "semantic",
    "manual",
    "noSource",
    "off",
  ]) {
    const W = 80,
      H = 80,
      cm = new Uint8Array(W * H),
      pri = new Uint8Array(W * H),
      protect = new Uint8Array(W * H);
    for (let y = 30; y < 35; y++)
      for (let x = 30; x < 35; x++) {
        cm[y * W + x] = 1;
        if (mode === "semantic") pri[y * W + x] = 3;
      }
    if (mode === "manual") protect[0] = 1;
    const pal = [100, 103].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
      sourceRGB = new Uint8Array(W * H * 3).fill(100);
    if (mode === "sourceEdge")
      for (let p = 0; p < cm.length; p++)
        if (cm[p]) sourceRGB.set([255, 255, 255], p * 3);
    const r = {
      W,
      H,
      cm,
      pri,
      protect,
      pal,
      sourceRGB: mode === "noSource" ? undefined : sourceRGB,
      num: { 0: 1, 1: 2 },
      px: 20,
      brushMm: 1,
      minFontPt: 4.5,
      toleranceMm: 0,
      ordinaryRegionCleanup: mode !== "off",
    };
    refresh(r);
    assert.equal(Q.diagnose(r).blockingTotal, 0, mode);
    const before = cm.slice(),
      result = Q.consolidateRegions(r, measure, refresh);
    assert.equal(result.finalBlockers, 0);
    if (mode === "weak") {
      assert.equal(result.ordinaryMerged, 1);
      assert.equal(r.a.n, 1);
      assert.equal(Q.microfieldMetrics(r).remainingHardMicrofields, 0);
    } else {
      assert.equal(result.ordinaryMerged, 0, mode);
      assert.deepEqual(r.cm, before, mode);
    }
  }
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

test("Validation reuses refreshed facets without changing the consolidation result", () => {
  const vm = require("node:vm"),
    cp = require("node:child_process");
  const source = cp.execFileSync(
    "git",
    ["show", "3b299b8:src/engine/paintability.js"],
    { encoding: "utf8" },
  );
  const previous = { exports: {} };
  vm.runInNewContext(source, {
    module: previous,
    require: () => P,
    structuredClone,
  });
  const old = fixture(),
    current = fixture(),
    facets = P.facets;
  let calls = 0;
  P.facets = (...args) => {
    calls++;
    return facets(...args);
  };
  try {
    const before = previous.exports.consolidateRegions(old, measure, refresh);
    const oldCalls = calls;
    calls = 0;
    const after = Q.consolidateRegions(current, measure, refresh);
    const newCalls = calls;
    assert.deepEqual(current.cm, old.cm);
    assert.deepEqual(current.labels, old.labels);
    assert.equal(after.accepted, before.accepted);
    assert.equal(after.finalBlockers, before.finalBlockers);
    assert.equal(after.passes, before.passes);
    assert.ok(newCalls < oldCalls, JSON.stringify({ oldCalls, newCalls }));
    console.log("facet rebuilds:", oldCalls, "->", newCalls);
  } finally {
    P.facets = facets;
  }
});
test("Public microfield QA rebuilds an externally edited map", () => {
  const r = fixture();
  refresh(r);
  const before = Q.microfieldMetrics(r);
  r.cm[10 * r.W + 10] = 1;
  const after = Q.microfieldMetrics(r);
  assert.equal(after.singletons, before.singletons + 1);
});
test("Owned source account reuse preserves full consolidation and resets after rollback", () => {
  for (const rejectOnce of [false, true]) {
    const results = [];
    for (const reuseSourceAccount of [false, true]) {
      const r = fixture();
      let refreshes = 0;
      const refreshWithRejection = (v) => {
        refresh(v);
        refreshes++;
        if (rejectOnce && refreshes === 2) {
          const id = v.a.id[0];
          v.labels.find((l) => l.r === id).unresolved = true;
          v.quality.fields[id].unresolvedLabel = true;
          v.quality.unresolvedLabels++;
        }
      };
      const step = Q.consolidateRegions(
        r,
        measure,
        refreshWithRejection,
        {},
        () => {},
        { reuseSourceAccount },
      );
      results.push({ r, step, refreshes, account: P.sourceLedger(r).report() });
    }
    const [old, next] = results;
    assert.deepEqual(next.r.cm, old.r.cm);
    assert.deepEqual(next.r.geometry, old.r.geometry);
    assert.deepEqual(next.r.labels, old.r.labels);
    assert.deepEqual(next.r.quality, old.r.quality);
    assert.deepEqual(next.account, old.account);
    for (const key of ["accepted", "passes", "stopReason", "finalBlockers"])
      assert.deepEqual(next.step[key], old.step[key]);
    assert.equal(
      next.refreshes,
      old.refreshes,
      "Full geometry checks must not be skipped",
    );
    assert(next.step.sourceAccountBuilds < old.step.sourceAccountBuilds);
    if (rejectOnce)
      assert(
        next.step.sourceAccountBuilds >= 2,
        "A rolled back account must be discarded",
      );
  }
});
test("A partially rolled back disjoint batch rebuilds its source account from the retained map", () => {
  const results = [];
  for (const reuseSourceAccount of [false, true]) {
    const W = 200,
      H = 100,
      cm = new Uint8Array(W * H),
      protect = new Uint8Array(W * H),
      pal = [230, 100, 102, 104, 106, 220, 200].map((v) => ({
        c: [v, v, v],
        l: P.lab([v, v, v]),
      }));
    for (let y = 0; y < H; y++)
      for (let x = 60; x < W; x++) cm[y * W + x] = x < 140 ? 6 : 5;
    for (const lo of [20, 160])
      for (let x = lo; x < lo + 4; x++)
        for (let y = 40; y < 56; y++) cm[y * W + x] = x - lo + 1;
    protect[0] = 1;
    protect[W - 1] = 1;
    const sourceRGB = new Uint8Array(cm.length * 3);
    for (let p = 0; p < cm.length; p++) sourceRGB.set(pal[cm[p]].c, p * 3);
    const r = {
      W,
      H,
      cm,
      protect,
      sourceRGB,
      pal,
      num: { 0: 1, 1: 11, 2: 12, 3: 13, 4: 14, 5: 2, 6: 3 },
      px: 20,
      brushMm: 1,
      minFontPt: 4.5,
      toleranceMm: 0,
    };
    let refreshes = 0,
      partialSeen = false;
    const refreshWithRejection = (v) => {
      refresh(v);
      refreshes++;
      if (refreshes === 2) {
        // Both disjoint sides have changed. Make only the left recipient's
        // neighbor fail full QA, so its edit rolls back and the right remains.
        partialSeen = v.cm[40 * W + 20] !== 1 && v.cm[40 * W + 160] !== 1;
        const id = v.a.id[0];
        v.labels.find((l) => l.r === id).unresolved = true;
        v.quality.fields[id].unresolvedLabel = true;
        v.quality.unresolvedLabels++;
      }
    };
    refresh(r);
    const step = Q.consolidateRegions(
      r,
      measure,
      refreshWithRejection,
      {},
      () => {},
      { reuseSourceAccount },
    );
    results.push({ r, step, partialSeen, account: P.sourceLedger(r).report() });
  }
  const [old, next] = results;
  assert(
    old.partialSeen && next.partialSeen,
    "Regression must exercise a batch with both disjoint edits",
  );
  assert.deepEqual(next.r.cm, old.r.cm);
  assert.deepEqual(next.r.labels, old.r.labels);
  assert.deepEqual(next.r.quality, old.r.quality);
  assert.deepEqual(next.account, old.account);
  assert(next.step.sourceAccountBuilds >= 2);
  assert(next.step.sourceAccountBuilds < old.step.sourceAccountBuilds);
});
