// Private outputs stay ignored. Same raster, palette, masks and glyph measurement for A/B/C.
const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright");
const crypto = require("node:crypto");
const root = path.join(__dirname, ".."),
  resolution = process.env.PBN_RESOLUTION || "1024",
  out = path.join(
    __dirname,
    "outputs",
    resolution === "1024" ? "microfield" : "microfield-" + resolution,
  );
fs.mkdirSync(out, { recursive: true });
const sourceHash = crypto
  .createHash("sha256")
  .update(fs.readFileSync(path.join(root, "malowanie-po-numerach.html")))
  .digest("hex");
const all = [
  ...require("./manifest.json").map((r) => ({ ...r, file: r.file })),
  ...(fs.existsSync(path.join(__dirname, "local-pairs.json"))
    ? require("./local-pairs.json").records.map((r) => ({
        ...r,
        file: r.input.file,
      }))
    : []),
];
const ids = (
  process.env.PBN_IDS || "portraits-01,dogs-01,cats-01,picarta-7,picarta-10"
).split(",");
const reuse = process.env.PBN_REUSE_OLD === "1";
const cachedRecords = reuse
  ? ["first-cases.json", "remaining-cases.json", "results.json"].flatMap(
      (name) =>
        fs.existsSync(path.join(out, name))
          ? JSON.parse(fs.readFileSync(path.join(out, name), "utf8"))
          : [],
    )
  : [];
(async () => {
  const b = await chromium.launch({
      headless: true,
      channel: process.env.PBN_BROWSER || "msedge",
    }),
    records = [];
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(300000);
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    await p.evaluate(() => {
      const real = runEngine;
      runEngine = async (data, W, H, options) => {
        globalThis.benchmarkInput = { data: data.slice(), W, H, options };
        return real(data, W, H, options);
      };
    });
    for (const id of ids) {
      const item = all.find((r) => r.id === id);
      if (!item) throw Error(id);
      const seq = await p.evaluate(() => imgSeq);
      await p.locator("#fi").setInputFiles(path.resolve(__dirname, item.file));
      await p.waitForFunction((n) => imgSeq > n, seq);
      console.log("START", id);
      const result = await p.evaluate(
        async ({ id, resolution, cachedB }) => {
          $("size").value = "45x55";
          $("production-profile").value = resolution;
          $("production-profile").onchange();
          $("paintability-mode").value = "legacy";
          $("max-facets").value = "100000";
          $("sc").value =
            id.startsWith("dogs") || id.startsWith("cats")
              ? "animals"
              : "people";
          const [w, h] = dm("45x55", false),
            ratio = img.naturalWidth / img.naturalHeight;
          crop.z = Math.min(1, ratio / (w / h), w / h / ratio);
          dc();
          let result;
          await exclusive(async () => {
            const raw = await build(42, outputPx()),
              input = benchmarkInput;
            const clone = (r) => ({
              ...r,
              cm: r.cm.slice(),
              settings: structuredClone(r.settings),
              numberById: r.numberById ? { ...r.numberById } : undefined,
            });
            const base = PBN.process(input.data, input.W, input.H, {
              ...input.options,
              microfieldCleanup: false,
              stripCleanupPasses: 0,
            });
            const A = {
              ...clone(raw),
              cm: base.cm,
              pal: base.pal,
              originalCM: base.originalCM,
            };
            A.settings["paintability-mode"].value = "physical";
            const summary = (r) => {
              rf(r);
              const d = Paintability.diagnose(r, r.repairBlocked),
                L = PBN.lab;
              let delta = 0,
                weighted = 0,
                weight = 0,
                changed = 0;
              for (let i = 0; i < r.cm.length; i++) {
                const e = Math.sqrt(
                    PBN.delta2(
                      L(Array.from(input.data.slice(i * 4, i * 4 + 3))),
                      r.pal[r.cm[i]].l,
                    ),
                  ),
                  wt = r.pri?.[i] >= 3 ? 4 : 1;
                delta += e;
                weighted += e * wt;
                weight += wt;
                if (r.pal[r.cm[i]].id !== A.pal[A.cm[i]].id) changed++;
              }
              return {
                fields: r.a.n,
                areaCounts: Object.fromEntries(
                  [1, 2, 3, 6.45].map((t) => [
                    t,
                    r.quality.fields.filter((f) => f.areaMm2 < t).length,
                  ]),
                ),
                labelCoverage: r.quality.labelCoverage,
                diagnostic: d,
                area: r.quality.areaMm2,
                labelFitMarginsMm: r.labels.map((l) => l.fitMarginMm ?? null),
                deltaE: delta / r.cm.length,
                semanticWeightedDeltaE: weighted / weight,
                changedFraction: changed / r.cm.length,
                repair: r.productionRepair,
                brushKnown: r.quality.widthMetricReliable,
                image: paint(r, 1, "done").toDataURL().split(",")[1],
              };
            };
            const samples = {};
            for (const [key, options] of Object.entries({
              before: { microfieldCleanup: false, stripCleanupPasses: 0 },
              hard25: { hardMinAreaMm2: 2.5, stripCleanupPasses: 0 },
              hard275: { hardMinAreaMm2: 2.75, stripCleanupPasses: 0 },
              hard30: { hardMinAreaMm2: 3, stripCleanupPasses: 0 },
              old1: { microfieldCleanup: false, stripCleanupPasses: 1 },
              old2: { microfieldCleanup: false, stripCleanupPasses: 2 },
              old3: { microfieldCleanup: false, stripCleanupPasses: 3 },
            })) {
              const generated = PBN.process(input.data, input.W, input.H, {
                ...input.options,
                ...options,
              });
              const sample = {
                ...clone(A),
                cm: generated.cm,
                pal: generated.pal,
                originalCM: generated.originalCM,
              };
              samples[key] = {
                ...summary(sample),
                cleanup: generated.stats.microfields,
                noisePixels: generated.stats.semanticNoise,
              };
            }
            result = { id, W: raw.W, H: raw.H, samples };
          });
          if (!result) throw Error($("st").textContent);
          return result;
        },
        {
          id,
          resolution,
          cachedB: cachedRecords.filter((r) => r.id === id).at(-1)?.B || null,
        },
      );
      for (const key of Object.keys(result.samples)) {
        if (!result.samples[key].image) continue;
        fs.writeFileSync(
          path.join(out, id + "-" + key + ".png"),
          Buffer.from(result.samples[key].image, "base64"),
        );
        delete result.samples[key].image;
      }
      result.sourceHash = sourceHash;
      result.resolution = resolution;
      records.push(result);
      fs.writeFileSync(
        path.join(out, "results.json"),
        JSON.stringify(records, null, 2),
      );
      console.log(
        "DONE",
        id,
        Object.fromEntries(
          Object.entries(result.samples).map(([k, v]) => [
            k,
            [v.fields, v.diagnostic.counts.unresolvedLabel, v.areaCounts],
          ]),
        ),
      );
    }
    fs.writeFileSync(
      path.join(out, "gallery.html"),
      '<meta charset="utf-8"><style>section{display:flex}figure{width:33%;margin:4px}img{width:100%}</style><h1>Bez lokalnej naprawy: przed / cleanup 2.75 / stary 2x</h1>' +
        records
          .map(
            (r) =>
              "<h2>" +
              r.id +
              "</h2><section>" +
              ["before", "hard275", "old2"]
                .map(
                  (k) =>
                    "<figure>" +
                    k +
                    '<img src="' +
                    r.id +
                    "-" +
                    k +
                    '.png"></figure>',
                )
                .join("") +
              "</section>",
          )
          .join(""),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
