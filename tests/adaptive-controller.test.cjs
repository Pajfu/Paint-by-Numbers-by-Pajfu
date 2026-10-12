const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  P = require("../src/engine/core.js"),
  C = require("../src/engine/contours/controller.cjs"),
  { contourBundle } = require("../scripts/contour-bundle.cjs");
function snapshot() {
  const W = 100,
    H = 100,
    px = 20,
    cm = Uint8Array.from({ length: W * H }, (_, i) =>
      i % W < 50 + 15 * Math.sin(Math.floor(i / W) / 22) ? 0 : 1,
    );
  return {
    px,
    geometry: P.geometry(P.facets(cm, W, H), W, H, 0.4),
    labels: [],
    lockedFields: [],
  };
}
test("Canonical contour modules run offline in the bundled browser/worker factory", () => {
  const input = snapshot(),
    before = structuredClone(input),
    direct = C.run(input, { toleranceMm: 0.4 }),
    bundled = vm
      .runInNewContext(contourBundle() + "createAdaptiveContours()", {
        performance,
        structuredClone,
      })
      .run(input, { toleranceMm: 0.4 });
  assert.deepEqual(input, before);
  assert.equal(
    JSON.stringify(bundled.geometry),
    JSON.stringify(direct.geometry),
  );
  assert(direct.geometry.chainData.some((d) => d.includes("C")));
  assert.deepEqual(
    JSON.parse(JSON.stringify(bundled.report.brushCores)),
    direct.report.brushCores,
  );
  assert.equal(
    direct.report.brushCores.fields.length,
    input.geometry.paths.length,
  );
  assert(direct.report.timings.vectorBrushCoreMs >= 0);
  assert.equal(direct.geometry.paths.length, input.geometry.paths.length);
  assert.equal(
    direct.report.fallback + direct.report.accepted,
    direct.report.selected,
  );
  assert(
    direct.report.guardTimings.baselineMs >= 0 &&
      direct.report.guardTimings.finalMs >= 0,
  );
});
test("Manual field protection retains exact baseline pixel boundaries and makes no trial", () => {
  const input = snapshot();
  input.lockedFields = [0];
  const result = C.run(input, { toleranceMm: 0.6 });
  assert.equal(result.report.selected, 0);
  assert.equal(result.report.accepted, 0);
  assert.deepEqual(
    result.geometry.chains.map((c) => c.points),
    input.geometry.chains.map((c) => c.points),
  );
  assert(result.geometry.chainData.every((d) => !d.includes("C")));
});
test("Invalid physical tolerances fail explicitly instead of weakening the guard", () => {
  for (const toleranceMm of [0, -1, 1.21, Infinity, NaN, undefined])
    assert.throws(() => C.run(snapshot(), { toleranceMm }), /tolerance/);
});
test("Experimental 0.8/1.0/1.2 mm budgets retain exact shared geometry, final QA and hard manual locks", () => {
  for (const toleranceMm of [0.8, 1, 1.2]) {
    const input = snapshot(),
      before = structuredClone(input);
    const result = C.run(input, { toleranceMm });
    assert.deepEqual(input, before);
    assert(
      result.report.guardTimings.baselineMs >= 0 &&
        result.report.guardTimings.finalMs >= 0,
    );
    assert.equal(result.geometry.faceData.length, input.geometry.paths.length);
    input.lockedFields = [0];
    const locked = C.run(input, { toleranceMm });
    assert.equal(locked.report.selected, 0);
    assert.deepEqual(
      locked.geometry.chains.map((c) => c.points),
      input.geometry.chains.map((c) => c.points),
    );
  }
});
test("Adaptive raster manual lock precedes RDP, rounding and averaging, while automatic locks stay soft", () => {
  const W = 80,
    H = 80,
    cm = Uint8Array.from({ length: W * H }, (_, i) =>
      i % W < 30 + 15 * Math.sin(Math.floor(i / W) / 13) ? 0 : 1,
    ),
    a = P.facets(cm, W, H),
    protect = new Uint8Array(W * H);
  protect[0] = 1;
  const manual = P.geometry(a, W, H, 0.4, {
    smoothing: "strong",
    protect,
    freezeManualRaw: true,
  });
  for (const chain of manual.chains)
    if (chain.left === a.id[0] || chain.right === a.id[0])
      assert.deepEqual(chain.points, chain.raw);
  const automatic = P.geometry(a, W, H, 0.4, {
    smoothing: "strong",
    lockedFields: [a.id[0]],
    freezeManualRaw: true,
  });
  assert(
    automatic.chains.some(
      (c) => JSON.stringify(c.points) !== JSON.stringify(c.raw),
    ),
  );
});

test("Rendering changed curves retains exact pixel junctions at noninteger physical scales", () => {
  const A = require("../src/engine/contours/engine-contour-adapter.cjs");
  for (const px of [1024 / 55, 1024 / 65, 20]) {
    const input = snapshot();
    input.px = px;
    const baseline = A.adapt(input),
      graph = structuredClone(baseline),
      edge = graph.edges.find((e) => !e.outer),
      a = edge.segments[0].points[0],
      b = edge.segments.at(-1).points.at(-1);
    edge.segments = [
      {
        type: "C",
        points: [
          a,
          a.map((v, k) => v + (b[k] - v) / 3),
          a.map((v, k) => v + (2 * (b[k] - v)) / 3),
          b,
        ],
      },
    ];
    const geometry = C.renderGeometry(input, baseline, graph);
    for (let i = 0; i < graph.edges.length; i++) {
      assert.deepEqual(
        geometry.chains[i].points[0],
        input.geometry.chains[i].points[0],
      );
      assert.deepEqual(
        geometry.chains[i].points.at(-1),
        input.geometry.chains[i].points.at(-1),
      );
    }
  }
});

test("Contour progress finishes with an explicit full validation phase", () => {
  const stages = [];
  C.run(snapshot(), { toleranceMm: 0.4 }, (s) => stages.push(s));
  assert(stages.includes("Końcowa kontrola konturów i numerów"));
  assert(
    stages.some(
      (s) =>
        s.startsWith("Kontrola konturów i numerów: ") &&
        s.includes(" / ") &&
        s.endsWith(" granic"),
    ),
  );
});
test("Owned edge lookup renders the exact linear-reference paths and shared endpoints", () => {
  const A = require("../src/engine/contours/engine-contour-adapter.cjs");
  for (const px of [10, 16, 20, 40, 1024 / 65]) {
    const input = snapshot();
    input.px = px;
    const baseline = A.adapt(input),
      graph = structuredClone(baseline),
      edge = graph.edges.find((e) => !e.outer),
      a = edge.segments[0].points[0],
      b = edge.segments.at(-1).points.at(-1);
    edge.segments = [
      {
        type: "C",
        points: [
          a,
          a.map((v, k) => v + (b[k] - v) / 3),
          a.map((v, k) => v + (2 * (b[k] - v)) / 3),
          b,
        ],
      },
    ];
    const before = structuredClone({ input, baseline, graph });
    assert.deepEqual(
      C.renderGeometry(input, baseline, graph),
      C.renderGeometry(input, baseline, graph, { indexed: false }),
    );
    assert.deepEqual({ input, baseline, graph }, before);
  }
});
