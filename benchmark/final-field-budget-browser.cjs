// Complete production replay from private final rasters; only scalar results
// leave outputs. The comparison image is local, small, and not a gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  rows = [],
  baseline = process.argv.includes("--baseline"),
  caseFilter = process.argv.indexOf("--case"),
  html = path.resolve(
    __dirname,
    baseline
      ? "outputs/repair-preflight/pre-count.html"
      : "../malowanie-po-numerach.html",
  );
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    for (const id of ["picarta-15", "additional-4"]) {
      if (caseFilter >= 0 && process.argv[caseFilter + 1] !== id) continue;
      const bytes = fs.readFileSync(
          path.join(
            __dirname,
            "outputs/reference-repair-check",
            id + "-failed-final-private.json",
          ),
        ),
        snapshot = JSON.parse(bytes),
        p = await browser.newPage();
      try {
        await p.goto(pathToFileURL(html).href);
        p.on("console", (m) => {
          if (m.text().startsWith("BUDGET ")) console.log(id + " " + m.text());
        });
        const result = await p.evaluate(async (snapshot) => {
          const r = decodeResult(snapshot.result);
          rf(r);
          const before = r.a.n,
            original = r.cm.slice(),
            ref = r.repairReferenceCM.slice(),
            quant = r.originalCM.slice(),
            stages = [];
          const raster = (r) => {
            const c = document.createElement("canvas");
            c.width = r.W;
            c.height = r.H;
            const x = c.getContext("2d"),
              d = x.createImageData(r.W, r.H);
            for (let p = 0; p < r.cm.length; p++) {
              d.data.set(r.pal[r.cm[p]].c, p * 4);
              d.data[p * 4 + 3] = 255;
            }
            x.putImageData(d, 0, 0);
            return c;
          };
          const beforeRaster = raster(r),
            previous = runPaintabilityBatch;
          runPaintabilityBatch = async (...args) => {
            const start = performance.now(),
              res = await previous(...args);
            stages.push({
              phase: args[2] || "merge",
              ms: performance.now() - start,
            });
            console.log("BUDGET " + JSON.stringify(stages.at(-1)));
            return res;
          };
          const start = performance.now();
          try {
            await prepareProduction(r);
          } finally {
            runPaintabilityBatch = previous;
          }
          const preparationMs = performance.now() - start,
            verify = performance.now(),
            ready = productionReady(r, true),
            diagnostic = Paintability.diagnose(r),
            micro = Paintability.microfieldMetrics(r),
            source = PBN.sourceLedger(r).report();
          const svg = ready ? svgDocument(r, false) : null;
          const afterRaster = raster(r),
            c = document.createElement("canvas"),
            w = 620,
            h = Math.round((w * r.H) / r.W);
          c.width = w * 2;
          c.height = h;
          const ctx = c.getContext("2d");
          ctx.drawImage(beforeRaster, 0, 0, w, h);
          ctx.drawImage(afterRaster, w, 0, w, h);
          return {
            before,
            after: r.a.n,
            limit: r.fieldBudget.limit,
            difficulty: r.dt,
            adjustment: r.fieldBudget.adjustment,
            ready,
            unresolved: r.quality.unresolvedLabels,
            blockers: diagnostic.blockingTotal,
            hardMicrofields: micro.remainingHardMicrofields,
            singletons: micro.nonManualSingletons,
            changedPixels: r.cm.reduce(
              (n, c, p) => n + Number(c !== original[p]),
              0,
            ),
            referenceUnchanged: r.repairReferenceCM.every(
              (c, p) => c === ref[p],
            ),
            quantizationUnchanged: r.originalCM.every((c, p) => c === quant[p]),
            source,
            brushCores: r.adaptiveState?.report.brushCores.counts,
            parallelFit: r.adaptiveState?.report.parallelFit,
            browserResources: {
              hardwareConcurrency: navigator.hardwareConcurrency,
              deviceMemory: navigator.deviceMemory,
            },
            report: r.stats.finalFieldBudget,
            repairPixels: r.repairState.pixels,
            actualRepairPixels: r.cm.reduce(
              (n, c, p) => n + Number(c !== ref[p]),
              0,
            ),
            timings: {
              preparationMs,
              stages,
              contours: r.adaptiveState?.report.timings,
              verificationMs: performance.now() - verify,
            },
            svg,
            image: c.toDataURL("image/png"),
          };
        }, snapshot);
        const out = path.join(
          __dirname,
          "outputs/optimization-review/automatic-expert-2026-10-15",
        );
        fs.mkdirSync(out, { recursive: true });
        if (!baseline)
          fs.writeFileSync(
            path.join(out, id + "-final-budget-comparison.png"),
            Buffer.from(result.image.split(",")[1], "base64"),
          );
        delete result.image;
        assert.equal(result.unresolved, 0);
        assert.equal(result.blockers, 0);
        assert.equal(result.hardMicrofields, 0);
        assert.equal(result.singletons, 0);
        assert(result.referenceUnchanged && result.quantizationUnchanged);
        assert.equal(result.repairPixels, result.actualRepairPixels);
        assert(result.source.meanPositiveLoss <= 2.4 + 1e-8);
        assert(result.source.semanticMeanPositiveLoss <= 1.2 + 1e-8);
        assert.equal(result.brushCores.fits, result.after);
        assert.equal(result.brushCores.uncertain, 0);
        if (baseline) {
          assert(!result.ready);
          assert.equal(result.changedPixels, 0);
        } else if (id === "picarta-15") {
          assert(result.ready);
          assert(result.report.accepted);
          assert(result.after <= result.limit);
          assert(result.changedPixels > 0);
          assert(result.svg);
        } else {
          assert(result.ready);
          assert(!result.report.accepted);
          assert.equal(result.changedPixels, 0);
          assert.equal(result.report.stopReason, "fieldLimitUnreachable");
          assert.equal(result.limit, 3550);
          assert.equal(result.difficulty, 5);
          assert.equal(result.adjustment.requestedLimit, 2350);
          assert.equal(result.adjustment.requestedDifficulty, 3);
        }
        result.svgHash = result.svg ? hash(result.svg) : null;
        delete result.svg;
        rows.push({ id, inputHash: hash(bytes), ...result });
        fs.writeFileSync(
          path.join(
            __dirname,
            baseline
              ? "final-field-budget-baseline-results.json"
              : "final-field-budget-results.json",
          ),
          JSON.stringify(
            {
              scope:
                (baseline ? "Baseline" : "Current") +
                " full preparation/adaptive/brush/export replay from private final rasters, not a full live-image generation or speedup comparison. Failed count proposals are completely rolled back. Verification timing includes local comparison rendering; no gallery." +
                (baseline
                  ? ""
                  : " Automatic count-only conflicts promote an otherwise valid image to Expert; geometry and quality checks remain unchanged."),
              htmlHash: hash(fs.readFileSync(html)),
              rows,
            },
            null,
            2,
          ) + "\n",
        );
        console.log(
          id +
            " DONE " +
            JSON.stringify({
              ...result,
              report: {
                accepted: result.report?.accepted,
                proposed: result.report?.proposed,
                stopReason: result.report?.stopReason,
              },
              timings: { preparationMs: result.timings.preparationMs },
            }),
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
