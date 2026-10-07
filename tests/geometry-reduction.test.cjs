const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const pal = [10, 50, 55, 85, 90, 25, 28].map((L) => ({
  c: P.rgb([L, 0, 0]),
  l: [L, 0, 0],
}));
const options = { px: 20, brushMm: 2, minAreaMm2: 2, maxFacets: 10000 };
function eye() {
  const W = 48,
    H = 32,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let y = 4; y < 28; y++)
    for (let x = 4; x < 44; x++) {
      const i = y * W + x;
      cm[i] = 3;
      pri[i] = 7;
    }
  for (let y = 8; y < 24; y++)
    for (let x = 16; x < 32; x++) {
      const i = y * W + x;
      cm[i] = 1;
      pri[i] = 12;
    }
  for (let y = 12; y < 20; y++)
    for (let x = 20; x < 28; x++) {
      const i = y * W + x;
      cm[i] = 5;
      pri[i] = 15;
    }
  cm[6 * W + 8] = 4;
  cm[10 * W + 18] = 2;
  cm[15 * W + 23] = 6;
  return { W, H, cm, pri };
}
function boundaries(before, after, pri, W) {
  for (let i = 0; i < before.length; i++)
    for (const j of [
      i % W < W - 1 ? i + 1 : -1,
      i + W < before.length ? i + W : -1,
    ])
      if (j >= 0 && pri[i] !== pri[j] && before[i] !== before[j])
        assert.notEqual(after[i], after[j]);
}
test("Geometry reducer simplifies internal eye shades but preserves pupil, iris, sclera and outline", () => {
  const { W, H, cm, pri } = eye(),
    before = cm.slice();
  const result = P.reduce(cm, W, H, pal, { ...options, pri });
  assert.ok(result.merged >= 3);
  assert.equal(cm[6 * W + 8], 3);
  assert.equal(cm[10 * W + 18], 1);
  assert.equal(cm[15 * W + 23], 5);
  for (const p of [7, 12, 15]) assert.ok(cm.some((c, i) => pri[i] === p));
  boundaries(before, cm, pri, W);
  assert.equal(
    P.facets(cm, W, H, pri).fields.filter((f) => f.area === 1).length,
    0,
  );
});
test("Semantic tail improves whole-field accessibility and every accepted metric matches fresh full measurement", () => {
  const W = 70,
    H = 40,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let y = 3; y < 37; y++)
    for (let x = 3; x < 67; x++) {
      cm[y * W + x] = 2;
      pri[y * W + x] = 8;
    }
  for (let y = 10; y < 30; y++) for (let x = 8; x < 28; x++) cm[y * W + x] = 1;
  for (let x = 28; x < 62; x++) cm[20 * W + x] = 1;
  const before = cm.slice(),
    a = P.facets(cm, W, H, pri),
    q = P.quality(a, [], 20, 2),
    seed = 15 * W + 10;
  assert.ok(q.fields[a.id[seed]].brushInaccessibleFraction > 0.05);
  let checked = 0;
  const r = P.reduce(cm, W, H, pal, {
    ...options,
    pri,
    maxInaccessibleFraction: 0.04,
    onMerge: (event) => {
      checked++;
      const current = P.facets(cm, W, H, pri),
        targetSeed = a.od[a.off[event.target]],
        m = P.quality(current, [], 20, 2, { minAreaMm2: 2 }).fields[
          current.id[targetSeed]
        ];
      for (const key of [
        "areaMm2",
        "perimeterMm",
        "brushInaccessibleFraction",
        "compactness",
      ])
        assert.ok(Math.abs(event.metric[key] - m[key]) < 1e-6, key);
      assert.ok(event.inaccessibleGain >= -1e-7);
      assert.equal(
        event.metric.maxInscribedDiameterMm,
        null,
        "Unused radius is invalidated, not retained from an old shape",
      );
    },
  });
  assert.ok(r.merged > 0);
  assert.ok(checked > 0);
  const b = P.facets(cm, W, H, pri),
    after = P.quality(b, [], 20, 2);
  assert.ok(
    after.fields[b.id[seed]].brushInaccessibleFraction <
      q.fields[a.id[seed]].brushInaccessibleFraction,
  );
  boundaries(before, cm, pri, W);
});
test("Manual field lock takes precedence over safe semantic simplification", () => {
  const { W, H, cm, pri } = eye(),
    protect = new Uint8Array(cm.length);
  protect[10 * W + 18] = 1;
  P.reduce(cm, W, H, pal, { ...options, pri, protect });
  assert.equal(cm[10 * W + 18], 2);
  assert.equal(cm[15 * W + 23], 5);
});
test("Geometry semantic simplification checks original colors across repeated merges", () => {
  const W = 20,
    H = 20,
    cm = new Uint8Array(W * H).fill(1),
    pri = new Uint8Array(W * H).fill(8);
  const colors = [90, 70, 50].map((L) => ({
    c: P.rgb([L, 0, 0]),
    l: [L, 0, 0],
  }));
  cm[210] = 0;
  const originalCM = cm.slice();
  P.reduce(cm, W, H, colors, { ...options, pri, originalCM });
  assert.equal(cm[210], 1);
  cm[211] = 2;
  P.reduce(cm, W, H, colors, { ...options, pri, originalCM, maxFacets: 1 });
  assert.notEqual(cm[210], 2);
  for (let i = 0; i < cm.length; i++)
    assert.ok(
      Math.sqrt(P.delta2(colors[cm[i]].l, colors[originalCM[i]].l)) <= 24,
    );
});
test("Physical reducer reports unavoidable semantic conflicts rather than erasing an entire feature", () => {
  const { W, H, cm, pri } = eye(),
    before = cm.slice();
  const r = P.reduce(cm, W, H, pal, { ...options, pri, maxFacets: 1 });
  assert.ok(r.overBudget > 0);
  assert.ok(r.mergeRejections.semantic > 0);
  boundaries(before, cm, pri, W);
});

test("Incremental opening and perimeter agree with full recomputation after irregular multi-neighbor merges", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const px = seed <= 5 ? 20 : 1024 / 65,
      brushMm = seed <= 5 ? 2 : 1;
    const W = 55,
      H = 44,
      cm = new Uint8Array(W * H),
      pri = new Uint8Array(W * H).fill(8),
      rng = P.random(seed);
    const colors = [50, 55, 60].map((L) => ({
      c: P.rgb([L, 0, 0]),
      l: [L, 0, 0],
    }));
    for (let y = 2; y < H - 2; y++)
      for (let x = 2; x < W - 2; x++) cm[y * W + x] = Math.floor(rng() * 3);
    const initial = P.facets(cm, W, H, pri);
    let checked = 0;
    P.reduce(cm, W, H, colors, {
      ...options,
      px,
      brushMm,
      pri,
      maxFacets: 8,
      onMerge: (e) => {
        const a = P.facets(cm, W, H, pri),
          q = P.quality(a, [], px, brushMm),
          id = a.id[initial.od[initial.off[e.target]]],
          m = q.fields[id];
        for (const k of [
          "areaMm2",
          "perimeterMm",
          "compactness",
          "inaccessibleAreaMm2",
        ])
          assert.ok(
            Math.abs(m[k] - e.metric[k]) < 1e-6,
            `${seed}: ${k}, full=${m[k]}, incremental=${e.metric[k]}`,
          );
        checked++;
      },
    });
    assert.ok(checked > 10);
  }
});
