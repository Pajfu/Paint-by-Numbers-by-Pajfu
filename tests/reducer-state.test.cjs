const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  vm = require("node:vm"),
  P = require("../src/engine/core.js");
// Observe the actual reducer without adding a production instrumentation API.
function instrument(hooks) {
  let code = fs.readFileSync(require.resolve("../src/engine/core.js"), "utf8");
  const start = code.indexOf("  function reduce("),
    end = code.indexOf("  function semanticNoiseCleanup", start);
  let reducer = code.slice(start, end);
  reducer = reducer.replace(
    "        changed++;",
    "        changed++;\n        hooks.union({a,nodes,cm,W,H,target,source});",
  );
  reducer = reducer.replace(
    "        if (!pixelMode) refreshRadius(f);",
    "        if (!pixelMode) { refreshRadius(f); hooks.radius({a,f,cm,W,H}); }",
  );
  const context = { module: { exports: {} }, hooks };
  vm.runInNewContext(code.slice(0, start) + reducer + code.slice(end), context);
  return context.module.exports;
}
const palette = [40, 80, 120, 160].map((v) => ({
  c: [v, v, v],
  l: P.lab([v, v, v]),
}));
test("Every reducer union updates ownership, bounding box and graph contacts", () => {
  let unions = 0,
    radii = 0;
  const engine = instrument({
    union({ a, nodes, cm, W, H, target, source }) {
      unions++;
      assert.equal(target.radius, null);
      assert.equal(source.active, false);
      for (const n of nodes.filter((n) => n.active)) {
        const pixels = [];
        for (let p = 0; p < cm.length; p++)
          if (a.id[p] === n.id) pixels.push(p);
        assert.equal(pixels.length, n.area);
        assert.ok(pixels.every((p) => cm[p] === n.color));
        const bbox = [W, H, 0, 0],
          contacts = new Map();
        let perimeter = 0;
        for (const p of pixels) {
          const x = p % W,
            y = Math.floor(p / W);
          bbox[0] = Math.min(bbox[0], x);
          bbox[1] = Math.min(bbox[1], y);
          bbox[2] = Math.max(bbox[2], x);
          bbox[3] = Math.max(bbox[3], y);
          for (const q of [
            x ? p - 1 : -1,
            x < W - 1 ? p + 1 : -1,
            y ? p - W : -1,
            y < H - 1 ? p + W : -1,
          ])
            if (q < 0 || a.id[q] !== n.id) {
              perimeter++;
              if (q >= 0)
                contacts.set(a.id[q], (contacts.get(a.id[q]) || 0) + 1);
            }
        }
        assert.deepEqual(Array.from(n.bbox), bbox);
        assert.equal(n.perimeter, perimeter);
        assert.deepEqual(
          Array.from(n.neighbors, (pair) => Array.from(pair)).sort(),
          [...contacts].sort(),
        );
      }
    },
    radius({ a, f, cm, W, H }) {
      radii++;
      const fresh = P.facets(cm, W, H),
        id = fresh.id[a.pos[f.id]];
      // a.pos is an original seed and remains within the growing recipient.
      assert.ok(Math.abs(f.radius - fresh.best[id]) < 1e-5);
    },
  });
  const W = 24,
    H = 20,
    random = P.random(234),
    cm = Uint8Array.from({ length: W * H }, () => Math.floor(random() * 4));
  engine.reduce(cm, W, H, palette, { px: 10, detail: 5, maxFacets: 100000 });
  assert.ok(unions > 100);
  assert.ok(radii > 100);
});
test("Reducer cannot bridge into a manually locked component through an unprotected boundary pixel", () => {
  const W = 12,
    H = 8,
    cm = new Uint8Array(W * H),
    protect = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 7; x < W; x++) cm[y * W + x] = 2;
  cm[3 * W + 6] = 1;
  protect[0] = 1;
  const before = cm.slice();
  P.reduce(cm, W, H, palette, {
    px: 10,
    minFacetPixels: 2,
    maxFacets: 100000,
    protect,
  });
  for (let p = 0; p < cm.length; p++)
    if (before[p] === 0) assert.equal(cm[p], 0);
  assert.notEqual(
    cm[3 * W + 6],
    0,
    "A locked field cannot grow through a merge",
  );
});
