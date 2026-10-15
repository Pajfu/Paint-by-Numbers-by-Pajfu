const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  sharp = require("sharp");
const P = require("../src/engine/core.js"),
  old = require(
    path.resolve("benchmark/outputs/performance-stages/src/engine/core.js"),
  ),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
(async () => {
  const cases = [];
  for (const id of ["cats-01", "portraits-01"]) {
    const file = "benchmark/images/" + id + ".jpg";
    if (!fs.existsSync(file)) continue;
    const { data, info } = await sharp(file)
      .resize({ width: 384, height: 384, fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    cases.push({ id, W: info.width, H: info.height, data });
  }
  const W = 384,
    H = 320;
  cases.push({
    id: "texture",
    W,
    H,
    data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : (Math.imul(i, 1664525) >>> 9) % 256,
    ),
  });
  let seed = 42;
  cases.push({
    id: "unique-noise",
    W,
    H,
    data: Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return i % 4 === 3 ? 255 : seed >>> 24;
    }),
  });
  const rows = [];
  cases.push({
    id: "large-regions",
    W: 1024,
    H: 1024,
    labelCell: 512,
    data: Uint8ClampedArray.from({ length: 1024 * 1024 * 4 }, (_, i) =>
      i % 4 === 3
        ? 255
        : Math.floor((Math.floor(i / 4) % 1024) / 512) * 100 + 50,
    ),
  });
  for (const c of cases) {
    const L = new Float32Array(c.W * c.H * 3);
    for (let i = 0; i < c.W * c.H; i++)
      L.set(P.lab(Array.from(c.data.subarray(i * 4, i * 4 + 3))), i * 3);
    const options = { seed: 42, colors: 30 };
    for (const module of [old, P])
      module.quantize(c.data, c.W, c.H, options, L);
    let expected;
    for (const mode of ["before", "after", "after", "before"]) {
      const start = performance.now(),
        q = (mode === "before" ? old : P).quantize(
          c.data,
          c.W,
          c.H,
          options,
          L,
        ),
        ms = performance.now() - start,
        digest = hash(JSON.stringify(q));
      expected ||= digest;
      assert.equal(digest, expected);
      rows.push({ id: c.id, mode, ms, hash: digest });
    }
    const cm = Uint8Array.from(
        { length: c.W * c.H },
        (_, i) =>
          (Math.floor((i % c.W) / (c.labelCell || 32)) +
            Math.floor(Math.floor(i / c.W) / (c.labelCell || 32))) %
          3,
      ),
      a = P.facets(cm, c.W, c.H),
      g = P.geometry(a, c.W, c.H, 0),
      num = { 0: 6, 1: 9, 2: 12 };
    let labels;
    for (const mode of ["before", "after", "after", "before"]) {
      let measureCalls = 0;
      const measure = (_t, f) => {
        measureCalls++;
        return { width: f * 0.7, height: f };
      };
      const start = performance.now(),
        q = (mode === "before" ? old : P).labels(
          a,
          g,
          cm,
          num,
          20,
          measure,
          {},
          4.5,
        ),
        ms = performance.now() - start,
        digest = hash(JSON.stringify(q));
      labels ||= digest;
      assert.equal(digest, labels);
      rows.push({ id: c.id + "-labels", mode, ms, measureCalls, hash: digest });
    }
  }
  fs.writeFileSync(
    "benchmark/performance-core-results.json",
    JSON.stringify(
      {
        scope:
          "Exact palette/assignment and label placement A/B, public images and synthetic texture, separate phases, not total generation",
        sourceHash: hash(fs.readFileSync("src/engine/core.js")),
        rows,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify(rows));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
