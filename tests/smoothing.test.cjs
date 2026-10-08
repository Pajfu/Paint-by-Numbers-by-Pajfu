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
test("Rounded shared contours tile the image, retain junctions and do not repaint pixels", () => {
  const { W, H, cm, a } = fixture(),
    original = cm.slice(),
    base = P.geometry(a, W, H, 0.4),
    smooth = P.geometry(a, W, H, 0.4, { smoothing: "gentle" });
  assert.notDeepEqual(smooth.paths, base.paths);
  assert.deepEqual(cm, original);
  assert.ok(
    Math.abs(smooth.paths.reduce((sum, p) => sum + area(p), 0) - W * H) < 1e-8,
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
  const base = P.geometry(a, W, H, 0.4),
    smooth = P.geometry(a, W, H, 0.4, { smoothing: "gentle", protect });
  assert.deepEqual(smooth.paths[a.id[0]], base.paths[a.id[0]]);
});
test("Important eye components retain their old contour and zero tolerance remains exact", () => {
  const { W, H, cm } = fixture(),
    pri = new Uint8Array(W * H);
  for (let i = 0; i < cm.length; i++) if (cm[i] === 2) pri[i] = 15;
  const a = P.facets(cm, W, H, pri),
    id = a.id[10 * W + 10];
  assert.deepEqual(
    P.geometry(a, W, H, 0.4, { smoothing: "gentle" }).paths[id],
    P.geometry(a, W, H, 0.4).paths[id],
  );
  assert.deepEqual(
    P.geometry(a, W, H, 0, { smoothing: "gentle" }),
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
      g = P.geometry(a, W, H, 0.4, { smoothing: "gentle" });
    for (let y = 0.137; y < H; y += 0.43)
      for (let x = 0.173; x < W; x += 0.47)
        assert.equal(g.paths.filter((p) => P.inside(p, x, y)).length, 1);
  }
});
