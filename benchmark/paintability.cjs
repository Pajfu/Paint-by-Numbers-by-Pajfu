// Core-only controlled comparison; no MediaPipe, UI readability repair or private images.
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const sharp = require("sharp"),
  P = require("../src/engine/core.js");
const root = path.resolve(__dirname, "..");
const base = "55620b8d35e775e2b42f2a2bc4daca37af7a4439";
const context = { module: { exports: {} } };
vm.runInNewContext(
  execFileSync("git", ["show", base + ":src/engine/core.js"], {
    cwd: root,
    encoding: "utf8",
  }),
  context,
);
const baseline = context.module.exports;
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const report = {
  baseline: base,
  coreSha256: hash(path.join(root, "src/engine/core.js")),
  scope:
    "Preliminary core-only smoke benchmark. Public thumbnails resampled to 1024/2000 to isolate raster effects, not extra source detail. No semantic detector or production label repair. Not a production quality verdict.",
  canvasCm: [45, 65],
  minAreaMm2: 16 * (650 / 1024) ** 2,
  brushMm: 1,
  typography:
    "Conservative 0.7em, 4.5pt. Current evaluator applied equally to both engines.",
  records: [],
  complete: false,
};
const out = path.join(__dirname, "paintability-smoke.json");
const persist = () =>
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
(async () => {
  for (const id of ["portraits-01", "dogs-01"])
    for (const resolution of [1024, 2000]) {
      const W = Math.round((45 * resolution) / 65),
        H = resolution,
        px = resolution / 65;
      const file = path.join(__dirname, "images", id + ".jpg");
      const data = await sharp(file)
        .rotate()
        .resize(W, H, { fit: "cover" })
        .ensureAlpha()
        .raw()
        .toBuffer();
      for (const budget of ["baseline", 800, 1200, 1600, "auto"]) {
        const options = {
          px,
          colors: 30,
          seed: 42,
          brushMm: 1,
          palette: require("../palettes/picarta.json").colors,
          ...(budget === "baseline"
            ? {
                minFacetPixels: resolution === 1024 ? 16 : 13,
                maxFacets: 100000,
              }
            : {
                minAreaMm2: report.minAreaMm2,
                fieldsPerDm2: 41,
                ...(budget === "auto" ? {} : { maxFacets: budget }),
              }),
        };
        const engine = budget === "baseline" ? baseline : P,
          r = engine.process(data, W, H, options);
        const a = P.facets(r.cm, W, H),
          g = P.geometry(a, W, H, (0.25 * px) / 10);
        const numbers = P.stableNumbers(r.pal),
          num = Object.fromEntries(r.pal.map((p, i) => [i, numbers[p.id]]));
        const labels = P.labels(
          a,
          g,
          r.cm,
          num,
          px,
          (t, f) => ({ width: t.length * f * 0.7, height: f }),
          {},
          4.5,
        );
        const q = P.quality(a, labels, px, 1, {
          minAreaMm2: report.minAreaMm2,
        });
        let delta = 0;
        const pixels = Buffer.alloc(W * H * 3);
        for (let i = 0; i < r.cm.length; i++) {
          const c = r.pal[r.cm[i]];
          delta += Math.sqrt(
            P.delta2(
              P.lab([data[4 * i], data[4 * i + 1], data[4 * i + 2]]),
              c.l,
            ),
          );
          for (let j = 0; j < 3; j++) pixels[i * 3 + j] = c.c[j];
        }
        const image = path.join(
          __dirname,
          "outputs",
          "paintability",
          `${id}-${resolution}-${budget}.png`,
        );
        fs.mkdirSync(path.dirname(image), { recursive: true });
        await sharp(pixels, { raw: { width: W, height: H, channels: 3 } })
          .png()
          .toFile(image);
        let shortSegments = 0,
          segments = 0;
        for (const c of g.chains)
          for (let i = 1; i < c.points.length; i++) {
            segments++;
            if (
              (Math.hypot(
                c.points[i][0] - c.points[i - 1][0],
                c.points[i][1] - c.points[i - 1][1],
              ) *
                10) /
                px <
              0.5
            )
              shortSegments++;
          }
        const { fields, ...summary } = q;
        report.records.push({
          id,
          inputSha256: hash(file),
          resolution,
          budget,
          deltaE76: delta / r.cm.length,
          usedColors: new Set(r.cm).size,
          ...summary,
          meanPerimeterAreaRatio:
            fields.reduce((s, f) => s + f.perimeterAreaRatio, 0) /
            fields.length,
          targetFacets: r.stats.paintabilityBudget?.targetFacets ?? null,
          overBudget: r.stats.paintabilityBudget?.overBudget ?? null,
          semanticConflicts: null, // no detector: do not claim zero semantic loss
          contourPoints: g.points,
          segments,
          segmentsBelowHalfMm: shortSegments,
          smoothingDeviationMm: null, // no new smoother or deviation evaluator in this stage
        });
        persist();
        console.log(
          id,
          resolution,
          budget,
          "fields",
          a.n,
          "deltaE",
          report.records.at(-1).deltaE76.toFixed(3),
        );
      }
    }
  report.complete = true;
  persist();
})().catch((e) => {
  persist();
  console.error(e);
  process.exitCode = 1;
});
