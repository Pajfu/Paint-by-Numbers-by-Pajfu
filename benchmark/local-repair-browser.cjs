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
    resolution === "1024" ? "local-repair" : "local-repair-" + resolution,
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
            const A = clone(raw);
            await prepareProduction(A);
            const C = clone(A);
            C.settings["paintability-mode"].value = "physical";
            C.repairReferenceCM = A.cm.slice();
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
            // Baseline A is assessed with the same physical QA without changing pixels.
            A.settings["paintability-mode"].value = "physical";
            const a = summary(A);
            await prepareProduction(C);
            const c = summary(C);
            let oldResult = cachedB;
            if (!cachedB) {
              const old = PBN.process(input.data, input.W, input.H, {
                ...input.options,
                minAreaMm2: 6.45,
                fieldsPerDm2: 41,
                maxFacets: undefined,
              });
              const B = {
                ...clone(raw),
                cm: old.cm,
                pal: old.pal,
                originalCM: old.originalCM,
              };
              B.settings["paintability-mode"].value = "physical";
              rf(B);
              const before = B.cm.slice();
              let pixels = 0;
              for (let pass = 0; pass < 24; pass++) {
                rf(B);
                const failed = productionProblems(B);
                if (!failed.length) break;
                const step = PBN.mergeUnreadable(
                  B.cm,
                  B.a,
                  B.pal,
                  failed,
                  B.protect,
                  Infinity,
                  Math.max(0, B.cm.length * 0.08 - pixels),
                  B.pri,
                  B.originalCM,
                  { px: B.px, brushMm: 1, minAreaMm2: 6.45 },
                );
                if (!step.merged) break;
                pixels += step.pixels;
              }
              oldResult = summary(B);
            }
            const cleanup = [];
            if (id === "portraits-01" && !cachedB) {
              for (const passes of [0, 1, 2, 3]) {
                const generated = PBN.process(input.data, input.W, input.H, {
                  ...input.options,
                  stripCleanupPasses: passes,
                });
                const sample = {
                  ...clone(raw),
                  cm: generated.cm,
                  pal: generated.pal,
                  originalCM: generated.originalCM,
                };
                await prepareProduction(sample);
                sample.settings["paintability-mode"].value = "physical";
                const measured = summary(sample);
                delete measured.image;
                cleanup.push({
                  passes,
                  quantizedComponents: PBN.facets(
                    generated.originalCM,
                    input.W,
                    input.H,
                  ).n,
                  ...measured,
                });
              }
              const generated = PBN.process(input.data, input.W, input.H, {
                ...input.options,
                refineColors: false,
              });
              const sample = {
                ...clone(raw),
                cm: generated.cm,
                pal: generated.pal,
                originalCM: generated.originalCM,
              };
              await prepareProduction(sample);
              sample.settings["paintability-mode"].value = "physical";
              const measured = summary(sample);
              delete measured.image;
              cleanup.push({ experiment: "refinement disabled", ...measured });
            }
            result = {
              id,
              W: raw.W,
              H: raw.H,
              A: a,
              B: oldResult,
              C: c,
              cleanup,
            };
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
      for (const key of ["A", "B", "C"]) {
        if (!result[key].image) continue;
        fs.writeFileSync(
          path.join(out, id + "-" + key + ".png"),
          Buffer.from(result[key].image, "base64"),
        );
        delete result[key].image;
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
        ...["A", "B", "C"].map(
          (k) =>
            k +
            ": " +
            result[k].fields +
            " fields, " +
            result[k].diagnostic.total +
            " issues",
        ),
      );
    }
    fs.writeFileSync(
      path.join(out, "gallery.html"),
      '<!doctype html><meta charset="utf-8"><style>body{font:16px sans-serif;background:#eee}section{display:flex}figure{width:33%;margin:4px}img{width:100%}</style><h1>A: baseline · B: poprzedni Physical · C: lokalna naprawa</h1>' +
        records
          .map(
            (r) =>
              "<h2>" +
              r.id +
              "</h2><section>" +
              ["A", "B", "C"]
                .map(
                  (k) =>
                    "<figure><figcaption>" +
                    k +
                    ": " +
                    r[k].fields +
                    " pól, " +
                    r[k].diagnostic.total +
                    ' problemów</figcaption><img src="' +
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
