// Usage: node scripts/cli.cjs image.jpg output.svg [settings.json]
// Batch: node scripts/cli.cjs --batch jobs.json (array of input/output/settings).
const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  Paintability = require("../src/engine/paintability.js");
async function convert(input, output, settings = {}) {
  const widthCm = settings.widthCm || 45,
    heightCm = settings.heightCm || 45,
    px = settings.px || 10,
    W = Math.round(widthCm * px),
    H = Math.round(heightCm * px);
  if (![W, H].every((v) => Number.isInteger(v) && v > 0) || W * H > 10000000)
    throw Error("Image grid exceeds 10 million pixels.");
  const data = await sharp(input)
    .rotate()
    .resize(W, H, { fit: "cover" })
    .flatten({ background: "#fff" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const options = {
    colors: 20,
    seed: 42,
    px,
    detail: 3,
    maxFacets: settings.fieldsPerDm2 !== undefined ? undefined : 1500,
    brushMm: 1,
    palette: require("../palettes/picarta.json").colors,
    ...settings,
  };
  const baselineOptions = { ...options };
  if (baselineOptions.maxFacets === 0) baselineOptions.maxFacets = 100000;
  if (options.fieldsPerDm2 !== undefined && options.minAreaMm2 === undefined)
    options.minAreaMm2 = 6.45;
  delete baselineOptions.minAreaMm2;
  delete baselineOptions.fieldsPerDm2;
  const r = P.process(data, W, H, baselineOptions);
  const numberById = P.stableNumbers(r.pal),
    num = {};
  r.pal.forEach((p, i) => (num[i] = numberById[p.id]));
  Object.assign(r, {
    num,
    px,
    brushMm: options.brushMm,
    minFontPt: settings.minFontPt || 4.5,
    toleranceMm: settings.toleranceMm ?? 0.25,
  });
  const microMeasure = (t, f) => ({ width: t.length * f * 0.7, height: f });
  const microRefresh = (c) => {
    c.a = P.facets(c.cm, W, H, c.pri);
    c.geometry = P.geometry(c.a, W, H, (c.toleranceMm * px) / 10);
    c.labels = P.labels(
      c.a,
      c.geometry,
      c.cm,
      num,
      px,
      microMeasure,
      {},
      c.minFontPt,
    );
    c.quality = P.quality(c.a, c.labels, px, c.brushMm);
  };
  r.microfieldResolution = Paintability.resolveMicrofields(
    r,
    microMeasure,
    microRefresh,
  );
  // Without browser font metrics use a conservative 0.7 em width.
  const originalCM = r.originalCM || r.cm.slice();
  let a,
    g,
    labels,
    failed,
    repairPixels = 0;
  for (let pass = 0; pass <= 24; pass++) {
    a = P.facets(r.cm, W, H, options.pri);
    a.W = W;
    g = P.geometry(a, W, H, ((settings.toleranceMm ?? 0.25) * px) / 10);
    labels = P.labels(
      a,
      g,
      r.cm,
      num,
      px,
      (text, font) => ({ width: text.length * font * 0.7, height: font }),
      {},
      settings.minFontPt || 4.5,
    );
    failed = [
      ...new Set([
        ...labels.filter((l) => l.unresolved).map((l) => l.r),
        ...a.fields
          .filter((f) => a.best[f.id] < (options.brushMm * px) / 20)
          .map((f) => f.id),
      ]),
    ];
    if (!failed.length || pass === 24) break;
    const step = P.mergeUnreadable(
      r.cm,
      a,
      r.pal,
      failed,
      options.protect,
      Infinity,
      Math.max(0, W * H * 0.08 - repairPixels),
      options.pri,
      originalCM,
      null,
    );
    if (!step.merged) break;
    repairPixels += step.pixels;
  }
  if (options.minAreaMm2 !== undefined) {
    Object.assign(r, {
      num,
      px,
      brushMm: options.brushMm,
      minFontPt: settings.minFontPt || 4.5,
      toleranceMm: settings.toleranceMm ?? 0.25,
      repairReferenceCM: r.cm.slice(),
    });
    const state = {};
    for (let pass = 0; pass <= 24; pass++) {
      a = P.facets(r.cm, W, H, options.pri);
      g = P.geometry(a, W, H, (r.toleranceMm * px) / 10);
      const measure = (t, f) => ({ width: t.length * f * 0.7, height: f });
      labels = P.labels(a, g, r.cm, num, px, measure, {}, r.minFontPt);
      r.a = a;
      r.quality = P.quality(a, labels, px, options.brushMm, options);
      r.quality.paintabilityBudget = { minAreaMm2: options.minAreaMm2 };
      failed = Paintability.diagnose(r)
        .fields.filter((f) => f.blocking.length)
        .map((f) => f.id);
      if (!failed.length || pass === 24 || !r.quality.widthMetricReliable)
        break;
      const before = r.cm.slice(),
        readable = labels.filter((l) => !l.unresolved).map((l) => a.pos[l.r]);
      const step = Paintability.repairBatch(r, measure, state);
      if (!step.accepted.length) break;
      const candidateA = P.facets(r.cm, W, H, options.pri),
        candidateG = P.geometry(candidateA, W, H, (r.toleranceMm * px) / 10),
        candidateLabels = P.labels(
          candidateA,
          candidateG,
          r.cm,
          num,
          px,
          measure,
          {},
          r.minFontPt,
        ),
        unresolved = new Set(
          candidateLabels.filter((l) => l.unresolved).map((l) => l.r),
        );
      if (readable.some((i) => unresolved.has(candidateA.id[i]))) {
        r.cm.set(before);
        break;
      }
    }
  }
  if (failed.length)
    throw Error(
      `Eksport zablokowany: ${failed.length} pól nie mieści numeru lub pędzla. Użyj edytora do korekty; chronione detale nie zostały usunięte.`,
    );
  if (
    options.minAreaMm2 !== undefined &&
    !P.quality(a, labels, px, options.brushMm, options).widthMetricReliable
  )
    throw Error(
      "Eksport zablokowany: brak wiarygodnej oceny pędzla przy tej rozdzielczości.",
    );
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthCm}cm" height="${heightCm}cm" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="white"/>`;
  if (settings.fill !== false)
    s += g.paths
      .map(
        (l, i) =>
          `<path fill="${P.hex(r.pal[a.fields[i].color].c)}" fill-rule="evenodd" d="${P.pathData(l)}"/>`,
      )
      .join("");
  s +=
    `<g fill="none" stroke="#444" stroke-width="${0.022 * px}">` +
    g.chains
      .map((c) => `<path d="M${c.points.map((p) => p.join(" ")).join("L")}"/>`)
      .join("") +
    '</g><g text-anchor="middle" dominant-baseline="central" font-family="sans-serif">';
  s +=
    labels
      .map(
        (l) =>
          `<text transform="rotate(${l.angle || 0} ${l.x} ${l.y})" x="${l.x}" y="${l.y}" font-size="${l.font}" fill="${settings.fill !== false && r.pal[a.fields[l.r].color].c.reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0) < 140 ? "#fff" : "#222"}">${l.text}</text>`,
      )
      .join("") + "</g></svg>";
  fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  fs.writeFileSync(output, s);
  const report = {
    input,
    settings: options,
    stats: r.stats,
    quality: P.quality(a, labels, px, options.brushMm, options),
    palette: r.pal,
    numbers: num,
    unresolved: labels.filter((l) => l.unresolved),
    typography: "conservative 0.7em; browser uses measured text",
  };
  fs.writeFileSync(output + ".json", JSON.stringify(report, null, 2));
  return report;
}
if (require.main === module)
  (async () => {
    const args = process.argv.slice(2);
    if (args[0] === "--batch") {
      for (const job of JSON.parse(fs.readFileSync(args[1], "utf8")))
        await convert(job.input, job.output, job.settings);
    } else {
      if (args.length < 2)
        throw Error(
          "Usage: node scripts/cli.cjs input.jpg output.svg [settings.json]",
        );
      console.log(
        await convert(
          args[0],
          args[1],
          args[2] ? JSON.parse(fs.readFileSync(args[2], "utf8")) : {},
        ),
      );
    }
  })().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { convert };
