const fs = require("fs"),
  vm = require("vm"),
  cp = require("child_process"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  palette = require("../palettes/default.json").colors;
const beforeModule = new (require("node:module"))(__filename);
beforeModule._compile(
  cp.execFileSync("git", ["show", "01d7435:src/engine/core.js"], {
    encoding: "utf8",
  }),
  __filename,
);
const old = beforeModule.exports;
(async () => {
  const records = [];
  for (const id of ["cats-01", "portraits-01", "landscapes-01"]) {
    const data = await sharp("benchmark/images/" + id + ".jpg")
        .resize(128, 128)
        .ensureAlpha()
        .raw()
        .toBuffer(),
      options = { palette, colors: 20, seed: 42 },
      start = performance.now(),
      a = old.quantize(data, 128, 128, options),
      beforeMs = performance.now() - start,
      t = performance.now(),
      b = P.quantize(data, 128, 128, options),
      afterMs = performance.now() - t;
    const same =
      JSON.stringify(a.pal.map((p) => p.c)) ===
        JSON.stringify(b.pal.map((p) => p.c)) &&
      a.cm.every((v, i) => v === b.cm[i]);
    if (!same) throw Error("Optimization changed result: " + id);
    records.push({ id, beforeMs, afterMs, same });
    console.log(records.at(-1));
  }
  fs.writeFileSync(
    "benchmark/default-palette-optimization.json",
    JSON.stringify(records, null, 2),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
