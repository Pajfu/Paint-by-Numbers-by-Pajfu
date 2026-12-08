const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const palette = [
  [180, 150, 130],
  [190, 160, 140],
  [20, 20, 20],
].map((c) => ({ c, l: P.lab(c) }));
test("Repeated shade merges cannot drift beyond the original semantic color limit", () => {
  const pal = [90, 70, 50].map((L) => ({ c: P.rgb([L, 0, 0]), l: [L, 0, 0] }));
  const cm = new Uint8Array(25).fill(2),
    pri = new Uint8Array(25).fill(8);
  cm[12] = 1;
  const original = cm.slice();
  original[12] = 0;
  const a = P.facets(cm, 5, 5, pri),
    id = a.id[12];
  const allowed = cm.slice();
  P.mergeUnreadable(allowed, a, pal, [id], null, Infinity, Infinity, pri);
  assert.equal(allowed[12], 2);
  P.mergeUnreadable(cm, a, pal, [id], null, Infinity, Infinity, pri, original);
  assert.equal(cm[12], 1);
});
test("A rotated two-digit number fits a narrow tall field without shrinking below the minimum", () => {
  const cm = new Uint8Array(5 * 20),
    a = P.facets(cm, 5, 20),
    g = P.geometry(a, 5, 20, 0);
  const [l] = P.labels(a, g, cm, { 0: 22 }, 20, (text, font) => ({
    width: text.length * font * 0.7,
    height: font,
  }));
  assert.equal(l.unresolved, undefined);
  assert.equal(l.angle, 90);
  assert.ok(l.font >= (6 / 72) * 2.54 * 20);
  assert.ok(P.labelFits(g.paths[0], l.x, l.y, l.width, l.height, 0.3));
});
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
test("Oblique two-digit labels fit without changing raster or font and respect holes", () => {
  const W = 40,
    H = 40,
    cm = new Uint8Array(W * H);
  for (let y = 5; y < 35; y++)
    for (let x = 5; x < 35; x++) if (Math.abs(x - y) <= 3) cm[y * W + x] = 1;
  // A hole on the principal axis must not be covered by the glyph.
  cm[20 * W + 20] = 0;
  const before = cm.slice(),
    a = P.facets(cm, W, H);
  a.W = W;
  const g = P.geometry(a, W, H, 0),
    px = 20,
    font = (4.5 / 72) * 2.54 * px;
  const ls = P.labels(
    a,
    g,
    cm,
    { 0: 1, 1: 22 },
    px,
    (_, f) => ({ width: 2 * f, height: f }),
    {},
    4.5,
  );
  const id = a.fields.find((f) => f.color === 1).id,
    l = ls[id];
  assert.equal(l.unresolved, undefined);
  assert.ok(Math.abs(l.angle % 90) > 1);
  assert.equal(l.font, font);
  const rad = (l.angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  const loops = g.paths[id].map((ring) =>
    ring.map(([x, y]) => [c * x + s * y, -s * x + c * y]),
  );
  assert.ok(
    P.labelFits(
      loops,
      c * l.x + s * l.y,
      -s * l.x + c * l.y,
      2 * font,
      font,
      (0.15 * px) / 10,
    ),
  );
  assert.ok(l.fitMarginMm >= 0);
  assert.deepEqual(cm, before);
});

test("Initial reduction does not lock isolated automatic singleton detections", () => {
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
    assert.equal(cm[210], 0);
  }
});
test("An unsupported one-pixel eye tag does not freeze an ordinary neighbor", () => {
  const W = 20,
    H = 20,
    cm = new Uint8Array(W * H).fill(2),
    pri = new Uint8Array(W * H);
  cm[210] = 0;
  cm[209] = cm[211] = 1;
  pri[209] = 7;
  P.reduce(cm, W, H, palette, {
    pri,
    px: 16,
    minFacetPixels: 2,
    maxFacets: 100000,
  });
  assert.notEqual(cm[209], 1);
  assert.notEqual(cm[210], 1);
});
