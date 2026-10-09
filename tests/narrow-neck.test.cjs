const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
function shape(scale = 1, kind = "neck") {
  const W = 160 * scale,
    H = 80 * scale,
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const xx = Math.floor(x / scale),
        yy = Math.floor(y / scale),
        right = kind === "short" ? 66 : 95;
      const body =
        yy >= 10 &&
        yy < 70 &&
        ((xx >= 10 && xx < 65) || (kind !== "tail" && xx >= right && xx < 150));
      const bridge =
        xx >= 65 &&
        xx < (kind === "tail" ? 70 : right) &&
        (kind === "wide" ? yy >= 35 && yy < 45 : yy === 40);
      if (body || bridge) cm[y * W + x] = 1;
    }
  return {
    W,
    H,
    cm,
    px: 20 * scale,
    brushMm: 1,
    minFontPt: 4.5,
    num: { 0: 1, 1: 2 },
    pal: [
      { c: [80, 80, 80], l: [34, 0, 0] },
      { c: [160, 160, 160], l: [66, 0, 0] },
    ],
  };
}
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    (s, f) => ({ width: s.length * f * 0.7, height: f }),
    {},
    4.5,
  );
  r.quality = P.quality(r.a, r.labels, r.px, 1);
  return r.a.fields.find((f) => f.color === 1).id;
}
test("Long neck between substantial lobes is advisory and physical-scale consistent", () => {
  for (const scale of [1, 2, 3]) {
    const r = shape(scale),
      before = r.cm.slice(),
      id = refresh(r),
      d = Q.diagnose(r);
    assert.equal(r.quality.fields[id].substantialBrushCores, 2);
    assert.equal(r.quality.fields[id].narrowNeck, true);
    assert.ok(d.fields[id].warnings.includes("narrowNeck"));
    assert.deepEqual(d.fields[id].blocking, []);
    assert.equal(Q.terminalTails(r).has(id), false);
    r.protect = new Uint8Array(r.cm.length).fill(1);
    Q.consolidateRegions(
      r,
      (s, f) => ({ width: s.length * f * 0.7, height: f }),
      refresh,
    );
    assert.deepEqual(r.cm, before);
    assert.ok(r.protect.every((v) => v === 1));
  }
});
test("Wide connection, short pinch and short terminal tail are not bottlenecks", () => {
  for (const scale of [1, 2])
    for (const kind of ["wide", "short", "tail"]) {
      const r = shape(scale, kind),
        id = refresh(r);
      assert.equal(
        r.quality.fields[id].narrowNeck,
        false,
        kind + " scale " + scale,
      );
    }
});
test("Insufficient brush sampling is unknown, not a clear topology verdict", () => {
  const r = shape();
  r.px = 1;
  const id = refresh(r);
  assert.equal(r.quality.fields[id].narrowNeck, null);
});
test("Auxiliary lattice preserves the neck decision", () => {
  const r = shape();
  r.px = 10;
  const id = refresh(r);
  assert.equal(r.quality.brushSamplingScale, 2);
  assert.equal(r.quality.fields[id].narrowNeck, true);
});

test("A tiny side island and a ring with another wide route are not bottlenecks", () => {
  for (const kind of ["tiny", "alternate"]) {
    const r = shape();
    for (let y = 0; y < r.H; y++)
      for (let x = 0; x < r.W; x++) {
        if (kind === "tiny" && x >= 95)
          r.cm[y * r.W + x] = y >= 39 && y <= 41 && x < 98 ? 1 : 0;
        if (kind === "alternate" && y >= 10 && y < 20 && x >= 65 && x < 95)
          r.cm[y * r.W + x] = 1;
      }
    const id = refresh(r);
    assert.equal(r.quality.fields[id].narrowNeck, false, kind);
  }
});
