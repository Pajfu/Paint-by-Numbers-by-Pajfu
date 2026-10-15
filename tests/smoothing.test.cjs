const test = require("node:test"),
  assert = require("node:assert/strict");
const P = require("../src/engine/core.js");
function fixture() {
  const W = 24,
    H = 24,
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) cm[y * W + x] = x > y ? 1 : 0;
  for (let y = 9; y < 15; y++) for (let x = 9; x < 15; x++) cm[y * W + x] = 2;
  return { W, H, cm, a: P.facets(cm, W, H) };
}
const area = (loops) =>
  Math.abs(
    loops.reduce(
      (sum, ring) =>
        sum +
        ring.reduce((s, p, i) => {
          const q = ring[(i + 1) % ring.length];
          return s + p[0] * q[1] - p[1] * q[0];
        }, 0) /
          2,
      0,
    ),
  );
for (const mode of ["gentle", "medium", "strong", "long"]) {
  test("Rounded shared contours tile the image, retain junctions and do not repaint pixels", () => {
    const { W, H, cm, a } = fixture(),
      original = cm.slice(),
      base = P.geometry(a, W, H, 0.7),
      smooth = P.geometry(a, W, H, 0.7, { smoothing: mode });
    assert.notDeepEqual(smooth.paths, base.paths);
    assert.deepEqual(cm, original);
    assert.ok(
      Math.abs(smooth.paths.reduce((sum, p) => sum + area(p), 0) - W * H) <
        1e-8,
    );
    for (let i = 0; i < smooth.chains.length; i++) {
      const b = base.chains[i],
        s = smooth.chains[i];
      assert.deepEqual(s.points[0], b.points[0]);
      assert.deepEqual(s.points.at(-1), b.points.at(-1));
      if (s.left < 0 || s.right < 0) assert.deepEqual(s.points, b.points);
    }
    for (let y = 0.137; y < H; y += 0.29)
      for (let x = 0.173; x < W; x += 0.31)
        assert.equal(
          smooth.paths.filter((p) => P.inside(p, x, y)).length,
          1,
          `partition at ${x},${y}`,
        );
  });
  test("Manual components retain exactly their old contour, including shared boundaries", () => {
    const { W, H, a } = fixture(),
      protect = new Uint8Array(W * H);
    protect[0] = 1;
    const base = P.geometry(a, W, H, 0.7),
      smooth = P.geometry(a, W, H, 0.7, { smoothing: mode, protect });
    assert.deepEqual(smooth.paths[a.id[0]], base.paths[a.id[0]]);
  });
  test("Important eye components retain their old contour and zero tolerance remains exact", () => {
    const { W, H, cm } = fixture(),
      pri = new Uint8Array(W * H);
    for (let i = 0; i < cm.length; i++) if (cm[i] === 2) pri[i] = 15;
    const a = P.facets(cm, W, H, pri),
      id = a.id[10 * W + 10];
    assert.deepEqual(
      P.geometry(a, W, H, 0.7, { smoothing: mode }).paths[id],
      P.geometry(a, W, H, 0.7).paths[id],
    );
    assert.deepEqual(
      P.geometry(a, W, H, 0, { smoothing: mode }),
      P.geometry(a, W, H, 0),
    );
  });
  test("Dense junctions and holes remain a single-cover partition after smoothing", () => {
    for (let seed = 1; seed <= 5; seed++) {
      let state = seed;
      const W = 12,
        H = 12,
        cm = Uint8Array.from({ length: W * H }, () => {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          return state % 4;
        });
      const a = P.facets(cm, W, H),
        g = P.geometry(a, W, H, 0.7, { smoothing: mode });
      for (let y = 0.137; y < H; y += 0.43)
        for (let x = 0.173; x < W; x += 0.47)
          assert.equal(g.paths.filter((p) => P.inside(p, x, y)).length, 1);
    }
  });
}
test("Strength grows within the configured tolerance", () => {
  assert.ok(P.smoothingAmount("gentle", 1) < P.smoothingAmount("medium", 1));
  assert.ok(P.smoothingAmount("medium", 1) < P.smoothingAmount("strong", 1));
  assert.ok(P.smoothingAmount("strong", 0.1) * Math.SQRT2 <= 0.1);
  assert.equal(P.smoothingAmount("unknown", 1), 0);
});

for (const mode of ["medium", "strong", "long"]) {
  test("Simplified shared segments have no proper crossings at dense junctions", () => {
    const W = 24,
      H = 24,
      rand = P.random(917),
      cm = Uint8Array.from({ length: W * H }, () => Math.floor(rand() * 4));
    const g = P.geometry(P.facets(cm, W, H), W, H, 5, { smoothing: mode }),
      segments = g.chains.flatMap((c) =>
        c.points.slice(1).map((p, i) => [c.points[i], p]),
      );
    const orient = (a, b, c) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < segments.length; i++)
      for (let j = i + 1; j < segments.length; j++) {
        const [a, b] = segments[i],
          [c, d] = segments[j];
        assert.ok(
          !(
            orient(a, b, c) * orient(a, b, d) < -1e-8 &&
            orient(c, d, a) * orient(c, d, b) < -1e-8
          ),
        );
      }
  });
}

test("Long smoothing removes repeated stair turns while keeping corners and displacement bounds", () => {
  let x = 0,
    y = 0;
  const points = [[x, y]];
  for (let n = 0; n < 15; n++) {
    for (let k = 0; k < 3; k++) points.push([++x, y]);
    points.push([x, ++y]);
  }
  const strong = points.map((p, j) =>
    j === 0 || j === points.length - 1
      ? p
      : p.map(
          (v, k) => v + 0.44 * (points[j - 1][k] + points[j + 1][k] - 2 * v),
        ),
  );
  const long = P.smoothLongChain(points, 0.44);
  const bend = (ps) =>
    ps.slice(5, -5).reduce((sum, p, k) => {
      const j = k + 5;
      return (
        sum +
        Math.hypot(
          ps[j - 1][0] + ps[j + 1][0] - 2 * p[0],
          ps[j - 1][1] + ps[j + 1][1] - 2 * p[1],
        )
      );
    }, 0);
  assert.ok(bend(long) < bend(strong) * 0.2);
  long.forEach((p, j) =>
    p.forEach((v, k) => assert.ok(Math.abs(v - points[j][k]) <= 0.440000001)),
  );
  const corner = Array.from({ length: 9 }, (_, x) => [x, 0]).concat(
    Array.from({ length: 8 }, (_, y) => [8, y + 1]),
  );
  assert.deepEqual(P.smoothLongChain(corner, 0.44)[8], corner[8]);
  assert.deepEqual(P.smoothLongChain(points, 0), points);
});
