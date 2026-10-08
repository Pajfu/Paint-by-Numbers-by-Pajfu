const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
test("Pixel threshold keeps a 16-pixel hair strand, removes 15, and does not freeze sub-mm automatic eyebrow fragments", () => {
  const W = 40,
    H = 20,
    pal = [
      [240, 220, 200],
      [30, 20, 10],
    ].map((c) => ({ c, l: P.lab(c) }));
  for (const length of [15, 16]) {
    const cm = new Uint8Array(W * H);
    for (let x = 5; x < 5 + length; x++) cm[10 * W + x] = 1;
    P.reduce(cm, W, H, pal, { px: 40, minFacetPixels: 16, maxFacets: 100000 });
    assert.equal(cm.filter((c) => c === 1).length, length === 16 ? 16 : 0);
  }
  const cm = new Uint8Array(W * H),
    pri = new Uint8Array(W * H);
  for (let x = 5; x < 15; x++) {
    cm[10 * W + x] = 1;
    pri[10 * W + x] = 8;
  }
  P.reduce(cm, W, H, pal, {
    px: 40,
    minFacetPixels: 16,
    maxFacets: 100000,
    pri,
  });
  assert.equal(cm.filter((c) => c === 1).length, 0);
});
test("Animal coordinates use independent extents", () => {
  assert.equal(P.sampleCoordinate(150, 1, 200), 150);
  assert.equal(P.sampleCoordinate(150, 1, 100), 99);
  assert.equal(P.sampleCoordinate(-2, 1, 100), 0);
});
test("Palette cache includes actual values", () => {
  assert.notEqual(
    P.paletteKey([{ c: [100, 110, 120], on: true }]),
    P.paletteKey([{ c: [200, 210, 220], on: true }]),
  );
});
test("Excluded colors never survive, including single-color images", () => {
  const d = new Uint8Array(400);
  for (let i = 0; i < 100; i++) d.set([128, 128, 128, 255], i * 4);
  assert.throws(
    () => P.quantize(d, 10, 10, { colors: 6, excluded: ["#808080"] }),
    /Wykluczenia/,
  );
  assert.equal(P.quantize(d, 10, 10, { colors: 6 }).pal.length, 1);
});
test("LAB roundtrip", () => {
  for (const c of [
    [0, 0, 0],
    [255, 255, 255],
    [198, 51, 91],
    [34, 155, 76],
  ])
    P.rgb(P.lab(c)).forEach((v, i) => assert.ok(Math.abs(v - c[i]) <= 1));
});
test("Deterministic processing and fixed palette membership", () => {
  const rng = P.random(8),
    d = Uint8Array.from({ length: 20 * 20 * 4 }, () => rng() * 255);
  const pal = [
    [0, 0, 0],
    [255, 255, 255],
    [255, 0, 0],
  ].map((c) => ({ c }));
  const o = { seed: 42, colors: 2, palette: pal, px: 2 };
  const a = P.process(d, 20, 20, o),
    b = P.process(d, 20, 20, o);
  assert.deepEqual(a.cm, b.cm);
  assert.deepEqual(a.pal, b.pal);
  for (const p of a.pal) assert.ok(pal.some((x) => x.c.join() === p.c.join()));
});
test("Shared boundaries cover all pixels and preserve holes and junctions", () => {
  const maps = [
    { W: 3, H: 3, m: [0, 0, 0, 0, 1, 0, 0, 0, 0] },
    { W: 2, H: 2, m: [0, 1, 1, 0] },
    { W: 3, H: 3, m: [0, 0, 1, 0, 2, 1, 2, 2, 1] },
  ];
  for (let seed = 0; seed < 20; seed++) {
    const r = P.random(seed);
    maps.push({
      W: 12,
      H: 10,
      m: Array.from({ length: 120 }, () => Math.floor(r() * 3)),
    });
  }
  for (const { W, H, m } of maps) {
    const cm = Uint8Array.from(m),
      a = P.facets(cm, W, H),
      g = P.geometry(a, W, H, 0.45);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const matches = g.paths
          .map((p, i) => (P.inside(p, x + 0.5, y + 0.5) ? i : -1))
          .filter((i) => i >= 0);
        assert.deepEqual(matches, [a.id[y * W + x]]);
      }
    for (const f of a.fields)
      for (const [n, l] of f.neighbors)
        assert.equal(a.fields[n].neighbors.get(f.id), l);
  }
});
test("Number cannot cross holes or escape narrow fields", () => {
  const a = P.facets(Uint8Array.from([0, 0, 0, 0, 1, 0, 0, 0, 0]), 3, 3),
    g = P.geometry(a, 3, 3);
  assert.equal(P.labelFits(g.paths[0], 1.5, 1.5, 2, 2, 0), false);
  assert.equal(P.labelFits(g.paths[1], 1.5, 1.5, 0.3, 0.3, 0), true);
  assert.equal(P.labelFits(g.paths[1], 1.5, 1.5, 3, 1, 0), false);
});
test("Protected line survives strip cleanup and reduction", () => {
  const cm = Uint8Array.from([0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]),
    protect = Uint8Array.from(cm),
    pal = [
      [255, 255, 255],
      [0, 0, 0],
    ].map((c) => ({ c, l: P.lab(c) }));
  P.cleanStrips(cm, 5, 3, null, protect);
  P.reduce(cm, 5, 3, pal, { protect, px: 10, detail: 1 });
  assert.equal(cm[7], 1);
});
test("Stable numbers survive palette disappearance", () => {
  const p = [
      [0, 0, 0],
      [200, 200, 200],
    ].map((c) => ({ id: P.hex(c), l: P.lab(c) })),
    n = P.stableNumbers(p);
  assert.equal(P.stableNumbers([p[0]], n)[p[0].id], n[p[0].id]);
});
test("Hundreds of tiny islands sharing one neighbor are all reduced", () => {
  const W = 80,
    H = 80,
    cm = new Uint8Array(W * H);
  for (let y = 2; y < H - 2; y += 3)
    for (let x = 2; x < W - 2; x += 3) cm[y * W + x] = 1;
  const pal = [
    [255, 255, 255],
    [0, 0, 0],
  ].map((c) => ({ c, l: P.lab(c) }));
  P.reduce(cm, W, H, pal, { px: 10, detail: 3, maxFacets: 200 });
  assert.equal(P.facets(cm, W, H).n, 1);
});
test("An empty fixed palette is an error, not implicit free mode", () => {
  assert.throws(
    () => P.quantize(new Uint8Array(16), 2, 2, { palette: [] }),
    /Brak/,
  );
});

test("Duplicate landmark boxes are suppressed without merging nearby people", () => {
  const fs = require("fs"),
    vm = require("vm");
  const text = fs.readFileSync(
    require("path").join(__dirname, "../src/detection/features.js"),
    "utf8",
  );
  const fn = vm.runInNewContext(
    "(" +
      text.slice(
        text.indexOf("function sameFaceBox"),
        text.indexOf("function pickHead"),
      ) +
      ")",
  );
  assert.equal(
    fn({ x: 0, y: 0, w: 100, h: 100 }, { x: 5, y: 5, w: 100, h: 100 }),
    true,
  );
  assert.equal(
    fn({ x: 0, y: 0, w: 100, h: 100 }, { x: 70, y: 0, w: 100, h: 100 }),
    false,
  );
  assert.equal(
    fn({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 0, h: 0 }),
    false,
  );
});

test("Brush assessment distinguishes a thin field from the edge of a wide field", () => {
  const W = 60,
    H = 60,
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) cm[y * W + 30] = 1;
  const a = P.facets(cm, W, H),
    q = P.quality(a, [], 30, 1);
  assert.ok(q.widthMetricReliable);
  assert.ok(
    q.brushInaccessibleFraction >= 1 / 60 && q.brushInaccessibleFraction < 0.15,
  );
  assert.equal(P.quality(a, [], 10, 0.2).brushInaccessibleFraction, null);
  assert.equal(P.quality(a, [], 10, 1).brushSamplingScale, 2);
});

test("Simplified shared segments have no proper crossings at dense junctions", () => {
  const W = 24,
    H = 24,
    rand = P.random(917),
    cm = Uint8Array.from({ length: W * H }, () => Math.floor(rand() * 4));
  const g = P.geometry(P.facets(cm, W, H), W, H, 5),
    segments = g.chains.flatMap((c) =>
      c.points.slice(1).map((p, i) => [c.points[i], p]),
    );
  const orient = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < segments.length; i++)
    for (let j = i + 1; j < segments.length; j++) {
      const [a, b] = segments[i],
        [c, d] = segments[j];
      assert.ok(
        !(
          orient(a, b, c) * orient(a, b, d) < -1e-8 &&
          orient(c, d, a) * orient(c, d, b) < -1e-8
        ),
      );
    }
});
