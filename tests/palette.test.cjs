const test = require("node:test"),
  assert = require("node:assert/strict"),
  { parse } = require("../scripts/import-palette.cjs"),
  P = require("../src/engine/core.js"),
  palette = require("../palettes/default.json");
test("default 150 paints are independently reproducible and cover neutral/dark/light colors", () => {
  assert.deepEqual(
    require("../scripts/generate-default-palette.cjs").generate(),
    palette,
  );
  assert.equal(palette.colors.length, 150);
  assert.equal(new Set(palette.colors.map((p) => p.id)).size, 150);
  assert(palette.colors.some((p) => p.c.every((v) => v === 12)));
  assert(palette.colors.some((p) => p.c.every((v) => v === 255)));
  assert(
    palette.colors.every(
      (p) =>
        p.c.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) && p.on,
    ),
  );
});
test("RGB importer validates RGB and preserves duplicate source rows", () => {
  const p = parse("21,125,75\n 26,28,26\n21,125,75\n");
  assert.equal(p.colors.length, 2);
  assert.deepEqual(p.colors[0].sourceRows, [1, 3]);
  assert.equal(p.colors[0].code, "");
  assert.throws(() => parse("256,0,0"), /255/);
  assert.throws(() => parse("-1,0,0"), /Invalid/);
  assert.throws(() => parse(""), /Empty/);
  assert.equal(palette.colors.length, 150);
  assert.equal(new Set(palette.colors.map((p) => p.c.join(","))).size, 150);
});
test("Final field recoloring improves color without erasing protected detail boundaries", () => {
  const paints = [
      [255, 255, 255],
      [0, 0, 0],
    ].map((c) => ({ c, l: P.lab(c) })),
    L = new Float32Array(9),
    cm = Uint8Array.from([1, 0, 0]);
  P.refineFieldColors(cm, 3, 1, paints, L, {
    pri: Uint8Array.from([14, 0, 0]),
  });
  assert.deepEqual([...cm], [1, 0, 0]);
  const result = P.refineFieldColors(cm, 3, 1, paints, L);
  assert.ok(result.colorErrorGain > 0);
  assert.deepEqual([...cm], [1, 1, 1]);
  const locked = Uint8Array.from([0, 0, 0]);
  P.refineFieldColors(locked, 3, 1, paints, L, {
    protect: Uint8Array.from([1, 0, 0]),
  });
  assert.deepEqual([...locked], [0, 0, 0]);
});
