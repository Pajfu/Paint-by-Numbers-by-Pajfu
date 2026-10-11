const test = require("node:test"),
  assert = require("node:assert/strict");
const C = require("./fixtures/contour-contract.cjs"),
  P = require("../src/engine/core.js");
test("Physical error budget distinguishes pass, rejection and unresolved sampling uncertainty", () => {
  const a = [
      [0, 0],
      [0, 10],
    ],
    b = [
      [0.2, 0],
      [0.2, 10],
    ];
  assert.equal(C.errorBudget(a, b, 0.3).status, "pass");
  assert.equal(C.errorBudget(a, b, 0.1).status, "reject");
  assert.equal(C.errorBudget(a, b, 0.21).status, "uncertain");
  assert.equal(C.errorBudget(a, b, 0.21, 0.01).status, "pass");
  assert.throws(() => C.boundaryDistance(a, b, 0));
  assert.throws(() =>
    C.boundaryDistance(a, [
      [NaN, 0],
      [0, 1],
    ]),
  );
});
test("Symmetric difference detects opposing movements with zero net area drift", () => {
  const a = [
      [0, 0],
      [0, 4],
    ],
    b = [
      [0, 0],
      [1, 1],
      [0, 2],
      [-1, 3],
      [0, 4],
    ];
  const m = C.measure(a, b);
  assert.equal(m.signedAreaDriftMm2[0], 0);
  assert.equal(m.symmetricDifferencePerFieldMm2, 2);
  assert.equal(m.endpointMaxMm, 0);
  assert.equal(C.errorBudget(a, b, 0.4).status, "reject");
});
test("Area integration handles line crossings, horizontal steps and reversed chains", () => {
  const a = [
      [0, 0],
      [0, 2],
    ],
    b = [
      [-1, 0],
      [1, 2],
    ];
  assert.equal(C.areaDifference(a, b).symmetricDifferencePerFieldMm2, 1);
  assert.deepEqual(
    C.areaDifference(a, b),
    C.areaDifference([...a].reverse(), [...b].reverse()),
  );
  assert.equal(
    C.areaDifference(a, [
      [0, 0],
      [0, 1],
      [2, 1],
      [2, 2],
    ]).symmetricDifferencePerFieldMm2,
    2,
  );
  assert.throws(() =>
    C.areaDifference(a, [
      [0, 0],
      [1, 2],
      [0, 1],
    ]),
  );
});
test("Metrics distinguish a straight reconstruction from merely softened stairs", () => {
  const raw = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
  ];
  const straight = [
      [0, 0],
      [2, 2],
    ],
    soft = [
      [0, 0],
      [0.8, 0.2],
      [1.2, 0.8],
      [1.8, 1.2],
      [2, 2],
    ];
  assert.equal(C.turning(straight), 0);
  assert.ok(C.turning(soft) > 50);
  assert.ok(C.length(soft) > C.length(straight));
  assert.ok(C.measure(raw, straight).symmetricDifferencePerFieldMm2 > 0);
});
test("All seven physical fixtures produce finite, reproducible metrics without moving endpoints or raster", () => {
  for (const px of C.resolutions)
    for (const name of Object.keys(C.shapes)) {
      const { W, H, cm, mm } = C.fixture(name, px),
        a = P.facets(cm, W, H),
        copy = cm.slice();
      const raw = P.geometry(a, W, H, 0).chains.find(
        (c) => c.left >= 0 && c.right >= 0,
      ).raw;
      for (const mode of C.modes) {
        const g = P.geometry(a, W, H, 0.4 / mm, { smoothing: mode });
        const chain = g.chains.find((c) => c.left >= 0 && c.right >= 0);
        const m = C.measure(
          raw.map((p) => p.map((v) => v * mm)),
          chain.points.map((p) => p.map((v) => v * mm)),
        );
        assert.equal(m.endpointMaxMm, 0, `${name}/${px}/${mode}`);
        assert.ok(Number.isFinite(m.upperBoundMm));
        assert.ok(
          m.symmetricDifferencePerFieldMm2 >=
            Math.abs(m.signedAreaDriftMm2[0]) - 1e-8,
        );
        assert.deepEqual(
          P.geometry(a, W, H, 0.4 / mm, { smoothing: mode }).paths,
          g.paths,
        );
      }
      assert.deepEqual(cm, copy);
    }
});
test("T junction is fixed at all physical resolutions and smoothing modes", () => {
  for (const px of C.resolutions) {
    const W = 6 * px,
      H = W,
      cm = Uint8Array.from({ length: W * H }, (_, p) =>
        p % W < W / 2 ? 0 : Math.floor(p / W) < H / 2 ? 1 : 2,
      );
    for (const mode of C.modes) {
      const g = P.geometry(P.facets(cm, W, H), W, H, 0.04 * px, {
        smoothing: mode,
      });
      const incident = g.chains.filter((c) =>
        [c.raw[0], c.raw.at(-1)].some((p) => p[0] === W / 2 && p[1] === H / 2),
      );
      assert.equal(incident.length, 3);
      for (const c of incident) {
        assert.deepEqual(c.points[0], c.raw[0]);
        assert.deepEqual(c.points.at(-1), c.raw.at(-1));
      }
    }
  }
});
test("Angled corner fixtures and small-detail probes have nonzero physical shape-loss sensitivity", () => {
  for (const slope of [0.25, 0.5, 1]) {
    const fn = (y) => 20 + slope * Math.abs(y - 30);
    for (const px of C.resolutions) {
      const { W, H, cm, mm } = C.fixture(fn, px),
        a = P.facets(cm, W, H);
      const raw = P.geometry(a, W, H, 0)
        .chains.find((c) => c.left >= 0 && c.right >= 0)
        .raw.map((p) => p.map((v) => v * mm));
      assert.ok(
        C.measure(raw, [
          [fn(0), 0],
          [fn(60), 60],
        ]).symmetricDifferencePerFieldMm2 > 100,
      );
    }
  }
  const bump = [
    [0, 0],
    [0, 2],
    [2, 3],
    [0, 4],
    [0, 6],
  ];
  assert.equal(
    C.areaDifference(bump, [
      [0, 0],
      [0, 6],
    ]).symmetricDifferencePerFieldMm2,
    2,
  );
});
