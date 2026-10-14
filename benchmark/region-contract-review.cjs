// Small end-of-stage A/B on real references; no gallery. Images/results with
// pixel coordinates remain in ignored outputs. Older code is read, never checked out.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  { chromium } = require("playwright"),
  P = require("../src/engine/core.js");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const key = arg("--output-key", "region-contract");
if (!/^[a-z0-9-]+$/.test(key)) throw Error("Invalid output key");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs", key + "-review"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  records = [],
  reference = arg("--reference", "7de2c2e"),
  loadedCurrentHtmlHash = hash(
    fs.readFileSync(path.join(root, "malowanie-po-numerach.html")),
  );
fs.mkdirSync(out, { recursive: true });
const old = execFileSync(
  "git",
  ["show", reference + ":malowanie-po-numerach.html"],
  { cwd: root, maxBuffer: 2e6 },
);
fs.writeFileSync(path.join(out, "reference.html"), old);
const config = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "outputs/region-contract-review/cases-private.json"),
    ),
  ),
  cases = config.cases;
if (
  !Array.isArray(cases) ||
  !cases.length ||
  cases.some((c) => !/^[a-z0-9-]+$/.test(c.id))
)
  throw Error("Invalid private benchmark cases");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const pages = [];
    for (const f of [
      path.join(out, "reference.html"),
      path.join(root, "malowanie-po-numerach.html"),
    ]) {
      const p = await browser.newPage();
      await p.goto("file:///" + f.replaceAll("\\", "/"));
      p.on("console", (m) => {
        if (m.text().startsWith("REGION_STAGE")) console.log(m.text());
      });
      await p.exposeFunction("captureRepairSnapshot", (id, variant, json) => {
        if (!cases.some((c) => c.id === id) || ![0, 1].includes(variant))
          throw Error("Invalid private snapshot key");
        fs.writeFileSync(
          path.join(out, id + "-" + variant + "-shape-private.json"),
          json,
        );
      });
      pages.push(p);
    }
    for (const [index, item] of cases.entries()) {
      const filter = process.argv.indexOf("--case");
      if (filter >= 0 && process.argv[filter + 1] !== item.id) continue;
      const pair = { id: item.id };
      const frozenSaved = process.argv.includes("--frozen")
        ? JSON.parse(
            fs.readFileSync(
              path.join(
                __dirname,
                "outputs/region-contract-review",
                item.id + "-1-private.json",
              ),
            ),
          ).result
        : null;
      const reuse = process.argv.includes("--current-only");
      if (reuse)
        pair.reference = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-0-private.json")),
        ).summary;
      for (const variant of reuse ? [1] : index % 2 ? [1, 0] : [0, 1]) {
        const p = pages[variant],
          seq = await p.evaluate(() => imgSeq);
        await p
          .locator("#fi")
          .setInputFiles(path.resolve(root, config.inputRoot, item.file));
        await p.waitForFunction((n) => !!img && imgSeq > n, seq);
        const trial = await p.evaluate(
          async ({ item, variant, frozenSaved }) => {
            const previousBatch = runPaintabilityBatch;
            let captured = false,
              beforeConsolidation = null;
            runPaintabilityBatch = async (...args) => {
              const began = performance.now();
              if (args[2] === "consolidate")
                beforeConsolidation = {
                  fields: args[0].a.n,
                  unresolved: args[0].quality.unresolvedLabels,
                  coverage: args[0].quality.labelCoverage,
                  brushCoreChecks: args[0].quality.brushCoreChecks || null,
                };
              if (args[2] === "shape" && !captured) {
                captured = true;
                const source = args[0],
                  saved = {};
                for (const k of [
                  "W",
                  "H",
                  "cm",
                  "originalCM",
                  "repairReferenceCM",
                  "sourceRGB",
                  "pri",
                  "protect",
                  "pal",
                  "num",
                  "px",
                  "brushMm",
                  "minFontPt",
                  "toleranceMm",
                  "semanticEvidence",
                  "repairState",
                  "fieldBudget",
                ])
                  saved[k] = source[k];
                await captureRepairSnapshot(
                  item.id,
                  variant,
                  JSON.stringify(saved, (_, v) =>
                    ArrayBuffer.isView(v) ? Array.from(v) : v,
                  ),
                );
              }
              const result = await previousBatch(...args);
              console.log(
                "REGION_STAGE " +
                  item.id +
                  " " +
                  (args[2] || "merge") +
                  " " +
                  Math.round(performance.now() - began) +
                  "ms",
              );
              return result;
            };
            $("size").value = item.size;
            $("land").checked = item.land;
            $("production-profile").value = "1024";
            $("production-profile").onchange();
            $("nc").value = 30;
            $("dt").value = 3;
            $("seed").value = 42;
            $("repeat-lobe-numbers").checked = false;
            $("smoothing").value = "adaptive";
            $("tolerance-mm").value = 1.2;
            crop = { x: 0.5, y: 0.5, z: 1 };
            dc();
            const start = performance.now();
            let r;
            if (frozenSaved) {
              const original = decodeResult(frozenSaved),
                { W, H, px, pri, sourceRGB } = original,
                data = new Uint8ClampedArray(W * H * 4);
              for (let i = 0; i < W * H; i++) {
                data.set(sourceRGB.subarray(i * 3, i * 3 + 3), i * 4);
                data[i * 4 + 3] = 255;
              }
              const core = await runEngine(data, W, H, {
                seed: original.seed,
                colors: original.nc,
                detail: original.dt,
                px,
                pri,
                semanticEvidence: original.semanticEvidence,
                faceDetails: true,
                palette: original.availablePalette,
                excluded: [],
                brushMm: original.brushMm,
                minFontPt: original.minFontPt,
                glyphFootprint: captureGlyphFootprint(
                  original.nc,
                  original.minFontPt,
                  px,
                ),
                glyphFootprints: captureGlyphFootprints(
                  original.nc,
                  original.minFontPt,
                  px,
                ),
                maxFacets: 100000,
                fieldBudgetMode: original.fieldBudget.mode,
                fieldBudgetLimit: original.fieldBudget.limit,
                sceneFaces: original.nf,
                sceneAnimals: original.nf ? 0 : original.fieldBudget.subjects,
                minFacetPixels: 16,
              });
              if (
                !core.originalCM.every((c, i) => c === original.originalCM[i])
              )
                throw Error("Frozen quantization differs");
              r = {
                W,
                H,
                px,
                pri,
                sourceRGB,
                pal: core.pal,
                cm: core.cm,
                originalCM: core.originalCM,
                stats: core.stats,
                fieldBudget: core.fieldBudget,
                semanticEvidence: original.semanticEvidence,
                availablePalette: original.availablePalette,
                seed: original.seed,
                nc: original.nc,
                dt: original.dt,
                nf: original.nf,
                size: original.size,
                land: original.land,
                brushMm: original.brushMm,
                minFontPt: original.minFontPt,
                smoothing: original.smoothing,
                toleranceMm: original.toleranceMm,
                repeatLobeNumbers: false,
              };
              rf(r);
              selectBudgetCandidate(r, core.budgetCandidate);
              const worked = await runPaintabilityBatch(r, {}, "consolidate");
              r.cm.set(worked.cm);
              r.repairReferenceCM = worked.repairReferenceCM;
              r.repairState = structuredClone(worked.step.state);
              r.stats.consolidation = worked.step;
              rf(r);
              refreshSemanticWarnings(r);
            } else r = await build(42, outputPx());
            const buildMs = performance.now() - start;
            console.log(
              "REGION_STAGE " + item.id + " core " + Math.round(buildMs) + "ms",
            );
            const beforePreparation = {
              fields: r.a.n,
              unresolved: r.quality.unresolvedLabels,
              coverage: r.quality.labelCoverage,
            };
            const prepare = performance.now();
            await prepareProduction(r);
            const preparationMs = performance.now() - prepare;
            const finalize = performance.now();
            R = r;

            const finalizeMs = performance.now() - finalize;
            const preview = performance.now();
            const image = paint(r, 1, "done", false),
              [x, y, w, h] = item.crop,
              c = document.createElement("canvas");
            c.width = 620;
            c.height = Math.round((620 * h * r.H) / (w * r.W));
            c.getContext("2d").drawImage(
              image,
              x * image.width,
              y * image.height,
              w * image.width,
              h * image.height,
              0,
              0,
              c.width,
              c.height,
            );
            const svg = productionReady(r, true)
                ? svgDocument(r, false, true)
                : null,
              previewMs = performance.now() - preview,
              totalMs = performance.now() - start;
            let de = 0,
              weighted = 0,
              weights = 0;
            for (let p = 0; p < r.cm.length; p++) {
              const source = PBN.lab(
                  Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3)),
                ),
                d = Math.sqrt(PBN.delta2(source, r.pal[r.cm[p]].l)),
                weight = 1 + (r.pri[p] || 0);
              de += d;
              weighted += d * weight;
              weights += weight;
            }
            runPaintabilityBatch = previousBatch;
            const micro = Paintability.microfieldMetrics(r),
              qa = r.quality,
              semantic = Paintability.featureInstances(r);
            return {
              result: resultData(r),
              diagnostic: r.paintabilityDiagnostic,
              image: c.toDataURL("image/png"),
              svg,
              cm: Array.from(r.cm),
              pri: Array.from(r.pri),
              palette: r.pal.map((p) => p.c),
              summary: {
                beforeConsolidation,
                beforePreparation,
                fields: r.a.n,
                faces: r.nf,
                colors: r.used.length,
                budget: r.fieldBudget.limit,
                exportReady: productionReady(r, true),
                unresolved: qa.unresolvedLabels,
                coverage: qa.labelCoverage,
                hardMicrofields: micro.remainingHardMicrofields,
                singletons: micro.nonManualSingletons,
                meanDeltaE: de / r.cm.length,
                semanticWeightedDeltaE: weighted / weights,
                featureInstances: semantic.filter((f) => f.supported).length,
                semanticWarnings: r.semanticWarnings,
                semanticQA: r.semanticQA,
                brushFraction: qa.brushInaccessibleFraction,
                thinTails: Paintability.terminalTails(r).size,
                physicalTails: qa.fields.filter((f) => f.terminalTail).length,
                longThinStrips: qa.fields.filter((f) => f.longThinStrip).length,
                tailRepair: r.tailRepair || null,
                sourceBudget: r.stats.sourceBudget || null,
                contrastFailures: PBN.semanticContrastFailures
                  ? PBN.semanticContrastFailures(
                      r.semanticEvidence,
                      r.cm,
                      r.pal,
                    ).length
                  : null,
                neckWarnings: qa.fields.filter((f) => f.narrowNeck).length,
                repairOperations: r.productionRepair.accepted.length,
                initialRepairCounts: r.productionRepair.initial.counts,
                finalBrushCoreChecks: qa.brushCoreChecks || null,
                neckOperations: r.neckRepair.accepted.length,
                core: {
                  numberAware: r.fieldBudget.numberAware || null,
                  glyphChecks: r.fieldBudget.reduced.glyphChecks || 0,
                  totalMs: r.stats.totalMs,
                  stageTimings: r.stats.stageTimings,
                  earlyThinMerges: r.stats.earlyThinMerges,
                  earlyThinPixels: r.stats.earlyThinPixels,
                  earlyThinCandidates: r.stats.earlyThinCandidates,
                  microfields: r.stats.microfields,
                  textureCleanup: r.stats.textureCleanup || null,
                  recoloredFields: r.stats.recoloredFields,
                  colorErrorGain: r.stats.colorErrorGain,
                  consolidation: {
                    timings: r.stats.consolidation.timings,
                    accepted: r.stats.consolidation.accepted,
                    ordinaryMerged: r.stats.consolidation.ordinaryMerged || 0,
                    sourceAccountBuilds:
                      r.stats.consolidation.sourceAccountBuilds ?? null,
                    finalBlockers: r.stats.consolidation.finalBlockers,
                  },
                },
                contours: r.adaptiveState.report.timings,
                vectorOpening:
                  r.adaptiveState.report.brushOpening.opening.counts,
                vectorBrush: r.adaptiveState.report.brushCores.counts,
                timings: {
                  buildMs,
                  preparationMs,
                  finalizeMs,
                  previewMs,
                  totalMs,
                },
              },
            };
          },
          { item, variant, frozenSaved },
        );
        fs.writeFileSync(
          path.join(out, item.id + "-" + variant + "-private.json"),
          JSON.stringify(trial),
        );
        fs.writeFileSync(
          path.join(out, item.id + "-" + variant + ".png"),
          Buffer.from(trial.image.split(",")[1], "base64"),
        );
        if (trial.svg)
          fs.writeFileSync(
            path.join(out, item.id + "-" + variant + ".svg"),
            trial.svg,
          );
        pair[variant ? "current" : "reference"] = trial.summary;
        if (item.faces !== undefined)
          assert.equal(trial.summary.faces, item.faces);
        assert.equal(trial.summary.unresolved, 0);
        assert.equal(trial.summary.exportReady, true);
        assert.equal(trial.summary.hardMicrofields, 0);
        assert.equal(trial.summary.singletons, 0);
        assert.equal(trial.summary.vectorBrush.fits, trial.summary.fields);
        console.log(
          JSON.stringify({
            id: item.id,
            variant,
            fields: trial.summary.fields,
            ms: trial.summary.timings.totalMs,
            early: trial.summary.core.earlyThinMerges,
            semanticMs: trial.summary.semanticQA.elapsedMs,
          }),
        );
      }
      const a = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-0-private.json")),
        ),
        b = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-1-private.json")),
        );
      if (item.id !== "animal-portrait") assert.deepEqual(b.pri, a.pri);
      pair.samePriorityMap = JSON.stringify(b.pri) === JSON.stringify(a.pri);
      pair.samePalette =
        JSON.stringify(b.palette) === JSON.stringify(a.palette);
      if (item.id !== "animal-portrait") assert.deepEqual(b.palette, a.palette);
      if (item.id === "animal-portrait") {
        assert.equal(a.summary.faces, 0);
        assert.equal(b.summary.faces, 0);
      }
      pair.changedPixelFraction =
        b.cm.reduce(
          (s, c, i) =>
            s +
            Number(!b.palette[c].every((v, k) => v === a.palette[a.cm[i]][k])),
          0,
        ) / b.cm.length;
      const rgb = Buffer.from(a.result.sourceRGB64, "base64"),
        currentRGB = Buffer.from(b.result.sourceRGB64, "base64");
      assert(rgb.equals(currentRGB), "Source raster must stay identical");
      const labs = [a.palette, b.palette].map((pal) => pal.map(P.lab));
      let weights = 0,
        errors = [0, 0],
        importantChanges = 0,
        anatomicalChanges = 0;
      for (let p = 0; p < a.cm.length; p++) {
        const original = P.lab(Array.from(rgb.subarray(p * 3, p * 3 + 3))),
          weight = 1 + (b.pri[p] || 0);
        weights += weight;
        for (let j = 0; j < 2; j++)
          errors[j] +=
            Math.sqrt(P.delta2(original, labs[j][(j ? b : a).cm[p]])) * weight;
        if (
          b.pri[p] >= 3 &&
          !b.palette[b.cm[p]].every((v, k) => v === a.palette[a.cm[p]][k])
        ) {
          importantChanges++;
          if (b.pri[p] >= 4) anatomicalChanges++;
        }
      }
      pair.commonPriorityWeightedDeltaE = {
        mask: "current priority map applied to both outputs",
        reference: errors[0] / weights,
        current: errors[1] / weights,
      };
      pair.importantPixelChanges = importantChanges;
      pair.anatomicalPixelChanges = anatomicalChanges;
      pair.sameSourceRaster = true;
      const svgPair = [0, 1].map((v) =>
        fs.readFileSync(path.join(out, item.id + "-" + v + ".svg"), "utf8"),
      );
      pair.exactSameSVG = svgPair[0] === svgPair[1];
      // A new QA diagnostic can change metadata while the drawing stays exact.
      pair.sameSVGDrawing =
        svgPair[0].replace(/<metadata>[\s\S]*?<\/metadata>/g, "") ===
        svgPair[1].replace(/<metadata>[\s\S]*?<\/metadata>/g, "");
      records.push(pair);
      fs.writeFileSync(
        path.join(__dirname, key + "-results.json"),
        JSON.stringify(
          {
            scope:
              "Selected real standard/30-color/16px references, adaptive1.2mm, paired full end-of-stage observations. Single alternating observations are not a controlled universal speed benchmark. Actual source fidelity, common semantic weights, invariant checks, final vector QA and exact SVG comparison; private crops only, no gallery.",
            reference,
            frozenDetection: !!frozenSaved,
            idleSleepRequested:
              process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
            timingScope: frozenSaved
              ? "Prepared source raster plus fixed detection: core, consolidation, production repair, contours and preview; excludes detection/network/input preparation"
              : "Build, production preparation and preview, including detection",
            reusedReference: reuse,
            referenceHtmlHash: hash(old),
            currentHtmlHash: loadedCurrentHtmlHash,
            records,
          },
          null,
          2,
        ) + "\n",
      );
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
