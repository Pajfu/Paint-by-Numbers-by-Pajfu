const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(
    __dirname,
    "outputs",
    process.env.PBN_OUTPUT_TAG || "early-region",
  );
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  const records = [];
  const watchdog = setTimeout(() => {
    console.error(
      "Benchmark exceeded 10 minutes; incomplete results are not a pass.",
    );
    process.exitCode = 1;
    void b.close();
  }, 600000);
  try {
    const page = await b.newPage();
    page.setDefaultTimeout(300000);
    await page.exposeFunction("benchmarkProgress", (value) =>
      console.log(JSON.stringify(value)),
    );
    await page.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    for (const id of (
      process.env.PBN_IDS || "portraits-01,dogs-01,cats-01"
    ).split(",")) {
      console.log("START", id);
      const rec = require("./manifest.json").find((r) => r.id === id);
      const seq = await page.evaluate(() => imgSeq);
      await page.locator("#fi").setInputFiles(path.join(__dirname, rec.file));
      await page.waitForFunction(
        (n) => imgSeq > n && !!img && !operationBusy,
        seq,
      );
      const result = await page.evaluate(
        async ({ id, order, experiment, canvas }) => {
          $("size").value = canvas;
          $("production-profile").value = "1024";
          $("production-profile").onchange();
          $("nc").value = "30";
          $("dt").value = "3";
          $("sc").value = id.startsWith("portraits") ? "people" : "animals";
          $("smoothing").value = "strong";
          $("tolerance-mm").value = ".4";
          $("land").checked = false;
          crop.z = 1;
          dc();
          const originalRun = runEngine,
            records = [];
          const originalBatch = runPaintabilityBatch;
          runPaintabilityBatch = (r, state, phase) =>
            experiment === "neck" && phase === "neck" && !enabled
              ? Promise.resolve({
                  cm: r.cm.slice(),
                  step: { accepted: [], rejected: [], state },
                })
              : originalBatch(r, state, phase);
          let previous = null;
          let enabled = false;
          const digest = async (v) =>
            Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", v)))
              .map((x) => x.toString(16).padStart(2, "0"))
              .join("");
          let inputHash, maskHash;
          runEngine = async (data, W, H, options) => {
            inputHash = await digest(data);
            maskHash = await digest(options.pri);
            return originalRun(data, W, H, {
              ...options,
              traceTopology:
                experiment === "topology" || experiment === "bridge",
              preventNarrowBridges:
                (experiment === "bridge" && enabled) ||
                experiment === "bridgeopt",
              bridgeGuardReference: experiment === "bridgeopt" && !enabled,
              regionAwareReduction: [
                "budget",
                "neck",
                "topology",
                "bridge",
                "bridgeopt",
              ].includes(experiment)
                ? false
                : enabled,
              fieldBudgetMode:
                experiment === "budget"
                  ? enabled
                    ? "auto"
                    : undefined
                  : options.fieldBudgetMode,
            });
          };
          try {
            for (enabled of order) {
              await benchmarkProgress({ id, enabled, phase: "build" });
              const start = performance.now();
              const r = await build(42, outputPx());
              const built = performance.now();
              await benchmarkProgress({
                id,
                enabled,
                phase: "repair",
                early: r.stats.earlyThinMerges,
              });
              await prepareProduction(r);
              const finished = performance.now();
              await benchmarkProgress({
                id,
                enabled,
                phase: "complete",
                totalMs: finished - start,
              });
              rf(r);
              let error = 0,
                weighted = 0,
                weights = 0;
              for (let p = 0; p < r.cm.length; p++) {
                const source = PBN.lab(
                    Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3)),
                  ),
                  d = Math.sqrt(PBN.delta2(source, r.pal[r.cm[p]].l)),
                  w = 1 + (r.pri?.[p] || 0);
                error += d;
                weighted += w * d;
                weights += w;
              }
              records.push({
                enabled,
                inputHash,
                maskHash,
                buildMs: built - start,
                repairMs: finished - built,
                totalMs: finished - start,
                fields: r.a.n,
                missing: r.labels.filter((l) => l.unresolved).length,
                blocking: productionProblems(r).length,
                exportReady: productionReady(r, true),
                core: r.stats,
                fieldBudget: r.fieldBudget,
                repair: r.productionRepair,
                neckRepair: r.neckRepair,
                deltaE: error / r.cm.length,
                semanticDeltaE: weighted / weights,
                changedFraction: previous
                  ? r.cm.reduce((n, c, i) => n + (c !== previous[i]), 0) /
                    r.cm.length
                  : 0,
                png: paint(r, 1, "done", false)
                  .toDataURL("image/png")
                  .split(",")[1],
              });
              previous = r.cm.slice();
            }
          } finally {
            runEngine = originalRun;
            runPaintabilityBatch = originalBatch;
          }
          return records;
        },
        {
          id,
          canvas: process.env.PBN_CANVAS || "45x55",
          experiment: process.env.PBN_EXPERIMENT || "early",
          order: (process.env.PBN_ORDER || "off,on")
            .split(",")
            .map((v) => v === "on"),
        },
      );
      for (const r of result) {
        fs.writeFileSync(
          path.join(out, id + "-" + (r.enabled ? "after" : "before") + ".png"),
          Buffer.from(r.png, "base64"),
        );
        delete r.png;
      }
      if (
        result.some(
          (r) =>
            r.inputHash !== result[0].inputHash ||
            r.maskHash !== result[0].maskHash,
        )
      )
        throw Error("Mismatched inputs: " + id);
      records.push({
        id,
        canvas: process.env.PBN_CANVAS || "45x55",
        records: result,
      });
      fs.writeFileSync(
        path.join(out, "results.json"),
        JSON.stringify(records, null, 2),
      );
      console.log(
        JSON.stringify({
          id,
          results: result.map((r) => ({
            enabled: r.enabled,
            totalMs: r.totalMs,
            fields: r.fields,
            missing: r.missing,
            deltaE: r.deltaE,
            changedFraction: r.changedFraction,
            early: {
              merges: r.core.earlyThinMerges,
              pixels: r.core.earlyThinPixels,
              candidates: r.core.earlyThinCandidates,
            },
          })),
        }),
      );
    }
  } finally {
    clearTimeout(watchdog);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
