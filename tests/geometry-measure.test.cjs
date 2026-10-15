const test = require("node:test"),
  assert = require("node:assert/strict");
const M = require("../src/engine/contours/geometry-measure.cjs");
test("Prefix rejection cannot accept an unmeasured candidate and preserves every accepted bound", () => {
  for (const px of [10, 16, 20, 40]) {
    const a = Array.from({ length: px + 1 }, (_, i) => [(i * 10) / px, 0]);
    const session = M.boundarySession(a, 0.05);
    for (const shift of [0, 0.3, 1, 2]) {
      const b = a.map(([x]) => [x, shift]);
      const full = M.boundaryDistance(a, b, 0.05);
      for (const extraErrorMm of [0, 0.005]) {
        const bound = full.upperBoundMm + extraErrorMm;
        for (const rejectAboveMm of [bound - 1e-12, bound, bound + 1e-12]) {
          const opts = { rejectAboveMm, extraErrorMm };
          for (const actual of [
            M.boundaryDistance(a, b, 0.05, opts),
            session(b, opts),
          ]) {
            if (bound > rejectAboveMm) {
              assert.equal(actual.rejectedEarly, true);
              assert.equal(actual.upperBoundMm, Infinity);
            } else assert.deepEqual(actual, full);
          }
        }
      }
    }
    // A distant candidate-only protrusion needs the reverse sample set.
    const b = [
      [0, 0],
      [5, 0],
      [5, 5],
      [5, 0],
      [10, 0],
    ];
    assert.equal(session(b, { rejectAboveMm: 1 }).rejectedEarly, true);
    a[1][1] = 0.1;
    assert.deepEqual(session(a), M.boundaryDistance(a, a, 0.05));
  }
});
// Executable original arithmetic, independent of the spatial tree.
function reference(p, line) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return d;
}
let seed = 20261012;
const random = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
test("Nearest segment pruning exactly matches original projections on seeded scattered and coherent geometry", () => {
  for (let n of [2, 48, 49, 65, 257]) {
    for (let kind = 0; kind < 3; kind++) {
      const line = Array.from({ length: n }, (_, i) =>
        kind === 0
          ? [random() * 500, random() * 500]
          : kind === 1
            ? [i * 0.2, Math.sin(i * 0.1) * 5]
            : [i % 5 === 0 ? i : 0, i % 5],
      );
      for (let i = 0; i < 150; i++) {
        const p =
          i < 50
            ? line[i % line.length]
            : [random() * 600 - 50, random() * 600 - 50];
        assert.equal(M.toLine(p, line), reference(p, line));
      }
    }
  }
});
test("Physical sampled bounds remain bit identical at 10/16/20/40 px per cm", () => {
  for (const px of [10, 16, 20, 40]) {
    const line = Array.from({ length: px * 10 + 1 }, (_, i) => [
      (i * 10) / px,
      (Math.round(Math.sin(i / px) * px) * 10) / px,
    ]);
    const smooth = Array.from({ length: 161 }, (_, i) => [
      (i * 100) / 160,
      Math.sin((i * 10) / 160) * 10,
    ]);
    for (const pair of [
      [line, smooth],
      [smooth, line],
      [line.toReversed(), smooth.toReversed()],
    ])
      assert.deepEqual(
        M.boundaryDistance(...pair, 0.1),
        M.boundaryDistance(...pair, 0.1, { spatial: false }),
      );
  }
});
test("Degenerate segments, nearest ties and floating-point boundary cases retain exact minima", () => {
  for (const shift of [0, 1e-10, 1, 999999]) {
    const line = Array.from({ length: 81 }, (_, i) => [
      shift + (i % 9) * 1e-9,
      shift + (i % 3) * 1e-9,
    ]);
    for (const p of [
      [shift, shift],
      [shift + 5e-10, shift - 1e-10],
      [shift + 1e-6, shift + 1e-6],
    ])
      assert.equal(M.toLine(p, line), reference(p, line));
    assert.deepEqual(
      M.boundaryDistance(line, line, 0.1),
      M.boundaryDistance(line, line, 0.1, { spatial: false }),
    );
  }
});
test("Boxes contain complete long diagonal segments, not only their endpoints", () => {
  const line = Array.from({ length: 121 }, (_, i) =>
    i % 2 ? [500, 500 - i] : [-500, -500 + i],
  );
  for (let i = 0; i < 121; i++)
    assert.equal(M.toLine([i * 0.1, 1], line), reference([i * 0.1, 1], line));
});
test("Large and non-finite direct inputs keep reference overflow and NaN behaviour", () => {
  for (const scale of [1e7, 1e155, 1e308]) {
    const line = Array.from({ length: 65 }, (_, i) => [scale, i * scale]);
    assert.equal(
      M.toLine([scale, scale], line),
      reference([scale, scale], line),
    );
  }
  const line = Array.from({ length: 65 }, (_, i) => [i, 0]);
  assert.equal(M.toLine([NaN, 0], line), NaN);
  line[30][0] = NaN;
  assert.equal(M.toLine([1, 2], line), NaN);
  assert.throws(() =>
    M.boundaryDistance(line, [
      [0, 0],
      [1, 0],
    ]),
  );
});
test("No stale caller-owned geometry survives between distance measurements", () => {
  const line = Array.from({ length: 65 }, (_, i) => [i, 0]);
  assert.equal(M.toLine([32, 2], line), 2);
  for (const p of line) p[1] = 3;
  assert.equal(M.toLine([32, 2], line), 1);
  const b = line.map((p) => [p[0], p[1] + 0.2]);
  assert.deepEqual(
    M.boundaryDistance(line, b),
    M.boundaryDistance(line, b, 0.1, { spatial: false }),
  );
});
test("Prepared coefficients keep exact sampled physical bounds and own their snapshot", () => {
  for (const n of [2, 48, 49, 81, 257]) {
    const a = Array.from({ length: n }, (_, i) => [
        i * 0.13,
        Math.sin(i * 0.5) * 6,
      ]),
      b = a.map(([x, y]) => [x + 0.02, y + 0.12]);
    assert.deepEqual(
      M.boundaryDistance(a, b, 0.05),
      M.boundaryDistance(a, b, 0.05, { prepared: false }),
    );
    const measure = M.boundarySession(a, 0.05),
      reference = M.boundarySession(a, 0.05, { prepared: false });
    assert.deepEqual(measure(b), reference(b));
    a[Math.floor(n / 2)][1] += 1;
    assert.deepEqual(measure(b), reference(b));
  }
  const line = [
      [0, 0],
      [10, 0],
    ],
    q = M.nearest(line, true, false, true);
  assert.equal(q([5, 2]), 2);
  line[0][1] = 3;
  line[1][1] = 3;
  assert.equal(q([5, 2]), 2);
  assert.equal(M.toLine([5, 2], line), 1);
});
test("Short prepared segment trees retain exact projections at the cutoff, including ties and repeated points", () => {
  for (const n of [16, 17, 18, 33, 48])
    for (let kind = 0; kind < 3; kind++) {
      const ps = Array.from({ length: n }, (_, i) =>
        kind === 0
          ? [random() * 30, random() * 30]
          : kind === 1
            ? [i, Math.sin(i)]
            : [i % 4, i % 3],
      );
      const indexed = M.nearest(ps, true, false, true),
        previous = M.nearest(ps, true, false, true, false);
      for (let i = 0; i < 100; i++) {
        const p = i < n ? ps[i] : [random() * 40 - 5, random() * 40 - 5];
        assert.equal(indexed(p), reference(p, ps));
        assert.equal(indexed(p), previous(p));
      }
    }
});

test("Prepared traversal preserves exhaustive hypot minima and complete bounds across reused queries", () => {
  for (const n of [16, 17, 48, 81, 257])
    for (const shift of [0, 1e-10, 999999]) {
      const line = Array.from({ length: n }, (_, i) => [
          shift + (i % 16) * 0.03125,
          shift + Math.sin(i) * 0.001,
        ]),
        fast = M.nearest(line, true, false, true, true, true),
        old = M.nearest(line, true, false, true, true, false);
      const queries = [
        ...line,
        ...line.toReversed(),
        [shift + 0.25, shift + 1e-12],
        [shift + 0.25, shift + 1],
        [shift - 1e-12, shift - 1e-12],
        [1e150, 1e150],
        [NaN, 0],
        [Infinity, 0],
      ];
      for (const p of queries) {
        assert.equal(fast(p), old(p));
        assert.equal(fast(p), reference(p, line));
      }
    }
  for (const px of [10, 16, 20, 40]) {
    const a = Array.from({ length: 85 }, (_, i) => [
        (i * 10) / px,
        (Math.floor(3 * Math.sin(i / 8)) * 10) / px,
      ]),
      b = a.map(([x, y]) => [x + 0.05, y + 0.15]),
      fast = M.boundarySession(a, 0.05),
      old = M.boundarySession(a, 0.05, { preparedTraversal: false });
    for (const rejectAboveMm of [0.01, 0.2, 1, Infinity]) {
      const options = { rejectAboveMm, extraErrorMm: 0.005 };
      assert.deepEqual(
        M.boundaryDistance(a, b, 0.05, options),
        M.boundaryDistance(a, b, 0.05, {
          ...options,
          preparedTraversal: false,
        }),
      );
      assert.deepEqual(fast(b, options), old(b, options));
    }
    a[20][1] += 0.5;
    assert.deepEqual(
      fast(b),
      old(b),
      "source mutation rebuilds both owned indices",
    );
  }
});
