// Paired fresh-session importer measurement. Private project/images stay in outputs.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
const out = path.resolve("benchmark/outputs/project-open-review"),
  visualOut = path.resolve(
    "benchmark/outputs/optimization-review/project-fast-open",
  ),
  config = JSON.parse(fs.readFileSync(path.join(out, "config-private.json"))),
  hash = (x) => crypto.createHash("sha256").update(x).digest("hex"),
  html = path.resolve("malowanie-po-numerach.html"),
  htmlHash = hash(fs.readFileSync(html));
fs.mkdirSync(visualOut, { recursive: true });
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    rows = [];
  try {
    const p = await browser.newPage();
    await p.goto(pathToFileURL(html).href);
    console.log("PREPARE current project with persisted contours");
    await p
      .locator("#project-file")
      .setInputFiles(path.resolve(out, config.input));
    await p.waitForFunction(() => !!R && !operationBusy, null, {
      timeout: 300000,
    });
    const prepared = await p.evaluate(() => {
      if (!productionReady(R, true) || !R.adaptiveState?.projectCache)
        throw Error("Input needs valid adaptive geometry");
      const began = performance.now(),
        saved = projectData();
      return {
        text: JSON.stringify(saved),
        svg: svgDocument(R, false),
        saveMs: performance.now() - began,
        preview: saved.preview.data,
        fields: R.a.n,
        labels: JSON.stringify(R.labels),
        comparable: JSON.stringify({
          cm: Array.from(R.cm),
          protect: Array.from(R.protect || []),
          numberById: R.numberById,
        }),
      };
    });
    const fast = JSON.parse(prepared.text),
      base = structuredClone(fast);
    delete base.preview;
    delete base.result.contourCache;
    const files = {
      baseline: path.join(out, "paired-baseline-private.pbn"),
      cached: path.join(out, "paired-cached-private.pbn"),
    };
    fs.writeFileSync(files.baseline, JSON.stringify(base));
    fs.writeFileSync(files.cached, prepared.text);
    fs.writeFileSync(
      path.join(out, "saved-preview-private.png"),
      Buffer.from(prepared.preview.split(",")[1], "base64"),
    );
    await p.close();
    for (const variant of ["cached", "baseline", "baseline", "cached"]) {
      const context = await browser.newContext(),
        page = await context.newPage(),
        pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(e.message));
      try {
        await page.goto(pathToFileURL(html).href);
        await page.evaluate(() => {
          window.fittingCalls = [];
          const worker = runAdaptiveWorker;
          runAdaptiveWorker = async (...args) => {
            fittingCalls.push(args[3] ? "restore" : "fit");
            return worker(...args);
          };
          build =
            runEngine =
            prepareProduction =
              () => {
                throw Error("Importer must not regenerate or repair");
              };
        });
        console.log("OPEN " + variant);
        await page.locator("#project-file").setInputFiles(files[variant]);
        await page.waitForFunction(() => !!R && !operationBusy, null, {
          timeout: 300000,
        });
        const result = await page.evaluate(() => ({
          timing: R.projectOpenTiming,
          cache: R.adaptiveState?.report.projectCache,
          contours: R.adaptiveState?.report.timings,
          fields: R.a.n,
          missing: R.quality.unresolvedLabels,
          hard: Paintability.microfieldMetrics(R).remainingHardMicrofields,
          ready: productionReady(R, true),
          calls: fittingCalls,
          workerCleared: !engineWorker && !pendingEngine,
          comparable: JSON.stringify({
            cm: Array.from(R.cm),
            protect: Array.from(R.protect || []),
            numberById: R.numberById,
          }),
          labels: JSON.stringify(R.labels),
          svg: svgDocument(R, false),
          png: paint(R, 1, "pnt").toDataURL("image/png"),
        }));
        const exactSVG = result.svg === prepared.svg,
          exactMap = result.comparable === prepared.comparable,
          exactLabels = result.labels === prepared.labels,
          pngBytes = Buffer.from(result.png.split(",")[1], "base64");
        fs.writeFileSync(
          path.join(visualOut, variant + "-private.png"),
          pngBytes,
        );
        rows.push({
          variant,
          timing: result.timing,
          contours: result.contours,
          cache: result.cache,
          fields: result.fields,
          missing: result.missing,
          hard: result.hard,
          ready: result.ready,
          calls: result.calls,
          workerCleared: result.workerCleared,
          exactSVG,
          exactMap,
          exactLabels,
          svgHash: hash(result.svg),
          pngHash: hash(pngBytes),
          pageErrors,
        });
        console.log("DONE " + JSON.stringify(rows.at(-1)));
        const output = {
          scope:
            "Same-code B/A/A/B, two fresh browser contexts per variant, same accepted real map, palette, labels, manual map and source. Baseline removes only persisted curves and preview; no new detection/segmentation/repair. Initial importer warmup excluded. Does not benchmark generation or guarantee other hardware/files.",
          htmlHash,
          fields: prepared.fields,
          saveMs: prepared.saveMs,
          idleSleepRequested:
            process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
          fileBytes: Object.fromEntries(
            Object.entries(files).map(([k, v]) => [k, fs.statSync(v).size]),
          ),
          rows,
        };
        if (rows.length === 4) {
          const median = (v) => {
            const a = rows
              .filter((r) => r.variant === v)
              .map((r) => r.timing.totalMs)
              .sort((a, b) => a - b);
            return (a[0] + a[1]) / 2;
          };
          output.summary = {
            baselineMs: median("baseline"),
            cachedMs: median("cached"),
            reductionPercent: 100 * (1 - median("cached") / median("baseline")),
            previewMs: rows
              .filter((r) => r.variant === "cached")
              .map((r) => r.timing.previewMs),
          };
        }
        fs.writeFileSync(
          "benchmark/project-open-performance-results.json",
          JSON.stringify(output, null, 2) + "\n",
        );
        assert(
          result.ready &&
            result.workerCleared &&
            !result.missing &&
            !result.hard &&
            exactSVG &&
            exactMap &&
            exactLabels &&
            !pageErrors.length,
        );
        assert.deepEqual(result.calls, [
          variant === "cached" ? "restore" : "fit",
        ]);
        if (variant === "cached") assert.equal(result.cache, "restored");
      } finally {
        await context.close();
      }
    }
    assert.equal(rows[0].pngHash, rows[1].pngHash);
    assert.equal(hash(fs.readFileSync(html)), htmlHash);
    fs.writeFileSync(
      path.join(visualOut, "index.html"),
      '<!doctype html><html lang="pl"><meta charset="utf-8"><title>Wczytywanie projektu</title><style>body{font:16px system-ui;max-width:1100px;margin:25px auto}img{max-width:48%}</style><h1>Wczytywanie tego samego projektu</h1><p>Po lewej dotychczasowe przeliczanie, po prawej zapisane kontury po świeżej walidacji. PNG i SVG identyczne; bez nowego generowania ani napraw pól.</p><img src="baseline-private.png"><img src="cached-private.png">',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
