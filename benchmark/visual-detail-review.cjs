// Local references only. Public output contains scalar metrics, never images/maps/paths.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright"),
  sharp = require("sharp");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/optimization-review/visual-detail"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const config = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "outputs/reference-repair-check/cases-private.json"),
    ),
  ),
  ids = process.argv.slice(2).length
    ? process.argv.slice(2)
    : ["additional-7", "picarta-15"];
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    rows = [];
  try {
    for (const id of ids) {
      if (!/^[a-z0-9-]+$/.test(id)) throw Error("Invalid reference ID");
      const item = config.cases.find((v) => v.id === id);
      if (!item) throw Error("Reference not configured");
      const file = path.resolve(root, config.inputRoot, item.file),
        p = await browser.newPage(),
        pageErrors = [];
      p.on("pageerror", (e) => pageErrors.push(e.message));
      try {
        await p.goto(
          pathToFileURL(path.join(root, "malowanie-po-numerach.html")).href,
        );
        await p.locator("#fi").setInputFiles(file);
        await p.waitForFunction(() => !!img);
        await p.evaluate((item) => {
          $("size").value = item.size;
          $("land").checked = item.land;
          tf();
          $("nc").value = "30";
          $("production-profile").value = "1024";
          $("smoothing").value = "adaptive";
          $("tolerance-mm").value = "1.2";
          $("seed").value = "42";
          $("field-budget-mode").value = "auto";
          // Keep quantization/palette/detection identical, bypass recommendation events.
          window.detailReview = [];
          const originalBuild = build;
          build = async (...args) => {
            const r = await originalBuild(...args);
            detailReview.push({
              cm: r.cm.slice(),
              original: r.originalCM.slice(),
              pri: r.pri.slice(),
              pal: r.pal,
              visual: structuredClone(r.stats.visualDetail),
              stages: structuredClone(r.stats.stageTimings),
            });
            return r;
          };
        }, item);
        const variants = [];
        for (const level of [3, 5]) {
          console.log("START " + id + " level " + level);
          const result = await p.evaluate(async (level) => {
            $("dt").value = String(level);
            upd();
            await exclusive(gen);
            if (
              !R?.generationTiming ||
              R.stats.visualDetail?.policy.level !== level
            )
              throw Error($("st").textContent);
            const ready = productionReady(R, true),
              micro = Paintability.microfieldMetrics(R),
              core = detailReview.at(-1);
            let error = 0,
              semantic = 0,
              n = 0;
            for (let i = 0; i < R.cm.length; i++) {
              const rgb = Array.from(R.sourceRGB.subarray(i * 3, i * 3 + 3)),
                d = Math.sqrt(PBN.delta2(PBN.lab(rgb), R.pal[R.cm[i]].l));
              error += d;
              if (R.pri?.[i] >= 4) {
                semantic += d;
                n++;
              }
            }
            return {
              requestedLevel: level,
              effectiveLevel: R.dt,
              fields: R.a.n,
              ready,
              missing: R.quality.unresolvedLabels,
              coverage: R.quality.labelCoverage,
              hard: micro.remainingHardMicrofields,
              singletons: micro.nonManualSingletons,
              meanDeltaE: error / R.cm.length,
              importantDeltaE: n ? semantic / n : null,
              measuredFailures: PBN.semanticContrastFailures(
                R.semanticEvidence,
                R.cm,
                R.pal,
              ).length,
              source: PBN.sourceLedger(R).report(),
              timing: R.generationTiming,
              coreStages: core.stages,
              visualDetail: core.visual,
              W: R.W,
              H: R.H,
              px: R.px,
              image: paint(R, 1, "done").toDataURL("image/png"),
              svg: ready ? svgDocument(R, false) : null,
              finalMap: Array.from(R.cm),
              coreMap: Array.from(core.cm),
              originalMap: Array.from(core.original),
              pri: Array.from(core.pri),
              palette: core.pal,
            };
          }, level);
          fs.writeFileSync(
            path.join(out, `${id}-${level}.png`),
            Buffer.from(result.image.split(",")[1], "base64"),
          );
          if (result.svg)
            fs.writeFileSync(path.join(out, `${id}-${level}.svg`), result.svg);
          delete result.image;
          delete result.svg;
          fs.writeFileSync(
            path.join(out, `${id}-${level}-private.json`),
            JSON.stringify(result),
          );
          await sharp(path.join(out, `${id}-${level}.png`))
            .extract({
              left: Math.floor(result.W * 0.3),
              top: Math.floor(result.H * 0.15),
              width: Math.floor(result.W * 0.4),
              height: Math.floor(result.H * 0.4),
            })
            .resize({ width: 700 })
            .toFile(path.join(out, `${id}-${level}-detail.png`));
          variants.push(result);
          console.log(
            "DONE " +
              id +
              " " +
              JSON.stringify({
                level,
                fields: result.fields,
                ready: result.ready,
                merged: result.visualDetail.merged,
                seconds: result.timing.totalMs / 1000,
                detailMs: result.coreStages.visualDetailMs,
              }),
          );
        }
        const [a, b] = variants,
          changed = (x, y) =>
            x.reduce((n, v, i) => n + (v !== y[i]), 0) / x.length;
        rows.push({
          id,
          inputHash: hash(fs.readFileSync(file)),
          paletteIdentical:
            JSON.stringify(a.palette) === JSON.stringify(b.palette),
          originalMapIdentical: changed(a.originalMap, b.originalMap) === 0,
          priIdentical: changed(a.pri, b.pri) === 0,
          coreChangedFraction: changed(a.coreMap, b.coreMap),
          finalChangedFraction: changed(a.finalMap, b.finalMap),
          importantPixelChanges: a.finalMap.reduce(
            (n, v, p) => n + Number(a.pri[p] >= 4 && v !== b.finalMap[p]),
            0,
          ),
          variants: variants.map(
            ({ finalMap, coreMap, originalMap, pri, palette, ...r }) => ({
              ...r,
              mapHash: hash(Buffer.from(finalMap)),
              paletteHash: hash(JSON.stringify(palette)),
            }),
          ),
          pageErrors,
        });
        fs.writeFileSync(
          path.join(__dirname, "visual-detail-results.json"),
          JSON.stringify(
            {
              scope:
                "Same palette/count, seed, canvas and source. Standard vs Expert; actual full generations, scalar QA and phase times. Difference includes both optional visual simplification and existing difficulty-dependent field budgets, not an ablation of just the new pass. Not a speedup A/B or human quality approval. Private images/maps stay local.",
              htmlHash: hash(
                fs.readFileSync(path.join(root, "malowanie-po-numerach.html")),
              ),
              date: new Date().toISOString(),
              rows,
            },
            null,
            2,
          ) + "\n",
        );
        fs.writeFileSync(
          path.join(out, "index.html"),
          '<!doctype html><html lang="pl"><meta charset="utf-8"><title>Szczegółowość</title><style>body{font:16px system-ui;max-width:1300px;margin:25px auto}section{display:flex;gap:12px}figure{width:48%;margin:8px}img{width:100%}</style><h1>Standardowy / Ekspercki — ta sama paleta 30 kolorów</h1><p>Po lewej Standardowy; po prawej Ekspercki. Pełne generacje; nie zmieniano palety ani kadru. Ocena wyglądu użytkownika nadal oczekiwana.</p>' +
            rows
              .map(
                (r) =>
                  "<h2>" +
                  r.id +
                  "</h2><p>Pola " +
                  r.variants.map((v) => v.fields).join(" / ") +
                  "; zmiana mapy " +
                  (r.finalChangedFraction * 100).toFixed(2) +
                  "%.</p><section>" +
                  r.variants
                    .map(
                      (v) =>
                        "<figure><figcaption>" +
                        ["", "", "", "Standardowy", "", "Ekspercki"][
                          v.requestedLevel
                        ] +
                        " — " +
                        v.fields +
                        " pól, " +
                        (v.timing.totalMs / 1000).toFixed(1) +
                        " s; braki numerów " +
                        v.missing +
                        '</figcaption><a href="' +
                        r.id +
                        "-" +
                        v.requestedLevel +
                        '.svg"><img src="' +
                        r.id +
                        "-" +
                        v.requestedLevel +
                        '.png"></a><img src="' +
                        r.id +
                        "-" +
                        v.requestedLevel +
                        '-detail.png"></figure>',
                    )
                    .join("") +
                  "</section>",
              )
              .join(""),
        );
      } finally {
        await p.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
