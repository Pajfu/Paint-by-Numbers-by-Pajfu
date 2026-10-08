const test = require("node:test"),
  assert = require("node:assert/strict");
const P = require("../src/engine/core.js");
const pal = [50, 54, 58, 20].map((v) => ({ l: [v, 0, 0], c: [v, v, v] }));
test("Incremental union area and perimeter equal fresh geometry after every merge", () => {
  const W = 30,
    H = 25,
    cm = new Uint8Array(W * H);
  for (let y = 3; y < 22; y++)
    for (let x = 3; x < 27; x++) cm[y * W + x] = (x * 13 + y * 7) % 3;
  let calls = 0;
  P.microfieldCleanup(cm, W, H, pal, {
    px: 20,
    onMicroMerge: ({ seed, area, perimeter }) => {
      const a = P.facets(cm, W, H),
        f = a.fields[a.id[seed]];
      assert.equal(area, f.area);
      assert.equal(perimeter, f.perimeter);
      calls++;
    },
  });
  assert.ok(calls > 50);
});
test("Local brush and area warnings do not become export blockers", () => {
  const Q = require("../src/engine/paintability.js");
  const a = P.facets(new Uint8Array(100), 10, 10);
  const r = {
    a,
    W: 10,
    H: 10,
    px: 10,
    brushMm: 1,
    quality: {
      widthMetricReliable: true,
      fields: [
        {
          id: 0,
          belowMinArea: true,
          unresolvedLabel: false,
          maxInscribedDiameterMm: 3,
          brushInaccessibleFraction: 0.2,
        },
      ],
    },
  };
  const d = Q.diagnose(r);
  assert.equal(d.total, 1);
  assert.equal(d.blockingTotal, 0);
  assert.equal(d.warningOnlyTotal, 1);
  r.quality.fields[0].unresolvedLabel = true;
  assert.equal(Q.diagnose(r).blockingTotal, 1);
});
test("Area-only 1x20 strand is removed by upstream geometry cleanup", () => {
  const cm = new Uint8Array(40 * 30);
  for (let y = 5; y < 25; y++) cm[y * 40 + 20] = 1;
  const old = cm.slice();
  P.reduce(old, 40, 30, pal, { px: 20, minFacetPixels: 16, maxFacets: 100000 });
  assert.equal(P.facets(old, 40, 30).n, 2);
  const r = P.microfieldCleanup(cm, 40, 30, pal, { px: 20 });
  assert.equal(P.facets(cm, 40, 30).n, 1);
  assert.equal(r.pixelsChanged, 20);
});
test("Semantic shade islands merge inside a pupil while iris and sclera remain", () => {
  const W = 40,
    H = 40,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let y = 8; y < 32; y++)
    for (let x = 8; x < 32; x++) {
      cm[y * W + x] = 2;
      pri[y * W + x] = 7;
    }
  for (let y = 14; y < 26; y++)
    for (let x = 14; x < 26; x++) {
      cm[y * W + x] = 1;
      pri[y * W + x] = 9;
    }
  cm[20 * W + 20] = 0;
  P.microfieldCleanup(cm, W, H, pal, { px: 20, pri });
  assert.equal(cm[20 * W + 20], 1);
  assert.equal(cm[10 * W + 10], 2);
  assert.equal(cm[0], 0);
  assert.equal(P.facets(cm, W, H).n, 3);
});
test("Manual protection locks the entire connected field, not only one pixel", () => {
  const cm = new Uint8Array(20 * 20),
    protect = new Uint8Array(cm.length);
  cm[210] = cm[211] = 1;
  protect[210] = 1;
  const before = cm.slice();
  P.semanticNoiseCleanup(cm, 20, 20, pal, { protect });
  P.microfieldCleanup(cm, 20, 20, pal, { px: 20, protect });
  assert.deepEqual(cm, before);
});
test("Compact soft-small field survives 2.75 mm2 cleanup", () => {
  const cm = new Uint8Array(20 * 20);
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) cm[y * 20 + x] = 1;
  const before = cm.slice();
  P.microfieldCleanup(cm, 20, 20, pal, { px: 20 });
  assert.deepEqual(cm, before); // 4 mm2, not automatically removed at 6.45
});
test("High-contrast automatic speck never survives as an unpaintable singleton", () => {
  const cm = new Uint8Array(20 * 20),
    pri = new Uint8Array(cm.length);
  cm[210] = 3;
  pri[210] = 9;
  const r = P.microfieldCleanup(cm, 20, 20, pal, {
    px: 20,
    pri,
    resolveHardMicrofields: true,
  });
  assert.notEqual(cm[210], 3);
  assert.equal(r.remainingHardMicrofields, 0);
});
test("Smallest-first cleanup is deterministic and original color anchor bounds drift", () => {
  const cm = new Uint8Array(20 * 20);
  cm[210] = 1;
  cm[211] = 2;
  cm[212] = 3;
  const original = cm.slice(),
    copy = cm.slice();
  const a = P.microfieldCleanup(cm, 20, 20, pal, {
    px: 20,
    originalCM: original,
  });
  const b = P.microfieldCleanup(copy, 20, 20, pal, {
    px: 20,
    originalCM: original,
  });
  assert.deepEqual(cm, copy);
  assert.deepEqual(a, b);
  for (let i = 0; i < cm.length; i++)
    assert.ok(Math.sqrt(P.delta2(pal[cm[i]].l, pal[original[i]].l)) <= 32);
});
