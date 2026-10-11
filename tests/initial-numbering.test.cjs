const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
function fixture() {
  const W = 32,
    H = 20,
    cm = new Uint8Array(W * H);
  for (const x of [4, 10, 16])
    for (let y = 5; y < 7; y++)
      for (let xx = x; xx < x + 2; xx++) cm[y * W + xx] = 10;
  const a = P.facets(cm, W, H),
    g = P.geometry(a, W, H, 0),
    pal = Array.from({ length: 11 }, (_, i) => ({ id: "paint" + i }));
  return {
    cm,
    a,
    g,
    pal,
    numbers: Object.fromEntries(pal.map((p, i) => [p.id, i + 1])),
  };
}
test("Initial numbering rescues small fields with actual digits without changing pixels", () => {
  const { cm, a, g, pal, numbers } = fixture(),
    before = cm.slice(),
    saved = { ...numbers };
  const r = P.initialLabelNumbers(
    a,
    g,
    cm,
    pal,
    numbers,
    10,
    (s, f) => ({ width: s.length * 1.1, height: f }),
    4.5,
  );
  assert.equal(r.accepted, true);
  assert.equal(r.before, 3);
  assert.equal(r.after, 0);
  assert.equal(r.numberById.paint10, 1);
  assert.deepEqual(cm, before);
  assert.deepEqual(numbers, saved);
  assert.equal(new Set(Object.values(r.numberById)).size, 11);
});
test("Actual digit verification rejects a proposal that breaks a previously readable field", () => {
  const { cm, a, g, pal, numbers } = fixture();
  const r = P.initialLabelNumbers(
    a,
    g,
    cm,
    pal,
    numbers,
    10,
    (s, f) => ({ width: s === "2" ? 1000 : s.length * 1.1, height: f }),
    4.5,
  );
  assert.equal(r.accepted, false);
  assert.equal(r.before, r.after);
  assert.equal(r.numberById, numbers);
});
test("rf preserves saved project numbers and only optimizes initial numbering once", () => {
  const fs = require("node:fs"),
    vm = require("node:vm");
  const source = fs.readFileSync(
    require.resolve("../src/export/vector.js"),
    "utf8",
  );
  let calls = 0;
  const context = {
    PBN: {
      ...P,
      initialLabelNumbers(...args) {
        calls++;
        return P.initialLabelNumbers(...args);
      },
    },
    hex: (c) => c.join(""),
    lab: (...c) => P.lab(c),
    document: {
      createElement: () => ({
        getContext: () => ({
          measureText: (t) => ({
            width: t.length * 1.1,
            actualBoundingBoxAscent: 0,
            actualBoundingBoxDescent: 0,
          }),
        }),
      }),
    },
  };
  vm.createContext(context);
  const adaptiveSource = fs.readFileSync(
    require.resolve("../src/export/adaptive.js"),
    "utf8",
  );
  vm.runInContext(
    adaptiveSource.slice(
      0,
      adaptiveSource.indexOf('$("adaptive-contour-apply")'),
    ),
    context,
  );
  vm.runInContext(
    source.slice(
      source.indexOf("function rf("),
      source.indexOf("\nfunction ", source.indexOf("function rf(") + 1),
    ),
    context,
  );
  const { cm, pal, numbers } = fixture();
  pal.forEach((p, i) => {
    p.c = [i * 20, i * 20, i * 20];
    p.l = P.lab(p.c);
  });
  const r = { cm, W: 32, H: 20, pal, px: 10, minFontPt: 4.5, brushMm: 1 };
  context.rf(r);
  assert.equal(calls, 1);
  const assigned = { ...r.numberById };
  context.rf(r);
  assert.equal(calls, 1);
  assert.deepEqual({ ...r.numberById }, assigned);
  const loaded = { ...r, numberById: { ...numbers } };
  context.rf(loaded);
  assert.equal(calls, 1);
  assert.deepEqual({ ...loaded.numberById }, numbers);
});
