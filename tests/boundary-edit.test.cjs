const test = require("node:test"),
  assert = require("node:assert/strict"),
  B = require("../src/app/boundary-geometry.js"),
  PBN = require("../src/engine/core.js");
function fixture(fn = (x) => (x < 50 ? 0 : 1), px = 20, W = 100, H = 100) {
  const cm = Uint8Array.from({ length: W * H }, (_, i) =>
      fn(i % W, Math.floor(i / W)),
    ),
    a = PBN.facets(cm, W, H, new Uint8Array(cm.length)),
    geometry = PBN.geometry(a, W, H, 0);
  return { cm, a, geometry, W, H, px, protect: new Uint8Array(cm.length) };
}
const shared = (r) =>
  r.geometry.chains.find((c) => c.left >= 0 && c.right >= 0);
test("boundary drag expands/shrinks only the chosen pair, conserves area and is deterministic", () => {
  for (const dx of [-5, 5]) {
    const r = fixture(),
      before = r.cm.slice(),
      g = B.prepare(r, shared(r), [50, 50], 10),
      patch = B.deform(g, [dx, 0]);
    assert.equal(B.validate(g, patch).ok, true);
    assert(patch.changes.size > 20);
    assert.deepEqual(B.deform(g, [dx, 0]).cm, patch.cm);
    assert.deepEqual(r.cm, before);
    const a = PBN.facets(patch.cm, r.W, r.H);
    assert.equal(a.n, 2);
    assert.equal(
      a.fields.reduce((s, f) => s + f.area, 0),
      r.W * r.H,
    );
    assert.equal(patch.cm[50 * r.W + (dx > 0 ? 51 : 48)], dx > 0 ? 0 : 1);
    for (let x = 0; x < r.W; x++) {
      assert.equal(patch.cm[x], r.cm[x]);
      assert.equal(patch.cm[(r.H - 1) * r.W + x], r.cm[(r.H - 1) * r.W + x]);
    }
  }
});
test("manual protection locks either entire field even far from grip; automatic semantics are soft", () => {
  for (const i of [0, 99]) {
    const r = fixture();
    r.protect[i] = 1;
    assert.throws(() => B.prepare(r, shared(r), [50, 50], 10), /chronionego/);
  }
  const r = fixture();
  r.a.fields.forEach((f) => (f.priority = 9));
  const g = B.prepare(r, shared(r), [50, 50], 10);
  assert.equal(B.validate(g, B.deform(g, [4, 0])).ok, true);
});
test("outer boundary and junction grips are rejected; third field and its junction neighborhood stay fixed", () => {
  const r = fixture((x, y) => (y < 20 ? 2 : x < 50 ? 0 : 1)),
    c = r.geometry.chains.find((c) =>
      c.raw.some((p) => p[0] === 50 && p[1] === 30),
    );
  assert.throws(
    () =>
      B.prepare(
        r,
        r.geometry.chains.find((c) => c.left < 0 || c.right < 0),
        [0, 0],
        8,
      ),
    /płótna/,
  );
  assert.throws(() => B.prepare(r, c, c.raw[0], 8), /nieruchomy/);
  const g = B.prepare(r, c, [50, 24], 15),
    patch = B.deform(g, [10, 0]);
  assert.equal(B.validate(g, patch).ok, true);
  for (let i = 0; i < r.W * 21; i++) assert.equal(patch.cm[i], r.cm[i]);
});
test("closed island is editable without deleting it or changing its topology", () => {
  const r = fixture((x, y) => ((x - 50) ** 2 + (y - 50) ** 2 < 225 ? 1 : 0)),
    c = shared(r),
    g = B.prepare(r, c, [65, 50], 10),
    patch = B.deform(g, [4, 0]);
  assert.equal(c.start, c.end);
  assert.equal(B.validate(g, patch).ok, true);
  assert.equal(PBN.facets(patch.cm, r.W, r.H).n, 2);
});
test("topology gate rejects cutting a dumbbell, making a hole, or creating a diagonal crossing", () => {
  const r = fixture((x, y) =>
      (x > 10 && x < 35 && y > 25 && y < 75) ||
      (x > 65 && x < 90 && y > 25 && y < 75) ||
      (x >= 35 && x <= 65 && y === 50)
        ? 1
        : 0,
    ),
    g = B.prepare(r, shared(r), [25, 26], 8);
  function edited(pixels, color) {
    const cm = r.cm.slice(),
      changes = new Map();
    for (const i of pixels) {
      cm[i] = color;
      changes.set(i, r.a.id[r.cm.indexOf(color)]);
    }
    return { cm, changes, box: [1, 1, 98, 98] };
  }
  assert.equal(B.validate(g, edited([50 * 100 + 50], 0)).ok, false);
  assert.equal(B.validate(g, edited([40 * 100 + 20], 0)).ok, false);
  const s = fixture(),
    h = B.prepare(s, shared(s), [50, 50], 8),
    cm = s.cm.slice(),
    changes = new Map([
      [49 * 100 + 49, 1],
      [49 * 100 + 50, 0],
    ]);
  for (const [i, id] of changes) cm[i] = s.a.fields[id].color;
  assert.equal(B.validate(h, { cm, changes, box: [45, 45, 55, 55] }).ok, false);
});
test("same-color distant island cannot be deformed as part of the selected field", () => {
  const r = fixture((x, y) =>
      x < 50 || (x > 65 && x < 75 && y > 40 && y < 60) ? 0 : 1,
    ),
    c = r.geometry.chains.find(
      (c) => c.start !== c.end && c.left >= 0 && c.right >= 0,
    ),
    g = B.prepare(r, c, [50, 50], 30),
    patch = B.deform(g, [20, 0]);
  for (let y = 40; y < 61; y++)
    for (let x = 65; x < 76; x++)
      assert.equal(patch.cm[y * 100 + x], r.cm[y * 100 + x]);
  assert.equal(B.validate(g, patch).ok, true);
});
test("gesture radius and movement cap use physical units at 10/16/20/40 px per cm", () => {
  const areas = [];
  for (const px of [10, 16, 20, 40]) {
    const side = px * 5,
      r = fixture((x) => (x < Math.floor(side / 2) ? 0 : 1), px, side, side),
      g = B.prepare(r, shared(r), [Math.floor(side / 2), side / 2], 10),
      patch = B.deform(g, [(2 * px) / 10, 0]);
    assert.equal(B.validate(g, patch).ok, true);
    const max = B.displacement(g, [10000, 0]);
    assert(Math.abs((Math.hypot(...max) * 10) / px - 10 / 3) < 1e-8);
    areas.push(patch.changes.size * (10 / px) ** 2);
  }
  assert(Math.max(...areas) / Math.min(...areas) < 1.3, areas.join(", "));
});
test("zero gesture and invalid radius do not silently publish a change", () => {
  const r = fixture(),
    c = shared(r);
  for (const radius of [0, 31, NaN, Infinity])
    assert.throws(() => B.prepare(r, c, [50, 50], radius));
  const g = B.prepare(r, c, [50, 50], 8);
  assert.equal(B.validate(g, B.deform(g, [0, 0])).ok, false);
});
test("another interface of the same pair remains fixed and reversing the chain does not change a straight gesture", () => {
  const r = fixture((x, y) =>
      x > 44 && x < 56 && y > 40 && y < 60 ? 2 : x < 50 ? 0 : 1,
    ),
    c = r.geometry.chains.find(
      (c) =>
        c.left >= 0 &&
        c.right >= 0 &&
        c.raw.some((p) => p[0] === 50 && p[1] === 25),
    ),
    g = B.prepare(r, c, [50, 30], 30),
    patch = B.deform(g, [2, 0]);
  assert(g.frozen.size > 0);
  for (const i of g.frozen) assert.equal(patch.cm[i], r.cm[i]);
  assert.equal(B.validate(g, patch).ok, true);
  assert.equal(
    B.validate(g, B.deform(g, [8, 0])).ok,
    false,
    "Large gesture at this junction must be rejected",
  );
  const s = fixture(),
    chain = shared(s),
    reversed = {
      ...chain,
      raw: [...chain.raw].reverse(),
      points: [...chain.points].reverse(),
      left: chain.right,
      right: chain.left,
      start: chain.end,
      end: chain.start,
    };
  const a = B.prepare(s, chain, [50, 50], 10);
  s.geometry = { chains: [reversed] };
  const b = B.prepare(s, reversed, [50, 50], 10);
  assert.deepEqual(B.deform(a, [4, 0]).cm, B.deform(b, [4, 0]).cm);
});
