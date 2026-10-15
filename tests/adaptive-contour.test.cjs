const test = require("node:test"),
  assert = require("node:assert/strict");
const F = require("../benchmark/lib/adaptive-contour.cjs"),
  C = require("./fixtures/contour-contract.cjs");
const P = require("../src/engine/core.js");

test("Wider corner context preserves intentional corners even on short open chains", () => {
  for (const arm of [1, 2, 5, 10])
    for (const angle of [Math.PI / 2, (2 * Math.PI) / 3]) {
      const raw = [
        [-arm, 0],
        [0, 0],
        [arm * Math.cos(angle), arm * Math.sin(angle)],
      ];
      const fit = F.fitSharedChain(raw, { toleranceMm: 0.6 });
      assert.ok(fit.anchors.includes(1), `${arm}/${angle}`);
      assert.deepEqual(F.flattenChain(fit), raw);
    }
  const raw = [
    [0, 0],
    [4, 0],
    [4, 1],
    [10, 3],
  ];
  const fit = F.fitSharedChain(raw, { anchorIndices: [2], cornerWindowMm: 12 });
  assert.ok(fit.anchors.includes(2));
  assert.deepEqual(
    F.flattenChain(F.fitSharedChain(raw, { manual: true })),
    raw,
  );
});

test("Endpoint ranking uses physical support on short raster spans and is reversal invariant", () => {
  const raw = [
    [0, 0],
    [0, 0.5],
    [2, 0.5],
    [2, 1],
  ];
  const line = {
    segments: [{ type: "L", points: [raw[0], raw.at(-1)] }],
    anchors: [0, 3],
  };
  assert.ok(F.endpointTurn(raw, line) < 1e-9);
  const split = raw.flatMap((p, i) =>
    !i ? [p] : [[(raw[i - 1][0] + p[0]) / 2, (raw[i - 1][1] + p[1]) / 2], p],
  );
  assert.equal(F.endpointTurn(split, line), F.endpointTurn(raw, line));
  assert.equal(
    F.endpointTurn([...raw].reverse(), F.reverseChain(line)),
    F.endpointTurn(raw, line),
  );
});

test("A shallow smooth arc is not replaced by a chord with artificial endpoint turns", () => {
  const raw = Array.from({ length: 101 }, (_, i) => {
    const x = i / 10;
    return [x, 0.016 * x * (10 - x)];
  });
  const old = F.fitSharedChain(raw, { toleranceMm: 0.6, endpointWeight: 0 });
  const fit = F.fitSharedChain(raw, { toleranceMm: 0.6 });
  assert.equal(old.segments[0].type, "L");
  assert.ok(fit.segments.some((s) => s.type === "C"));
  assert.ok(F.endpointTurn(raw, fit) < F.endpointTurn(raw, old) / 2);
  assert.ok(
    C.boundaryDistance(raw, F.flattenChain(fit), 0.02).upperBoundMm + 0.005 <=
      0.6,
  );
  assert.deepEqual(F.flattenChain(fit)[0], raw[0]);
  assert.deepEqual(F.flattenChain(fit).at(-1), raw.at(-1));
});

test("Automatic corners distinguish distributed curvature from a concentrated turn", () => {
  const arc = Array.from({ length: 241 }, (_, i) => [
    2 * Math.cos((i * Math.PI) / 240),
    2 * Math.sin((i * Math.PI) / 240),
  ]);
  assert.deepEqual(F.corners(arc), []);
  for (const angle of [Math.PI / 2, (2 * Math.PI) / 3]) {
    const raw = Array.from({ length: 121 }, (_, i) => {
      const t = (i - 60) / 10;
      return t <= 0 ? [t, 0] : [t * Math.cos(angle), t * Math.sin(angle)];
    });
    assert.ok(F.corners(raw).includes(60));
  }
});

test("Continuous fitting removes artificial join angles without moving anchors", () => {
  const { W, H, cm, mm } = C.fixture("arc", 16);
  const raw = P.geometry(P.facets(cm, W, H), W, H, 0)
    .chains.find((c) => c.left >= 0 && c.right >= 0)
    .raw.map((p) => p.map((v) => v * mm));
  const fitted = F.fitSharedChain(raw, { toleranceMm: 0.6 });
  const old = F.fitSharedChain(raw, { toleranceMm: 0.6, continuous: false });
  let joins = 0;
  for (let i = 1; i < fitted.segments.length; i++) {
    const a = fitted.segments[i - 1],
      b = fitted.segments[i];
    if (!a.continuousSpan || a.continuousSpan !== b.continuousSpan) continue;
    assert.equal(a.type, "C");
    assert.equal(b.type, "C");
    assert.deepEqual(a.points[3], b.points[0]);
    for (let k = 0; k < 2; k++)
      assert.ok(
        Math.abs(
          a.points[3][k] - a.points[2][k] - (b.points[1][k] - b.points[0][k]),
        ) < 1e-10,
      );
    joins++;
  }
  assert.ok(joins > 2);
  assert.ok(
    C.turning(F.flattenChain(fitted)) < C.turning(F.flattenChain(old)) / 2,
  );
  assert.ok(
    C.boundaryDistance(raw, F.flattenChain(fitted), 0.02).upperBoundMm +
      0.005 <=
      0.6,
  );
  assert.ok(
    fitted.segments.some(
      (s) =>
        !raw.some((p) => p[0] === s.points[0][0] && p[1] === s.points[0][1]),
    ),
    "internal knots may leave raw grid",
  );
});

test("Continuous fitting preserves explicit sharp corner derivatives as an intentional discontinuity", () => {
  const raw = [
    [0, 0],
    [5, 0],
    [10, 0],
    [10, 5],
    [10, 10],
  ];
  const fitted = F.fitSharedChain(raw, {
    anchorIndices: [2],
    autoCorners: false,
    toleranceMm: 0.8,
  });
  assert.deepEqual(
    fitted.segments.map((s) => s.type),
    ["L", "L"],
  );
  assert.deepEqual(F.flattenChain(fitted), [
    [0, 0],
    [10, 0],
    [10, 10],
  ]);
});

test("Raster fixtures retain monotonicity, anchors and bounded fits at four physical resolutions", () => {
  for (const px of C.resolutions)
    for (const name of Object.keys(C.shapes)) {
      const { W, H, cm, mm } = C.fixture(name, px);
      const raw = P.geometry(P.facets(cm, W, H), W, H, 0)
        .chains.find((c) => c.left >= 0 && c.right >= 0)
        .raw.map((p) => p.map((v) => v * mm));
      const copy = structuredClone(raw);
      for (const toleranceMm of [0.4, 0.6, 0.8]) {
        const fit = F.fitSharedChain(raw, { toleranceMm });
        const flat = F.flattenChain(fit);
        const direction = Math.sign(raw.at(-1)[1] - raw[0][1]);
        assert.ok(
          flat.every(
            (p, i) => !i || direction * (p[1] - flat[i - 1][1]) >= -1e-12,
          ),
          `${name}/${px}`,
        );
        assert.deepEqual(flat[0], raw[0]);
        assert.deepEqual(flat.at(-1), raw.at(-1));
        assert.ok(fit.segments.every((s) => s.errorUpperMm <= toleranceMm));
        if (toleranceMm === 0.8) {
          const long = P.geometry(P.facets(cm, W, H), W, H, 0.4 / mm, {
            smoothing: "long",
          })
            .chains.find((c) => c.left >= 0 && c.right >= 0)
            .points.map((p) => p.map((v) => v * mm));
          assert.ok(
            C.turning(flat) <= C.turning(long) + 1e-6,
            `turning regression ${name}/${px}`,
          );
        }
        for (const index of fit.anchors)
          assert.ok(
            flat.some((p) => p[0] === raw[index][0] && p[1] === raw[index][1]),
          );
      }
      assert.deepEqual(raw, copy);
    }
});
test("Adaptive prototype represents a straight chain by one exact shared line", () => {
  const ps = Array.from({ length: 101 }, (_, i) => [i * 0.1, i * 0.2]);
  const copy = structuredClone(ps),
    r = F.fitSharedChain(ps);
  assert.equal(r.segments.length, 1);
  assert.equal(r.segments[0].type, "L");
  assert.deepEqual(ps, copy);
  assert.deepEqual(
    F.flattenChain(F.reverseChain(r)),
    F.flattenChain(r).reverse(),
  );
});
test("Adaptive prototype fits a long arc with cubics under a physical error budget", () => {
  const ps = Array.from({ length: 101 }, (_, i) => [
      10 * Math.cos(i / 100),
      10 * Math.sin(i / 100),
    ]),
    r = F.fitSharedChain(ps, { autoCorners: false, toleranceMm: 0.15 });
  assert.ok(r.segments.some((s) => s.type === "C"));
  // Preserving endpoint directions can need more than the old 3-segment fit;
  // still require substantial simplification, not a raw-segment fallback.
  assert.ok(r.segments.length < ps.length / 4);
  assert.ok(
    C.boundaryDistance(ps, F.flattenChain(r), 0.02).upperBoundMm + 0.005 <=
      0.15,
  );
  assert.deepEqual(F.flattenChain(r)[0], ps[0]);
  assert.deepEqual(F.flattenChain(r).at(-1), ps.at(-1));
});
test("Manual snapshot and unsupported closed chains remain exact", () => {
  const ps = [
    [0, 0],
    [1, 0],
    [1, 1],
    [2, 1],
    [2, 2],
  ];
  assert.deepEqual(F.flattenChain(F.fitSharedChain(ps, { manual: true })), ps);
  const loop = [...ps, [0, 0]];
  assert.deepEqual(F.flattenChain(F.fitSharedChain(loop)), loop);
});
test("Explicit corner and small-detail anchors survive under any fitting budget", () => {
  for (const end of [
    [10, 10],
    [15, 5],
    [5, 10],
  ]) {
    const ps = [[0, 0], [2, 0], [4, 0], [5, 0], end],
      r = F.fitSharedChain(ps, { anchorIndices: [3], toleranceMm: 2 });
    assert.ok(
      r.segments.some(
        (s) => s.points.at(-1)[0] === 5 && s.points.at(-1)[1] === 0,
      ),
    );
  }
  const bump = [
      [0, 0],
      [0, 2],
      [2, 3],
      [0, 4],
      [0, 6],
    ],
    r = F.fitSharedChain(bump, { anchorIndices: [1, 2, 3], toleranceMm: 3 });
  for (const i of [1, 2, 3])
    assert.ok(
      F.flattenChain(r).some((p) => p[0] === bump[i][0] && p[1] === bump[i][1]),
    );
});
test("Fit is deterministic and reverses the same shared cubic geometry", () => {
  const ps = Array.from({ length: 50 }, (_, i) => [Math.sin(i / 10), i / 5]),
    a = F.fitSharedChain(ps),
    b = F.fitSharedChain(ps);
  assert.deepEqual(a, b);
  assert.deepEqual(F.reverseChain(F.reverseChain(a)), a);
  assert.ok(F.pathData(a).startsWith("M"));
  assert.ok(!/NaN|Infinity/.test(F.pathData(a)));
});
test("Very tight budgets fall back without accepting uncertain fits", () => {
  const ps = [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 2],
    ],
    r = F.fitSharedChain(ps, { toleranceMm: 0.001, autoCorners: false });
  assert.deepEqual(F.flattenChain(r), ps);
  assert.ok(r.fallbackSegments > 0);
  assert.throws(() => F.fitSharedChain(ps, { toleranceMm: NaN }));
  assert.throws(() => F.fitSharedChain(ps, { anchorIndices: [999] }));
});

test("Candidate constraints never force an unsafe fit or move manual anchors", () => {
  const raw = [
      [0, 0],
      [0.5, 0],
      [0.5, 0.5],
      [1, 0.5],
      [1, 1],
      [1.5, 1],
    ],
    fit = F.fitSharedChain(raw, { candidateAllowed: () => false });
  assert.equal(fit.fallbackSegments, raw.length - 1);
  assert.deepEqual(F.flattenChain(fit), raw);
  assert.deepEqual(
    F.flattenChain(
      F.fitSharedChain(raw, { manual: true, candidateAllowed: () => false }),
    ),
    raw,
  );
  assert.throws(
    () => F.fitSharedChain(raw, { candidateAllowed: 1 }),
    /constraint/,
  );
});
