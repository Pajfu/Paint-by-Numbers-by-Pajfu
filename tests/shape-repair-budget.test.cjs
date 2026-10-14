const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (text, font) => ({
  width: text.length * font * 0.7,
  height: font,
});
test("Broad coat texture has ordinary source weight; anatomy and global limits remain", () => {
  const pal = [128, 130].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    N = 100,
    cm = new Uint8Array(N),
    originalCM = cm.slice(),
    sourceRGB = new Uint8Array(N * 3).fill(128),
    loss = Math.sqrt(P.delta2(pal[0].l, pal[1].l)),
    ids = Array.from({ length: N }, (_, i) => i);
  for (const [tag, weight] of [
    [0, 0],
    [2, 0],
    [3, 1],
    [6, 4],
    [14, 4],
    [15, 4],
  ]) {
    const r = {
        cm: cm.slice(),
        pal,
        originalCM,
        sourceRGB,
        pri: new Uint8Array(N).fill(tag),
      },
      proposal = P.sourceLedger(r).preview(ids, 1);
    assert(Math.abs(proposal.after.meanPositiveLoss - loss) < 1e-9);
    assert(
      Math.abs(proposal.after.semanticMeanPositiveLoss - loss * weight) < 1e-9,
    );
    assert.equal(proposal.admissible, weight < 4);
    assert.deepEqual(proposal.after.limits, {
      meanLoss: 2.4,
      semanticMeanLoss: 1.2,
    });
  }
  const high = {
    cm: cm.slice(),
    pal: [pal[0], { c: [180, 180, 180], l: P.lab([180, 180, 180]) }],
    originalCM,
    sourceRGB,
    pri: new Uint8Array(N).fill(3),
  };
  assert.equal(P.sourceLedger(high).preview(ids, 1).admissible, false);
});
test("Texture cannot consume anatomy budget and leave a regular image full of unreadable specks", () => {
  const W = 100,
    H = 100,
    pri = new Uint8Array(W * H).fill(3),
    data = Uint8ClampedArray.from({ length: W * H * 4 }, (_, j) =>
      j % 4 === 3
        ? 255
        : (Math.floor(j / 4) % W) % 4 < 2 &&
            Math.floor(Math.floor(j / 4) / W) % 4 < 2
          ? 110
          : 100,
    ),
    options = {
      colors: 2,
      palette: [100, 110].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
      pri,
      px: 10,
      minFacetPixels: 16,
      fieldBudgetMode: "off",
      glyphFootprint: { width: 3, height: 3 },
    },
    r = P.process(data, W, H, options),
    a = P.facets(r.cm, W, H, pri),
    g = P.geometry(a, W, H, 0),
    labels = P.labels(a, g, r.cm, { 0: 11, 1: 22 }, 10, measure, {}, 4.5);
  assert.equal(labels.filter((l) => l.unresolved).length, 0);
  assert(r.stats.sourceBudget.meanPositiveLoss <= 2.4);
  assert(r.stats.sourceBudget.semanticMeanPositiveLoss <= 1.2);
  // Execute the previous policy to keep the failure reproducible without Git.
  const fs = require("node:fs"),
    vm = require("node:vm"),
    module = { exports: {} },
    source = fs.readFileSync(require.resolve("../src/engine/core.js"), "utf8");
  assert(source.includes("pri?.[p] === 3 ? 1 : pri?.[p] >= 4 ? 4 : 0"));
  vm.runInNewContext(
    source.replace(
      "pri?.[p] === 3 ? 1 : pri?.[p] >= 4 ? 4 : 0",
      "pri?.[p] === 3 ? 1.5 : pri?.[p] >= 4 ? 4 : 0",
    ),
    { module },
  );
  const previous = module.exports.process(data, W, H, options),
    oldA = P.facets(previous.cm, W, H, pri),
    oldLabels = P.labels(
      oldA,
      P.geometry(oldA, W, H, 0),
      previous.cm,
      { 0: 11, 1: 22 },
      10,
      measure,
      {},
      4.5,
    );
  assert(
    oldLabels.filter((l) => l.unresolved).length > 100,
    "previous policy recreates the repair backlog",
  );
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
    pri = new Uint8Array(W * H).fill(3);
  for (const x of [20, 50, 80])
    for (let y = 44; y < 48; y++)
      for (let dx = 0; dx < 4; dx++) cm[y * W + x + dx] = 1;
  const r = {
    W,
    H,
    cm,
    pri,
    px: 20,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
    pal: [80, 180].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    num: { 0: 11, 1: 12 },
    repairReferenceCM: cm.slice(),
  };
  refresh(r);
  return r;
}
test("Local remnant preflight matches complete components at borders, holes and random edits", () => {
  let seed = 123;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const threshold of [1, 2, 2.75, 4, 4.01, 11])
    for (let repeat = 0; repeat < 150; repeat++) {
      const W = 11,
        H = 9,
        cm = Uint8Array.from({ length: W * H }, () => Math.floor(rand() * 3)),
        changed = [
          0,
          W - 1,
          W * (H - 1),
          W * H - 1,
          ...Array.from({ length: 8 }, () => Math.floor(rand() * cm.length)),
        ],
        a = P.facets(cm, W, H),
        neighbors = (p) => [
          p % W ? p - 1 : -1,
          p % W < W - 1 ? p + 1 : -1,
          p >= W ? p - W : -1,
          p + W < W * H ? p + W : -1,
        ],
        expected = changed
          .flatMap((p) => [p, ...neighbors(p)])
          .filter((p) => p >= 0)
          .some(
            (p) =>
              a.fields[a.id[p]].area === 1 ||
              a.fields[a.id[p]].area < threshold,
          );
      assert.equal(
        Q.touchesHardMicrofield(cm, W, H, changed, threshold),
        expected,
      );
    }
});
test("Shape work budget counts expensive trials across fields and keeps failed edits out", () => {
  const r = fixture(),
    original = r.cm.slice(),
    progress = [];
  const none = Q.repairUnreadableFields(
    r,
    measure,
    refresh,
    (...p) => progress.push(p),
    { maxTrials: 0 },
  );
  assert.equal(none.trials, 0);
  assert.equal(none.stopReason, "trialLimit");
  assert.equal(none.remainingFields, 3);
  assert.deepEqual(r.cm, original);
  assert.equal(none.accepted, 0);
  const bounded = Q.repairUnreadableFields(r, measure, refresh, () => {}, {
    maxTrials: 1,
  });
  assert.equal(bounded.trials, 1);
  assert.equal(bounded.stopReason, "trialLimit");
  assert(bounded.remainingFields > 0);
  assert(Q.diagnose(r).blockingTotal > 0, "unfinished labels remain blocking");
  const resumed = Q.repairUnreadableFields(r, measure, refresh);
  assert(resumed.accepted > 0);
  assert.equal(resumed.stopReason, "complete");
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  assert(Q.microfieldMetrics(r).remainingHardMicrofields === 0);
  assert.throws(() =>
    Q.repairUnreadableFields(r, measure, refresh, () => {}, { maxTrials: -1 }),
  );
  assert(progress.every((p) => p[0] <= p[1]));
});
test("Shape session rebuilds source account after accepted edits and releases it on exceptions", () => {
  const calls = [];
  const wrapped = {
      ...P,
      sourceLedger(r) {
        calls.push(r.cm.slice());
        return P.sourceLedger(r);
      },
    },
    fs = require("node:fs"),
    vm = require("node:vm"),
    module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../src/engine/paintability.js"), "utf8"),
    { module, require: () => wrapped },
  );
  const q = module.exports,
    r = fixture(),
    result = q.repairUnreadableFields(r, measure, refresh);
  assert.equal(result.accepted, 3);
  assert(calls.length >= 3);
  assert.notDeepEqual(calls[0], calls.at(-1));
  const failed = fixture();
  assert.throws(() =>
    q.repairUnreadableFields(failed, measure, refresh, () => {
      throw Error("test progress");
    }),
  );
  const retry = fixture();
  assert.equal(q.repairUnreadableFields(retry, measure, refresh).accepted, 3);
});

test("Early source rejection preserves complete shape decisions, including cleanup and accepted proposals", () => {
  const fs = require("node:fs"),
    vm = require("node:vm"),
    module = { exports: {} },
    source = fs.readFileSync(
      require.resolve("../src/engine/paintability.js"),
      "utf8",
    );
  assert(source.includes("!sourceAccount.previewMap(cm, edits).admissible &&"));
  vm.runInNewContext(
    source.replace(
      "!sourceAccount.previewMap(cm, edits).admissible &&",
      "false &&",
    ),
    { module, require: () => P },
  );
  const reference = module.exports;
  for (const sourcePaint of [0, 1])
    for (const saturated of [false, true]) {
      const r = fixture();
      r.originalCM = r.cm.slice();
      r.sourceRGB = new Uint8Array(r.cm.length * 3);
      for (let p = 0; p < r.cm.length; p++)
        r.sourceRGB.set(r.pal[sourcePaint].c, p * 3);
      if (saturated) {
        for (let p = 0; p < 2000; p++) r.originalCM[p] = 1 - r.originalCM[p];
      }
      const old = structuredClone(r),
        modern = structuredClone(r),
        a = reference.repairUnreadableFields(old, measure, refresh, () => {}, {
          maxTrials: 10000,
        }),
        b = Q.repairUnreadableFields(modern, measure, refresh, () => {}, {
          maxTrials: 10000,
        });
      assert.equal(b.accepted, a.accepted);
      assert.deepEqual(modern.cm, old.cm);
      assert.deepEqual(modern.labels, old.labels);
      assert.equal(
        Q.diagnose(modern).blockingTotal,
        reference.diagnose(old).blockingTotal,
      );
    }
});
