const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const palette = [
  [220, 170, 80],
  [20, 40, 70],
  [170, 30, 60],
].map((c) => ({ c, on: true, l: P.lab(c) }));
const W = 24,
  H = 24,
  data = new Uint8ClampedArray(W * H * 4);
for (let i = 0; i < W * H; i++)
  data.set([...palette[Math.floor(i / 192)].c, 255], i * 4);
test("Exact RGB exclusions are case independent for all seeds and cannot return after field processing", () => {
  for (const seed of [0, 42, 87])
    for (const px of [10, 20]) {
      const q = P.process(data, W, H, {
        palette,
        colors: 3,
        excluded: ["#DCAA50"],
        seed,
        px,
        detail: 3,
        maxFacets: 100000,
      });
      assert(!q.pal.some((p) => P.hex(p.c) === "#dcaa50"));
      assert(q.cm.every((i) => q.pal[i]));
    }
});
test("Free palette exclusions remove the excluded RGB and near matches; complete exclusion fails honestly", () => {
  const baseline = P.quantize(data, W, H, { colors: 3, seed: 42 }),
    excluded = baseline.pal.map((p) => P.hex(p.c).toUpperCase());
  const q = P.quantize(data, W, H, {
    colors: 3,
    seed: 42,
    excluded: [excluded[0]],
  });
  assert(q.pal.every((p) => P.allowed([p.c], [excluded[0]]).length === 1));
  assert.throws(
    () => P.quantize(data, W, H, { colors: 3, seed: 42, excluded }),
    /Wykluczenia/,
  );
  assert.throws(
    () =>
      P.quantize(data, W, H, {
        palette,
        colors: 3,
        excluded: palette.map((p) => P.hex(p.c).toUpperCase()),
      }),
    /Brak dostępnych/,
  );
});
