const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");

function rectangle(widthMm, px) {
  const width = Math.round((widthMm * px) / 10),
    height = Math.round((12.5 * px) / 10),
    W = width + 8,
    H = height + 8,
    cm = new Uint8Array(W * H);
  for (let y = 4; y < height + 4; y++)
    for (let x = 4; x < width + 4; x++) cm[y * W + x] = 1;
  const a = P.facets(cm, W, H),
    id = a.id[4 * W + 4];
  return { a, id, cm, W, H };
}

test("A 1.25 mm rectangle is not a whole-field blocker at different lattice phases", () => {
  for (const px of [16, 32, 40]) {
    const { a, id } = rectangle(1.25, px),
      q = P.quality(a, [{ r: id, unresolved: false }], px, 1),
      f = q.fields[id];
    assert.equal(q.widthMetricReliable, true);
    assert.equal(
      Q.blockingReasons(f, 1, a.fields[id].area).length,
      0,
      `px/cm=${px}`,
    );
    if (px < 40) {
      assert.ok(
        f.maxInscribedDiameterMm < 1,
        "keep the sampled estimate honest",
      );
      assert.equal(f.brushCore.status, "fits");
      assert.ok(f.brushCore.clearanceLowerMm >= 0.5);
      assert.equal(
        f.brushCore.clearanceUpperMm,
        null,
        "a witness is not a maximum",
      );
      assert.equal(
        f.brushInaccessibleFraction,
        1,
        "opening remains an advisory approximation",
      );
    }
  }
});

test("A genuinely 0.625 mm wide rectangle remains a confirmed whole-field blocker", () => {
  for (const px of [16, 32]) {
    const { a, id } = rectangle(0.625, px),
      f = P.quality(a, [], px, 1).fields[id];
    assert.equal(f.brushCore.status, "tooNarrow");
    assert.ok(f.brushCore.clearanceUpperMm < 0.5);
    assert.ok(
      Q.blockingReasons(f, 1, a.fields[id].area).includes(
        "wholeFieldUnpaintable",
      ),
    );
  }
});

test("Exact pixel-cell measurement respects holes, concavities and diagonal boundaries", () => {
  const W = 24,
    H = 24,
    cm = new Uint8Array(W * H);
  for (let y = 3; y < 21; y++)
    for (let x = 3; x < 21; x++)
      if (x < 4 || x >= 20 || y < 4 || y >= 20) cm[y * W + x] = 1;
  let a = P.facets(cm, W, H),
    id = a.id[3 * W + 3];
  const ring = P.pixelCellBrushCore(a, id, 20, 1.5);
  assert.equal(
    ring.status,
    "tooNarrow",
    "the large empty center is not a witness",
  );
  assert.ok(ring.clearanceUpperMm < 0.75);
  const limited = P.pixelCellBrushCore(a, id, 20, 1.5, { maxCells: 1 });
  assert.equal(limited.status, "uncertain");
  assert.equal(limited.stopReason, "searchBudget");
  assert.ok(limited.clearanceUpperMm >= 0.75);
  cm.fill(0);
  for (let y = 3; y < 21; y++)
    for (let x = 3; x < 21; x++) if (Math.abs(x - y) <= 1) cm[y * W + x] = 1;
  a = P.facets(cm, W, H);
  id = a.id[10 * W + 10];
  assert.equal(P.pixelCellBrushCore(a, id, 20, 2).status, "tooNarrow");
  const fit = P.pixelCellBrushCore(a, id, 20, 0.8);
  assert.equal(fit.status, "fits");
  const loops = P.geometry(a, W, H, 0).paths[id],
    p = fit.witness.centerMm.map((v) => v * 2);
  assert.ok(P.inside(loops, ...p));
  // Independent all-segment distance, not the implementation's field lookup.
  let distance = Infinity;
  for (const loop of loops)
    for (let j = 0; j < loop.length; j++) {
      const s = loop[j],
        e = loop[(j + 1) % loop.length],
        dx = e[0] - s[0],
        dy = e[1] - s[1],
        t = Math.max(
          0,
          Math.min(
            1,
            ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / (dx * dx + dy * dy),
          ),
        );
      distance = Math.min(
        distance,
        Math.hypot(p[0] - s[0] - t * dx, p[1] - s[1] - t * dy) / 2,
      );
    }
  assert.ok(distance >= fit.clearanceLowerMm);
});

test("Exhausting a local measurement budget is explicit uncertainty, never a license to repaint", () => {
  const { a, id, cm } = rectangle(1.25, 16),
    original = cm.slice(),
    q = P.quality(a, [], 16, 1, { brushCoreLimits: { maxBoundaryPixels: 1 } }),
    f = q.fields[id];
  assert.equal(f.brushCore.status, "uncertain");
  assert.deepEqual(Q.blockingReasons(f, 1, a.fields[id].area), [
    "brushMeasurementUncertain",
  ]);
  assert.deepEqual(cm, original);
});
