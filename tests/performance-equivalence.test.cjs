const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  B = require("../src/engine/contours/brush-opening.cjs");
test("Lazy label ranking exactly preserves native stable sort including shuffled ties and partial consumption", () => {
  const fs = require("node:fs"),
    source = fs
      .readFileSync(require.resolve("../src/engine/core.js"), "utf8")
      .replaceAll("\r\n", "\n"),
    from = source.indexOf("function* rankedLabelPixels("),
    to = source.indexOf("\n  function labels(", from),
    rank = Function("return (" + source.slice(from, to) + ")")();
  for (const n of [0, 1, 255, 256, 511, 4096]) {
    const points = Array.from({ length: n }, (_, i) => (i * 31) % n),
      D = Float32Array.from({ length: n }, (_, i) => (i * 71) % 17);
    for (const exceptional of [false, true]) {
      if (exceptional && n) D[Math.floor(n / 2)] = NaN;
      const expected = points.slice().sort((p, q) => D[q] - D[p]);
      assert.deepEqual([...rank(points.slice(), D)], expected);
      const first = [];
      for (const p of rank(points.slice(), D)) {
        first.push(p);
        if (first.length === 24) break;
      }
      assert.deepEqual(first, expected.slice(0, 24));
    }
  }
});
test("Palette assignment equals exhaustive original distance comparisons, also for RGB-identical but LAB-different pixels", () => {
  for (const free of [false, true]) {
    const W = 48,
      H = 30,
      data = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) =>
        i % 4 === 3
          ? 255
          : ((Math.floor(i / 4) % 23) * 71 + (i % 4) * 97) % 256,
      ),
      L = Float32Array.from({ length: W * H * 3 }, (_, i) =>
        i % 3 === 0 ? i % 100 : ((i * 17) % 200) - 100,
      ),
      options = {
        colors: 8,
        seed: 42,
        pri: Uint8Array.from({ length: W * H }, (_, i) =>
          i % 11 === 0 ? 15 : 0,
        ),
      };
    if (!free)
      options.palette = Array.from({ length: 14 }, (_, i) => ({
        c: [i * 17, 255 - i * 17, i * 11],
      }));
    const q = P.quantize(data, W, H, options, L);
    let error = 0;
    for (let i = 0; i < W * H; i++) {
      const l = L.subarray(i * 3, i * 3 + 3);
      let b = 0;
      for (let j = 1; j < q.pal.length; j++)
        if (P.delta2(l, q.pal[j].l) < P.delta2(l, q.pal[b].l)) b = j;
      assert.equal(q.cm[i], b);
      error += Math.sqrt(P.delta2(l, q.pal[b].l));
    }
    assert.equal(q.error, error / (W * H));
  }
});
test("EDT scratch reuse cannot alias previous outputs or leak seeds across dimensions/cost modes", () => {
  const scratch = {},
    retained = [];
  for (let k = 0; k < 16; k++) {
    const W = 3 + (k % 5),
      H = 4 + (k % 7),
      nearest = k % 2 === 0,
      costs = k % 3 === 0,
      seeds = Float64Array.from({ length: W * H }, (_, i) =>
        costs ? (i % 7 === 0 ? -i : Infinity) : +(i % 9 === k % 9),
      ),
      options = { nearest, costs },
      actual = B.distances(seeds, W, H, options, scratch),
      expected = B.distances(seeds, W, H, options);
    assert.deepEqual(actual, expected);
    retained.push([actual, structuredClone(actual)]);
  }
  for (const [actual, expected] of retained) assert.deepEqual(actual, expected);
});
test("Font measurements are reused within placement but invalidated for the next call", () => {
  const W = 100,
    H = 100,
    cm = new Uint8Array(W * H),
    a = P.facets(cm, W, H),
    g = P.geometry(a, W, H, 0);
  let calls = 0;
  const measure = (text, font) => {
    calls++;
    return { width: font * 0.6, height: font };
  };
  const l = P.labels(a, g, cm, { 0: 6 }, 20, measure, {}, 4.5),
    first = calls;
  assert.ok(first > 0);
  assert.deepEqual(P.labels(a, g, cm, { 0: 6 }, 20, measure, {}, 4.5), l);
  assert.equal(calls, first * 2);
  assert.notDeepEqual(
    P.labels(
      a,
      g,
      cm,
      { 0: 6 },
      20,
      (_t, font) => ({ width: font * 1.3, height: font }),
      {},
      4.5,
    ),
    l,
  );
});
