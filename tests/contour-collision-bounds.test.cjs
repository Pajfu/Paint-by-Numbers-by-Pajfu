const test = require("node:test"),
  assert = require("node:assert/strict"),
  G = require("../src/engine/contours/contour-graph.cjs");
test("Early hull boxes preserve exhaustive certificates, contacts and EPS decisions", () => {
  let seed = 271828;
  const rnd = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32;
  const segment = () => ({
    type: "C",
    points: Array.from({ length: 4 }, () => [20 * rnd() - 10, 20 * rnd() - 10]),
  });
  for (let i = 0; i < 300; i++) {
    const a = segment(),
      b = segment();
    if (i % 3 === 0) ((a.type = "L"), (a.points = a.points.slice(0, 2)));
    if (i % 4 === 0) ((b.type = "L"), (b.points = b.points.slice(0, 2)));
    const allowed = i % 5 === 0 ? a.points.at(-1) : null;
    if (allowed) b.points[0] = allowed.slice();
    assert.equal(
      G.disjoint(a, b, allowed),
      G.disjoint(a, b, allowed, 0, false),
    );
  }
  for (const x of [-1e-9, 0, 1e-9, 1.0001e-9, 1e-8]) {
    const a = {
        type: "L",
        points: [
          [0, 0],
          [0, 10],
        ],
      },
      b = {
        type: "L",
        points: [
          [x, 0],
          [x, 10],
        ],
      };
    assert.equal(G.disjoint(a, b), G.disjoint(a, b, null, 0, false));
  }
  const a = {
      type: "C",
      points: [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
      ],
    },
    b = {
      type: "L",
      points: [
        [6, 0],
        [6, 1],
      ],
    };
  assert.equal(G.disjoint(a, b), true);
  b.points[0] = [1.5, -1];
  b.points[1] = [1.5, 1];
  assert.equal(G.disjoint(a, b), false);
});
