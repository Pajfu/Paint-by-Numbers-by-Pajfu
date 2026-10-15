const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  C = require("../src/engine/contours/controller.cjs");
function fixture(px = 20, closed = false) {
  const W = 80,
    H = 80,
    cm = Uint8Array.from({ length: W * H }, (_, p) => {
      const x = p % W,
        y = Math.floor(p / W);
      return closed
        ? Number(Math.hypot(x - 40, y - 40) < 20)
        : Number(x > 40 + 10 * Math.sin(y / 15));
    });
  return {
    px,
    brushMm: 1,
    geometry: P.geometry(P.facets(cm, W, H), W, H, 0.4),
    labels: [],
    lockedFields: [],
  };
}
test("Saved curves revalidate and render exactly, including closed seams and noninteger scales", () => {
  for (const px of [10, 16, 1024 / 65, 20, 40])
    for (const closed of [false, true]) {
      const input = fixture(px, closed),
        normal = C.run(input, { toleranceMm: 1.2 }),
        payload = JSON.parse(JSON.stringify(normal.savedCurves)),
        before = structuredClone(payload),
        restored = C.restore(input, payload, { toleranceMm: 1.2 });
      assert.deepEqual(restored.geometry, normal.geometry, `${px}/${closed}`);
      assert.deepEqual(restored.report.brushCores, normal.report.brushCores);
      assert.deepEqual(
        restored.report.brushOpening.opening.counts,
        normal.report.brushOpening.opening.counts,
      );
      assert.equal(restored.report.timings.fitMs, 0);
      assert(restored.report.cacheRestored);
      assert.deepEqual(payload, before);
    }
});
test("Saved contour schema cannot replace graph incidence, change locks, or introduce malformed coordinates", () => {
  const input = fixture(),
    normal = C.run(input, { toleranceMm: 1.2 });
  assert(normal.savedCurves.edges.length);
  for (const kind of [
    "duplicate",
    "unknown",
    "NaN",
    "huge",
    "malformed",
    "version",
    "empty",
  ]) {
    const cache = structuredClone(normal.savedCurves);
    if (kind === "duplicate") cache.edges.push(structuredClone(cache.edges[0]));
    if (kind === "unknown") cache.edges[0][0] = -99;
    if (kind === "NaN") cache.edges[0][1][0][1] = NaN;
    if (kind === "huge") cache.edges[0][1][0][1] = 1e300;
    if (kind === "malformed") cache.edges[0][1][0] = [1, 2];
    if (kind === "version") cache.version = 2;
    if (kind === "empty") cache.edges[0][1] = [];
    assert.throws(
      () => C.restore(input, cache, { toleranceMm: 1.2 }),
      undefined,
      kind,
    );
  }
  const locked = structuredClone(input);
  locked.lockedFields = [0];
  assert.throws(
    () => C.restore(locked, normal.savedCurves, { toleranceMm: 1.2 }),
    /locked/,
  );
});
test("A saved curve must independently satisfy the current physical tolerance", () => {
  const input = fixture(),
    normal = C.run(input, { toleranceMm: 1.2 });
  assert.throws(
    () => C.restore(input, normal.savedCurves, { toleranceMm: 0.001 }),
    /tolerance/,
  );
});
test("A marginal sampled bound is refined, never accepted by increasing tolerance", () => {
  const A = require("../src/engine/contours/engine-contour-adapter.cjs"),
    M = require("../src/engine/contours/geometry-measure.cjs"),
    W = 80,
    H = 80,
    cm = Uint8Array.from({ length: W * H }, (_, i) => Number(i % W >= 40)),
    input = {
      px: 20,
      brushMm: 1,
      geometry: P.geometry(P.facets(cm, W, H), W, H, 0.4),
      labels: [],
      lockedFields: [],
    },
    original = A.adapt(input).edges.find((e) => !e.outer),
    start = original.segments[0].points[0],
    end = original.segments.at(-1).points.at(-1),
    middle = (t) => [start[0] + 1.18, start[1] + (end[1] - start[1]) * t],
    points = [start, middle(1 / 3), middle(2 / 3), end],
    cache = {
      version: 1,
      nodes: [],
      edges: [
        [original.id, points.slice(1).map((p, i) => [0, ...points[i], ...p])],
      ],
    };
  assert(M.boundaryDistance(original.raw, points, 0.05).upperBoundMm > 1.2);
  assert(M.boundaryDistance(original.raw, points, 0.01).upperBoundMm < 1.2);
  assert(C.restore(input, cache, { toleranceMm: 1.2 }).report.cacheRestored);
  assert.throws(
    () => C.restore(input, cache, { toleranceMm: 1.1 }),
    /tolerance/,
  );
});
