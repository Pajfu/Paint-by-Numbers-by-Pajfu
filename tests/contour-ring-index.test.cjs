const test = require("node:test"),
  assert = require("node:assert/strict");
const { create } = require("../src/engine/contours/contour-ring-index.cjs");
test("Ring y index includes exactly every reference interval, EPS equality and crossings", () => {
  let seed = 12345;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (const n of [3, 63, 64, 512, 4096]) {
    const ring = Array.from({ length: n }, (_, i) => [
      i,
      Math.round(random() * 500) / 10,
    ]);
    ring.push(ring[0]);
    // Horizontal and duplicate endpoints are legal broad-phase inputs.
    ring[1] = [...ring[0]];
    const query = create(ring);
    for (const limit of [1e-9, 0.002 + 1e-9, 0.6]) {
      for (const y of [
        -100,
        100,
        ...Array.from({ length: 50 }, () => random() * 50),
        ring[7 % n][1] - limit,
        ring[7 % n][1] + limit,
      ]) {
        const expected = [];
        for (let i = 1; i < ring.length; i++)
          if (!(
            y < Math.min(ring[i - 1][1], ring[i][1]) - limit ||
            y > Math.max(ring[i - 1][1], ring[i][1]) + limit
          ))
            expected.push(i);
        assert.deepEqual(query(y, limit), expected);
        const output = query(y, limit);
        output.length = 0;
        assert.deepEqual(
          query(y, limit),
          expected,
          "caller cannot poison index",
        );
      }
    }
  }
});
test("Index construction does not spread a full image ring into function arguments", () => {
  const ring = Array.from({ length: 150001 }, (_, i) => [i, i % 200]);
  ring.push(ring[0]);
  const query = create(ring);
  assert.ok(query(50, 1e-9).length > 0);
  assert.deepEqual(query(-10, 1e-9), []);
});
