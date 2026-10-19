// Additional quality comparison: V2 is capped at the reference's measured field count.
const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  E = require("./evaluator-v1.cjs");
(async () => {
  const manifest = JSON.parse(
      fs
        .readFileSync(path.join(__dirname, "manifest.json"), "utf8")
        .replace(/^\uFEFF/, ""),
    ),
    baseline = require("./picarta-results.json"),
    palette = require("../palettes/default.json").colors,
    records = [];
  for (const image of manifest) {
    const W = 256,
      H = 256,
      px = 256 / 45,
      data = await sharp(path.resolve(__dirname, image.file))
        .rotate()
        .resize(W, H, { fit: "cover" })
        .flatten({ background: "#fff" })
        .blur(0.5)
        .ensureAlpha()
        .raw()
        .toBuffer();
    for (const seed of [42, 73]) {
      const reference = baseline.records.find(
        (r) => r.id === image.id && r.seed === seed && r.engine === "reference",
      );
      if (!reference || reference.error) throw Error("Missing reference");
      const r = P.process(data, W, H, {
          colors: 20,
          seed,
          px,
          detail: 3,
          brushMm: 1,
          maxFacets: reference.facets,
          palette,
        }),
        a = E.facets(r.cm, W, H),
        g = E.geometry(a, W, H, (0.25 * px) / 10);
      a.W = W;
      const labels = E.labels(
        a,
        g,
        r.cm,
        Object.fromEntries(r.pal.map((_, i) => [i, i + 1])),
        px,
        (t, f) => ({ width: t.length * f * 0.7, height: f }),
      );
      let error = 0;
      for (let i = 0; i < W * H; i++)
        error += Math.sqrt(
          P.delta2(
            P.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]),
            r.pal[r.cm[i]].l,
          ),
        );
      records.push({
        id: image.id,
        seed,
        referenceFields: reference.facets,
        referenceDeltaE76: reference.deltaE76,
        ...E.quality(a, labels, px, 1),
        deltaE76: error / (W * H),
      });
    }
  }
  fs.writeFileSync(
    path.join(__dirname, "picarta-matched-fields.json"),
    JSON.stringify(
      {
        note: "Supplementary experiment; field budget is taken from the measured reference result for each image and seed. Both use the same 117-color inventory and request 20 colors. This does not replace the default-settings benchmark or a blind visual evaluation.",
        records,
      },
      null,
      2,
    ),
  );
  const mean = (k) => records.reduce((s, r) => s + r[k], 0) / records.length;
  console.log({
    runs: records.length,
    referenceDelta: mean("referenceDeltaE76"),
    v2Delta: mean("deltaE76"),
    referenceFields: mean("referenceFields"),
    v2Fields: mean("facets"),
    nofit: mean("unresolvedLabels"),
  });
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
