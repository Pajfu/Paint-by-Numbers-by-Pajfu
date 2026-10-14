// One private frozen dog input; only scalar evidence is written outside outputs/.
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex"),
  inputFile =
    process.argv[2] ||
    "benchmark/outputs/local-repair-stall/engine-input-private.json",
  bytes = fs.readFileSync(inputFile),
  input = JSON.parse(bytes),
  htmlHash = hash(fs.readFileSync("malowanie-po-numerach.html"));
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const result = await page.evaluate(async (input) => {
      const { W, H } = input,
        options = input.options,
        data = Uint8ClampedArray.from(input.data),
        stages = [];
      for (const name of ["pri", "protect"])
        if (options[name])
          options[name] = Uint8Array.from(
            { length: W * H },
            (_, i) => options[name][i],
          );
      const originalFactory = createPBN,
        rows = [];
      let current;
      try {
        for (const mode of ["previous-texture-weight", "current"]) {
          discardWorker(idleWorkers.get("engine"));
          createPBN =
            mode === "current"
              ? originalFactory
              : eval(
                  "(" +
                    originalFactory
                      .toString()
                      .replace(
                        "pri?.[p] === 3 ? 1 : pri?.[p] >= 4 ? 4 : 0",
                        "pri?.[p] === 3 ? 1.5 : pri?.[p] >= 4 ? 4 : 0",
                      ) +
                    ")",
                );
          const began = performance.now(),
            core = await runEngine(data, W, H, options),
            coreMs = performance.now() - began,
            r = {
              ...core,
              nc: 21,
              dt: 2,
              size: "45x45",
              land: false,
              smoothing: "adaptive",
              toleranceMm: 1.2,
              minFontPt: 4.5,
              brushMm: 1,
              settings: { "min-area-mm2": { value: "6.45" } },
            };
          rf(r);
          selectBudgetCandidate(r, core.budgetCandidate);
          const source = core.stats.sourceBudget;
          rows.push({
            mode,
            coreMs,
            fields: r.a.n,
            unresolved: r.labels.filter((l) => l.unresolved).length,
            source,
            stageTimings: core.stats.stageTimings,
          });
          if (mode === "current") current = r;
        }
      } finally {
        createPBN = originalFactory;
      }
      const msgOriginal = msg;
      msg = (text) => {
        stages.push(text);
        msgOriginal(text);
      };
      let consolidationMs, preparationMs;
      try {
        let began = performance.now();
        const worked = await runPaintabilityBatch(current, {}, "consolidate");
        consolidationMs = performance.now() - began;
        current.cm.set(worked.cm);
        current.repairReferenceCM = worked.repairReferenceCM;
        current.repairState = structuredClone(worked.step.state);
        current.stats.consolidation = worked.step;
        rf(current);
        began = performance.now();
        await prepareProduction(current);
        preparationMs = performance.now() - began;
      } finally {
        msg = msgOriginal;
      }
      const source = PBN.sourceLedger(current).report(),
        rgb = current.sourceRGB;
      let deltaE = 0,
        anatomyError = 0,
        anatomyPixels = 0;
      for (let p = 0; p < current.cm.length; p++) {
        const error = Math.sqrt(
          PBN.delta2(
            PBN.lab(Array.from(rgb.subarray(p * 3, p * 3 + 3))),
            current.pal[current.cm[p]].l,
          ),
        );
        deltaE += error;
        if (current.pri[p] >= 4) {
          anatomyError += error;
          anatomyPixels++;
        }
      }
      const ready = productionReady(current, true),
        svg = ready ? svgDocument(current, false) : "";
      return {
        rows,
        final: {
          fields: current.a.n,
          unresolved: current.labels.filter((l) => l.unresolved).length,
          blockers: Paintability.diagnose(current).blockingTotal,
          hardMicrofields:
            Paintability.microfieldMetrics(current).remainingHardMicrofields,
          ready,
          source,
          deltaE: deltaE / current.cm.length,
          anatomyDeltaE: anatomyPixels ? anatomyError / anatomyPixels : null,
          coreMs: rows[1].coreMs,
          consolidationMs,
          preparationMs,
          contours: current.adaptiveState?.report.timings,
          repairPasses: current.productionRepair.passes,
          shapeSearch: current.productionRepair.shapeSearch || null,
          brushCores: current.adaptiveState?.report.brushCores.counts,
          stages,
          svg,
        },
        settings: {
          W,
          H,
          px: options.px,
          colors: options.colors,
          detail: options.detail,
          size: "45x45",
          profile: "1024",
          seed: options.seed,
        },
      };
    }, input);
    assert(result.rows[0].unresolved > 400);
    assert(result.rows[1].unresolved < result.rows[0].unresolved);
    assert.equal(result.final.blockers, 0);
    assert.equal(result.final.unresolved, 0);
    assert.equal(result.final.hardMicrofields, 0);
    assert(result.final.ready);
    assert.equal(
      result.final.shapeSearch,
      null,
      "expensive shape repair is not needed",
    );
    assert(result.final.source.meanPositiveLoss <= 2.4);
    assert(result.final.source.semanticMeanPositiveLoss <= 1.2);
    result.final.svgHash = hash(result.final.svg);
    delete result.final.svg;
    fs.writeFileSync(
      "benchmark/shape-repair-results.json",
      JSON.stringify(
        {
          scope:
            "Causal frozen-input texture-weight ablation (same current engine, 1.5 vs 1.0 only), then complete current consolidation/production/contour/export QA on one real dog. No gallery. Excludes image preparation/detection/network. One run per variant, not a universal speedup estimate.",
          htmlHash,
          inputHash: hash(bytes),
          host: { cpu: os.cpus()[0]?.model, ramBytes: os.totalmem() },
          ...result,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      JSON.stringify({
        rows: result.rows.map((r) => ({
          mode: r.mode,
          fields: r.fields,
          unresolved: r.unresolved,
        })),
        final: { ...result.final, stages: undefined },
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
