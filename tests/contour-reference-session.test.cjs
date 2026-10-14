const test = require("node:test"),
  assert = require("node:assert/strict"),
  M = require("../src/engine/contours/geometry-measure.cjs"),
  F = require("../src/engine/contours/adaptive-contour.cjs"),
  C = require("../src/engine/contours/closed-contour.cjs");
test("Reference sessions retain exact original directed samples and distance bounds", () => {
  for (const step of [0.05, 0.1])
    for (const spatial of [false, true]) {
      const raw = Array.from({ length: 100 }, (_, i) => [
          i / 10,
          Math.sin(i / 9),
        ]),
        measure = M.boundarySession(raw, step, { spatial });
      for (let k = 0; k < 5; k++) {
        const line = raw.map(([x, y], i) => [x, y + 0.03 * k * Math.sin(i)]);
        assert.deepEqual(
          measure(line),
          M.boundaryDistance(raw, line, step, { spatial }),
        );
      }
      raw[25][1] += 2;
      raw.push([11, 0]);
      assert.deepEqual(
        measure([
          [0, 0],
          [11, 0],
        ]),
        M.boundaryDistance(
          raw,
          [
            [0, 0],
            [11, 0],
          ],
          step,
          { spatial },
        ),
      );
      raw[0][0] = NaN;
      assert.throws(() =>
        measure([
          [0, 0],
          [1, 0],
        ]),
      );
    }
});
test("Open/closed candidate geometry, ordering and error certificates are identical with and without sessions", () => {
  for (const px of [10, 16, 20, 40]) {
    const raw = Array.from({ length: 70 }, (_, i) => [
      (i * 10) / px,
      (Math.floor(4 * Math.sin(i / 10)) * 10) / px,
    ]);
    for (const continuous of [true, false])
      assert.deepEqual(
        F.fitSharedChain(raw, { continuous }),
        F.fitSharedChain(raw, { continuous, referenceCache: false }),
      );
    const ring = Array.from({ length: 40 }, (_, i) => [
      (20 * Math.cos((i * 2 * Math.PI) / 40) * 10) / px,
      (10 * Math.sin((i * 2 * Math.PI) / 40) * 10) / px,
    ]);
    ring.push(ring[0]);
    assert.deepEqual(
      C.fitClosed(ring),
      C.fitClosed(ring, { referenceCache: false }),
    );
  }
});

test("Prepared distance traversal retains full open/periodic/corner fits and certificates at physical scales", () => {
  for (const px of [10, 16, 20, 40]) {
    const raw = Array.from({ length: 90 }, (_, i) => [
      (i * 10) / px,
      (Math.floor(4 * Math.sin(i / 11)) * 10) / px,
    ]);
    for (const continuous of [false, true])
      assert.deepEqual(
        F.fitSharedChain(raw, { continuous, toleranceMm: 1.2 }),
        F.fitSharedChain(raw, {
          continuous,
          toleranceMm: 1.2,
          preparedTraversal: false,
        }),
      );
    const ring = Array.from({ length: 64 }, (_, i) => [
      (Math.round(12 * Math.cos((i * 2 * Math.PI) / 64)) * 10) / px,
      (Math.round(8 * Math.sin((i * 2 * Math.PI) / 64)) * 10) / px,
    ]);
    ring.push(ring[0]);
    for (const autoCorners of [false, true])
      assert.deepEqual(
        C.fitClosed(ring, { autoCorners, toleranceMm: 1.2 }),
        C.fitClosed(ring, {
          autoCorners,
          toleranceMm: 1.2,
          preparedTraversal: false,
        }),
      );
  }
});
test("Predicate edits cannot leave stale reference samples or indices", () => {
  const raw = Array.from({ length: 80 }, (_, i) => [
    i / 2,
    3 * Math.sin(i / 10),
  ]);
  const run = (referenceCache) => {
    let n = 0;
    return F.fitSharedChain(raw, {
      referenceCache,
      candidateAllowed: (c) => {
        if (++n === 2) c.segments[0].points[0][1] += 0.1;
        return true;
      },
    });
  };
  assert.deepEqual(run(true), run(false));
});
