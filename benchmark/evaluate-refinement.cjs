const fs = require("fs"),
  path = require("path"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  palette = require("../palettes/default.json").colors;
(async () => {
  const records = [],
    local = process.env.PBN_LOCAL === "1",
    manifest = JSON.parse(
      fs
        .readFileSync(
          "benchmark/" + (local ? "local-manifest.json" : "manifest.json"),
          "utf8",
        )
        .replace(/^\uFEFF/, ""),
    );
  for (const image of manifest) {
    const ratio = local ? image.width / image.height : 1,
      W = Math.round(ratio >= 1 ? 256 : 256 * ratio),
      H = Math.round(ratio >= 1 ? 256 / ratio : 256),
      data = await sharp(path.resolve("benchmark", image.file))
        .rotate()
        .resize(W, H)
        .flatten({ background: "#fff" })
        .blur(0.5)
        .ensureAlpha()
        .raw()
        .toBuffer(),
      r = P.process(data, W, H, {
        colors: 20,
        seed: 42,
        detail: 3,
        px: 256 / 45,
        brushMm: 1,
        maxFacets: 1500,
        palette,
        refineColors: false,
      }),
      a = P.facets(r.cm, W, H),
      L = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++)
      L.set(P.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]), i * 3);
    const before = r.cm.slice(),
      change = P.refineFieldColors(r.cm, W, H, r.pal, L),
      b = P.facets(r.cm, W, H);
    if (change.colorErrorGain < 0 || b.n > a.n)
      throw Error("Refinement regression");
    records.push({
      id: image.id,
      ...change,
      beforeFields: a.n,
      afterFields: b.n,
    });
    if (local) {
      for (const [name, cm] of [
        ["before", before],
        ["after", r.cm],
      ]) {
        const rgb = Buffer.alloc(W * H * 3);
        for (let i = 0; i < cm.length; i++) rgb.set(r.pal[cm[i]].c, i * 3);
        await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
          .png()
          .toFile(
            "benchmark/outputs/default-palette/" +
              image.id +
              "-refine-" +
              name +
              ".png",
          );
      }
    }
    console.log(image.id, change);
  }
  fs.writeFileSync(
    "benchmark/" + (local ? "local-" : "") + "refinement-results.json",
    JSON.stringify(records, null, 2),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
