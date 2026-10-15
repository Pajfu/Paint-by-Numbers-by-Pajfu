const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (t, f) => ({ width: t.length * f * 0.7, height: f });
test("Non-integer brush radius does not flag straight rectangle edges", () => {
  const cm = new Uint8Array(80 * 80);
  for (let y = 10; y < 70; y++)
    for (let x = 10; x < 70; x++) cm[y * 80 + x] = 1;
  const a = P.facets(cm, 80, 80);
  for (const px of [20.2, 29.8, 37.2, 39.8]) {
    const f = P.quality(a, [], px, 1).fields.find(
      (f) => a.fields[f.id].color === 1,
    );
    assert.ok(
      f.brushInaccessibleFraction < 0.005,
      "only corner cells may remain: " + px,
    );
  }
});
function fixture() {
  const W = 40,
    H = 40,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let y = 15; y < 17; y++) for (let x = 15; x < 17; x++) cm[y * W + x] = 1;
  return {
    W,
    H,
    cm,
    pri,
    px: 20,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
    pal: [
      { c: [120, 120, 120], l: [50, 0, 0] },
      { c: [125, 125, 125], l: [52, 0, 0] },
    ],
    num: { 0: 12, 1: 23 },
  };
}
function assess(r) {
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
  r.quality.paintabilityBudget = { minAreaMm2: 6.45, targetFacets: 1 };
  return Q.diagnose(r);
}
test("Local repair resolves actual glyph and brush failures, not a field quota", () => {
  const r = fixture();
  r.repairReferenceCM = r.cm.slice();
  const before = assess(r);
  assert.equal(before.total, 1);
  assert.equal(before.counts.unresolvedLabel, 1);
  const result = Q.repairBatch(r, measure);
  assert.equal(result.accepted.length, 1);
  assert.equal(assess(r).total, 0);
  assert.equal(r.a.n, 1);
  assert.ok(result.accepted[0].geometryGain.unresolvedLabels > 0);
  assert.ok(result.accepted[0].fidelityCost > 0);
  const s = fixture();
  for (let y = 0; y < 40; y++)
    for (let x = 20; x < 40; x++) s.cm[y * 40 + x] = 1;
  for (let y = 15; y < 17; y++)
    for (let x = 15; x < 17; x++) s.cm[y * 40 + x] = 0;
  assert.equal(assess(s).total, 0);
  assert.equal(Q.repairBatch(s, measure).accepted.length, 0);
  assert.equal(s.a.n, 2, "good fields survive a target of one");
});
test("Manual component is locked; an unsupported automatic shade can merge", () => {
  for (const manual of [false, true]) {
    const r = fixture();
    r.protect = new Uint8Array(r.cm.length);
    for (let i = 0; i < r.cm.length; i++)
      if (r.cm[i]) {
        r.pri[i] = 12;
        if (manual) r.protect[i] = 1;
      }
    const before = r.cm.slice();
    assess(r);
    const step = Q.repairBatch(r, measure);
    assert.equal(step.accepted.length, manual ? 0 : 1);
    if (!manual) {
      assert.equal(assess(r).blockingTotal, 0);
      continue;
    }
    assert.deepEqual(r.cm, before);
    const d = Q.diagnose(r, step.blocked);
    assert.equal(d.total, 1);
    assert.equal(
      d.counts[manual ? "manualProtectionConflict" : "semanticConflict"],
      1,
    );
  }
});
test("High contrast micro-island is not erased for a fake zero", () => {
  const r = fixture();
  r.pal[0].l = [10, 0, 0];
  r.pal[1].l = [90, 0, 0];
  assess(r);
  const result = Q.repairBatch(r, measure);
  assert.equal(result.accepted.length, 0);
  assert.equal(Q.diagnose(r, result.blocked).counts.noSafeMerge, 1);
});
test("Candidate glyph fit retains real multi-color junctions and matches full export", () => {
  const random = P.random(91);
  for (let trial = 0; trial < 12; trial++) {
    const r = fixture();
    r.W = 48;
    r.H = 40;
    r.cm = new Uint8Array(r.W * r.H);
    r.pri = new Uint8Array(r.cm.length);
    r.pal.push({ c: [130, 130, 130], l: [54, 0, 0] });
    r.num[2] = 30;
    r.toleranceMm = 0.25;
    for (let y = 0; y < r.H; y += 4)
      for (let x = 0; x < r.W; x += 4) {
        const c = Math.floor(random() * 3);
        for (let yy = y; yy < Math.min(r.H, y + 4); yy++)
          for (let xx = x; xx < x + 4; xx++) r.cm[yy * r.W + xx] = c;
      }
    assess(r);
    const f = r.a.fields.find((f) => f.neighbors.size),
      color = r.a.fields[[...f.neighbors.keys()][0]].color,
      ids = [
        f.id,
        ...[...f.neighbors.keys()].filter(
          (id) => r.a.fields[id].color === color,
        ),
      ],
      candidate = Q.unionQuality(r, ids, color, measure),
      seed = r.a.pos[f.id];
    for (let j = r.a.off[f.id]; j < r.a.off[f.id + 1]; j++)
      r.cm[r.a.od[j]] = color;
    r.a = P.facets(r.cm, r.W, r.H, r.pri);
    r.geometry = P.geometry(r.a, r.W, r.H, (r.toleranceMm * r.px) / 10);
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
    const actual = P.quality(r.a, r.labels, r.px, 1, { minAreaMm2: 6.45 })
      .fields[r.a.id[seed]];
    assert.equal(candidate.unresolvedLabel, actual.unresolvedLabel);
    assert.equal(candidate.areaMm2, actual.areaMm2);
    assert.ok(
      Math.abs(
        candidate.brushInaccessibleFraction - actual.brushInaccessibleFraction,
      ) < 1e-8,
    );
  }
});
test("A terminal tip can be shortened without merging the important body", () => {
  const r = fixture();
  r.W = 200;
  r.H = 40;
  r.cm = new Uint8Array(8000);
  r.pri = new Uint8Array(8000);
  r.px = 20;
  for (let y = 10; y < 30; y++)
    for (let x = 5; x < 25; x++) r.cm[y * 200 + x] = 1;
  for (let x = 25; x < 190; x++) r.cm[20 * 200 + x] = 1;
  r.repairReferenceCM = r.cm.slice();
  assess(r);
  const initial = Q.diagnose(r);
  assert.ok(initial.counts.brushInaccessible > 0);
  const step = Q.repairTip(r, assess, {});
  assert.equal(step.accepted.length, 1);
  assert.equal(step.accepted[0].operation, "terminal-tip");
  assert.equal(r.cm[15 * 200 + 15], 1);
  assert.ok(step.accepted[0].geometryGain.inaccessibleAreaMm2 > 0);
  assess(r);
  assert.ok(
    Q.diagnose(r).counts.unresolvedLabel <= initial.counts.unresolvedLabel,
  );
  r.protect = new Uint8Array(r.cm.length);
  r.protect[0] = 1; // entire background component locked
  assert.equal(Q.repairTip(r, assess, {}).accepted.length, 0);
});
test("A long narrow tail is reported even when its fraction of a large field is tiny", () => {
  const r = fixture();
  r.W = 160;
  r.H = 140;
  r.cm = new Uint8Array(r.W * r.H);
  r.pri = null;
  for (let y = 10; y < 120; y++)
    for (let x = 10; x < 120; x++) r.cm[y * r.W + x] = 1;
  for (let x = 120; x < 150; x++) r.cm[60 * r.W + x] = 1;
  assess(r);
  const body = r.a.id[50 * r.W + 50];
  assert.ok(r.quality.fields[body].brushInaccessibleFraction < 0.15);
  assert.ok(Q.diagnose(r).fields[body].reasons.includes("thinTail"));
});
test("1024 and 2000 raster sampling agree for a physically identical narrow tail", () => {
  const metrics = [];
  for (const H of [1024, 2000]) {
    const px = H / 65,
      W = Math.round(4 * px),
      cm = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const xx = ((x + 0.5) / px) * 10,
          yy = ((y + 0.5) / px) * 10;
        if (
          (xx > 5 && xx < 20 && yy > 310 && yy < 330) ||
          (xx > 12 && xx < 12.7 && yy > 330 && yy < 345)
        )
          cm[y * W + x] = 1;
      }
    const a = P.facets(cm, W, H),
      q = P.quality(a, [], px, 1),
      f = q.fields.find((f) => a.fields[f.id].color === 1);
    assert.equal(q.widthMetricReliable, true);
    metrics.push(f.brushInaccessibleFraction);
  }
  assert.ok(Math.abs(metrics[0] - metrics[1]) < 0.035, JSON.stringify(metrics));
});

test("Large curved field with enough area is repaired for actual glyph fit", () => {
  const r = fixture();
  r.W = 100;
  r.H = 100;
  r.cm = new Uint8Array(10000);
  r.pri = new Uint8Array(10000);
  for (let y = 25; y < 75; y++)
    for (let x = 25; x < 75; x++)
      if (x < 27 || x >= 73 || y < 27 || y >= 73) r.cm[y * 100 + x] = 1;
  assess(r);
  const id = r.a.fields.find((f) => f.color === 1).id;
  assert.ok(r.quality.fields[id].areaMm2 > 6.45);
  assert.ok(r.labels[id].unresolved);
  const step = Q.repairBatch(r, measure);
  assert.equal(step.accepted.length, 1);
  assess(r);
  assert.equal(Q.diagnose(r).blockingTotal, 0);
  assert.ok(step.accepted[0].labelFitMarginAfter >= 0);
});
test("A readable compact merge may retain a soft area warning", () => {
  const r = fixture();
  r.px = 20;
  r.num = { 0: 1, 1: 2, 2: 3 };
  r.pal.push({ c: [123, 123, 123], l: [51, 0, 0] });
  r.cm.fill(0);
  r.pal[0].l = [0, 0, 0];
  for (let y = 15; y < 20; y++) {
    r.cm[y * 40 + 15] = 1;
    for (let x = 16; x < 20; x++) r.cm[y * 40 + x] = 2;
  }
  assess(r);
  const id = r.a.fields.find((f) => f.color === 1).id,
    target = r.a.fields.find((f) => f.color === 2).id;
  const e = Q.evaluateLocalMerge(r, [id, target], 2, measure, 2, 0);
  assert.equal(e.after.belowMinArea, true);
  assert.equal(e.after.unresolvedLabel, false);
  assert.equal(e.admissible, true);
});
test("The only distinct pupil survives while an internal shade can merge", () => {
  const r = fixture();
  r.cm.fill(0);
  r.pri.fill(0);
  r.pal.push({ c: [122, 122, 122], l: [51, 0, 0] });
  r.num[2] = 3;
  for (let y = 10; y < 25; y++)
    for (let x = 10; x < 25; x++) {
      r.cm[y * 40 + x] = 1;
      r.pri[y * 40 + x] = 12;
    }
  for (let y = 15; y < 19; y++)
    for (let x = 15; x < 19; x++) {
      r.cm[y * 40 + x] = 2;
      r.pri[y * 40 + x] = 15;
    }
  assess(r);
  const pupil = r.a.fields.find((f) => f.color === 2).id;
  assert.equal(Q.preservesFeature(r, pupil, 1, Q.featureInstances(r)), false);
  r.pal.push({ c: [124, 124, 124], l: [51.5, 0, 0] });
  r.num[3] = 4;
  r.cm[16 * 40 + 16] = 3;
  r.pri[16 * 40 + 16] = 12;
  assess(r);
  const shade = r.a.id[16 * 40 + 16];
  // Dominant pupil still has fifteen pixels of its own color.
  assert.equal(Q.preservesFeature(r, shade, 2, Q.featureInstances(r)), true);
});
test("Full batch validation rejects a new unresolved neighbour", () => {
  const r = fixture();
  assess(r);
  const saved = {
    ...r,
    cm: r.cm.slice(),
    repairState: { pixels: 0, cost: 0, semanticCost: 0 },
  };
  const step = Q.repairBatch(r, measure);
  assert.equal(step.accepted.length, 1);
  const refresh = (c) => {
    assess(c);
    c.quality.fields[0].unresolvedLabel = true;
  };
  const v = Q.validateBatch(r, saved, step, refresh);
  assert.equal(v.accepted.length, 0);
  assert.deepEqual(r.cm, saved.cm);
});
test("Full batch validation rejects a newly introduced singleton", () => {
  const r = fixture();
  assess(r);
  const saved = {
    ...r,
    cm: r.cm.slice(),
    repairState: { pixels: 0, cost: 0, semanticCost: 0 },
  };
  const step = Q.repairBatch(r, measure);
  r.cm[0] = 1;
  const v = Q.validateBatch(r, saved, step, assess);
  assert.equal(v.accepted.length, 0);
  assert.deepEqual(r.cm, saved.cm);
});
test("Positive glyph margin is rewarded at equal visual cost", () => {
  const r = fixture();
  assess(r);
  const id = r.a.fields.find((f) => f.color === 1).id;
  const e = Q.evaluateLocalMerge(r, [id, 0], 0, measure, 8, 0);
  assert.ok(e.labelFitMarginAfter > 1);
  assert.ok(e.labelFitMarginBefore < 0);
  const narrowMeasure = (t, f) => ({ width: 19 * f, height: f });
  const tight = Q.evaluateLocalMerge(r, [id, 0], 0, narrowMeasure, 8, 0);
  assert.ok(e.score < tight.score);
  assert.ok(e.labelFitMarginAfter > tight.labelFitMarginAfter);
});

test("Subpixel glyph placement fits an even-width field without changing its pixels",()=>{
  const r=fixture();r.cm.fill(0);r.num={0:1,1:2};
  for(let y=15;y<20;y++)for(let x=15;x<19;x++)r.cm[y*40+x]=1;
  const before=r.cm.slice();assess(r);const id=r.a.fields.find(f=>f.color===1).id,l=r.labels[id];
  assert.equal(l.unresolved,undefined);assert.deepEqual(r.cm,before);
  assert.ok(Number.isInteger(l.x)||Number.isInteger(l.y));
  assert.ok(P.labelFits(r.geometry.paths[id],l.x,l.y,l.width,l.height,0.15*r.px/10));
});
