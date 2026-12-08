const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const pal = [40, 80, 120, 160, 200].map((v) => ({
  c: [v, v, v],
  l: P.lab([v, v, v]),
}));
const W = 20,
  H = 20,
  cm = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 10; x < W; x++) cm[y * W + x] = 1;
const a = P.facets(cm, W, H),
  oldRadius = Math.max(...a.best);
const union = cm.slice().fill(1),
  fresh = P.facets(union, W, H);
assert.ok(fresh.best[0] > oldRadius);
// Instrument the actual current reducer in an isolated VM, without modifying files.
let code = fs.readFileSync(require.resolve("../src/engine/core.js"), "utf8");
const begin = code.indexOf("  function reduce("),
  end = code.indexOf("  function semanticNoiseCleanup", begin);
const local = code
  .slice(begin, end)
  .replace(
    "        source.active = false;",
    "        opts.auditAbsorb?.({source,target,a,cm});\n        source.active = false;",
  );
code = code.slice(0, begin) + local + code.slice(end);
const ctx = { module: { exports: {} }, console };
vm.runInNewContext(code, ctx);
let trace;
ctx.module.exports.reduce(cm, W, H, pal, {
  px: 20,
  minFacetPixels: 201,
  maxFacets: 100000,
  auditAbsorb: ({ source, target, a, cm }) => {
    trace = {
      recordedRadius: target.radius,
      freshRadius: Math.max(...P.facets(cm, W, H).best),
      changedPixelsStillHaveOldId: 0,
    };
    for (let i = 0; i < cm.length; i++)
      if (a.id[i] === source.id && cm[i] === target.color)
        trace.changedPixelsStillHaveOldId++;
  },
});
assert.equal(
  trace.recordedRadius,
  null,
  "Area-only reducer explicitly invalidates unused radius",
);
assert.equal(trace.changedPixelsStillHaveOldId, 0);
const data = new Uint8ClampedArray(20 * 20 * 4);
for (let i = 0; i < 400; i++) {
  const c = (i % 2) ^ (Math.floor(i / 20) % 2) ? 40 : 200;
  data.set([c, c, c, 255], i * 4);
}
const quant = P.quantize(data, 20, 20, {
    colors: 2,
    palette: [pal[0], pal[4]],
    seed: 42,
  }),
  qa = P.facets(quant.cm, 20, 20);
assert.equal(qa.n, 400);
const result = {
  staleRadius: trace,
  pixelwiseCheckerboard: {
    pixels: 400,
    fields: qa.n,
    singletons: qa.fields.filter((f) => f.area === 1).length,
  },
  radiusUnion: { before: oldRadius, after: fresh.best[0] },
};
fs.mkdirSync("benchmark/outputs/design-audit", { recursive: true });
fs.writeFileSync(
  "benchmark/outputs/design-audit/synthetic.json",
  JSON.stringify(result, null, 2),
);
console.log(result);
