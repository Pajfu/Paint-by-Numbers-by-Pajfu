const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const palette = [
  [180, 150, 130],
  [190, 160, 140],
  [20, 20, 20],
].map((c) => ({ c, l: P.lab(c) }));
test("Similar shades can combine inside one eyebrow without losing its outline or a bright highlight", () => {
  const W = 16,
    H = 12,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let y = 3; y < 9; y++)
    for (let x = 3; x < 13; x++) {
      cm[y * W + x] = 1;
      pri[y * W + x] = 8;
    }
  cm[5 * W + 5] = 0;
  cm[5 * W + 9] = 2;
  const before = cm.slice(),
    a = P.facets(cm, W, H, pri);
  P.mergeUnreadable(
    cm,
    a,
    palette,
    a.fields.filter((f) => f.area < 5).map((f) => f.id),
    null,
    Infinity,
    Infinity,
    pri,
  );
  assert.equal(cm[5 * W + 5], 1);
  assert.equal(cm[5 * W + 9], 2);
  for (let i = 0; i < cm.length; i++)
    for (const j of [
      i % W < W - 1 ? i + 1 : -1,
      i + W < cm.length ? i + W : -1,
    ])
      if (j >= 0 && pri[i] !== pri[j] && before[i] !== before[j])
        assert.notEqual(cm[i], cm[j]);
});
test("Readability merging preserves semantic and manual masks, and rejects strong contrast", () => {
  const W = 30,
    H = 20,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H),
    protect = new Uint8Array(W * H);
  for (const [x, priority] of [
    [3, 7],
    [8, 8],
    [13, 12],
    [18, 15],
  ]) {
    cm[10 * W + x] = 1;
    pri[10 * W + x] = priority;
  }
  cm[5 * W + 5] = 1;
  protect[5 * W + 5] = 1;
  cm[5 * W + 10] = 2;
  cm[5 * W + 15] = 1;
  const before = cm.slice();
  for (let pass = 0; pass < 5; pass++) {
    const a = P.facets(cm, W, H, pri);
    P.mergeUnreadable(
      cm,
      a,
      palette,
      a.fields.filter((f) => f.area < 10).map((f) => f.id),
      protect,
      24,
    );
  }
  for (let i = 0; i < cm.length; i++)
    if (pri[i] || protect[i]) assert.equal(cm[i], before[i]);
  assert.equal(
    cm[5 * W + 10],
    2,
    "High contrast detail must not be sacrificed",
  );
  assert.equal(cm[5 * W + 15], 0, "Low contrast ordinary speck can merge");
});
test("Initial reduction also preserves eye white, iris, pupil and eyebrow pixels", () => {
  for (const priority of [7, 8, 12, 15]) {
    const cm = new Uint8Array(400),
      pri = new Uint8Array(400);
    cm[210] = 1;
    pri[210] = priority;
    P.reduce(cm, 20, 20, palette, {
      pri,
      px: 16,
      minFacetPixels: 16,
      maxFacets: 100000,
    });
    assert.equal(cm[210], 1);
  }
});
