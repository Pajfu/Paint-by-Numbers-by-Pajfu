// Current-only real-reference regression sweep. Private file names/configuration
// and failed snapshots stay in outputs; the shareable report contains scalars.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/reference-repair-check"),
  config = JSON.parse(fs.readFileSync(path.join(out, "cases-private.json"))),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  htmlHash = hash(
    fs.readFileSync(path.join(root, "malowanie-po-numerach.html")),
  ),
  reportFile = path.join(__dirname, "reference-repair-results.json"),
  report = {
    scope:
      "Current-only full live generation of private source references; default Standard/30 colors/detail3/adaptive1.2mm/seed42, explicit per-case canvas. Includes detection, build, repair, contours and preview; fresh export QA measured separately. One run each, not a speedup or visual quality comparison. Timeouts are failures, not passes. No gallery.",
    htmlHash,
    date: new Date().toISOString(),
    host: { cpu: os.cpus()[0]?.model, ramBytes: os.totalmem() },
    timeoutMs: config.timeoutMs || 240000,
    cases: [],
  };
const filter = process.argv.indexOf("--case");
if (
  (process.argv.includes("--resume") || filter >= 0) &&
  fs.existsSync(reportFile)
) {
  const old = JSON.parse(fs.readFileSync(reportFile));
  if (old.htmlHash !== htmlHash) throw Error("Cannot resume a different build");
  report.cases = old.cases;
}
const save = () =>
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const context = await browser.newContext();
  try {
    for (const item of config.cases) {
      if (!/^[a-z0-9-]+$/.test(item.id)) throw Error("Invalid case id");
      if (filter >= 0 && process.argv[filter + 1] !== item.id) continue;
      const file = path.resolve(root, config.inputRoot, item.file),
        inputHash = hash(fs.readFileSync(file)),
        settings = {
          size: item.size,
          land: item.land,
          colors: item.colors || 30,
          detail: item.detail || 3,
          profile: "1024",
          seed: 42,
          toleranceMm: 1.2,
        };
      if (
        process.argv.includes("--resume") &&
        report.cases.some(
          (c) =>
            c.id === item.id &&
            c.inputHash === inputHash &&
            JSON.stringify(c.settings) === JSON.stringify(settings),
        )
      )
        continue;
      const p = await context.newPage(),
        start = Date.now();
      let last = "loading",
        timer;
      console.log("START " + item.id);
      p.on("console", (m) => {
        if (m.text().startsWith("REFERENCE ")) {
          last = m.text().slice(10);
          console.log(item.id + " " + last);
        }
      });
      p.on("pageerror", (e) =>
        console.log(item.id + " PAGE_ERROR " + e.message),
      );
      await p.exposeFunction("savePrivateRepair", (kind, value) => {
        if (!/^[a-z-]+$/.test(kind))
          throw Error("Invalid private snapshot kind");
        fs.writeFileSync(
          path.join(out, item.id + "-" + kind + "-private.json"),
          JSON.stringify(value),
        );
      });
      try {
        await p.goto(
          pathToFileURL(path.join(root, "malowanie-po-numerach.html")).href,
        );
        await p.locator("#fi").setInputFiles(file);
        await p.waitForFunction(() => !!img, null, { timeout: 30000 });
        const run = p.evaluate(async (settings) => {
          $("size").value = settings.size;
          $("land").checked = settings.land;
          $("production-profile").value = settings.profile;
          $("production-profile").onchange();
          $("nc").value = settings.colors;
          $("dt").value = settings.detail;
          $("seed").value = settings.seed;
          $("smoothing").value = "adaptive";
          $("tolerance-mm").value = settings.toleranceMm;
          $("repeat-lobe-numbers").checked = false;
          $("detdbg").checked = true;
          crop = { x: 0.5, y: 0.5, z: 1 };
          dc();
          const stages = [],
            originalBatch = runPaintabilityBatch,
            originalMsg = msg;
          let beforeConsolidation,
            captured = false;
          msg = (text) => {
            window.referenceProgress = text;
            originalMsg(text);
          };
          runPaintabilityBatch = async (
            r,
            state,
            phase = "merge",
            options = {},
          ) => {
            const started = performance.now(),
              before = {
                fields: r.a.n,
                unresolved: r.quality.unresolvedLabels,
              };
            if (phase === "consolidate") beforeConsolidation = before;
            console.log(
              "REFERENCE ENTER " +
                phase +
                " fields=" +
                before.fields +
                " missing=" +
                before.unresolved,
            );
            if (phase === "shape" && !captured) {
              captured = true;
              await savePrivateRepair("before-shape", {
                result: resultData(r),
                state,
                phase,
                options,
              });
            }
            const worked = await originalBatch(r, state, phase, options);
            stages.push({
              phase,
              ms: performance.now() - started,
              before,
              accepted: Array.isArray(worked.step.accepted)
                ? worked.step.accepted.length
                : worked.step.accepted,
              trials: worked.step.trials,
              stopReason: worked.step.stopReason,
            });
            console.log(
              "REFERENCE EXIT " + phase + " ms=" + Math.round(stages.at(-1).ms),
            );
            return worked;
          };
          try {
            await exclusive(gen);
            if (!R?.generationTiming)
              return {
                status: "generation-error",
                message: $("st").textContent,
                stages,
                beforeConsolidation,
              };
            const verificationStart = performance.now(),
              ready = productionReady(R, true),
              diagnostic = Paintability.diagnose(R),
              micro = Paintability.microfieldMetrics(R),
              source = PBN.sourceLedger(R).report();
            const consolidation = R.stats?.consolidation;
            if (!ready)
              await savePrivateRepair("failed-final", {
                result: resultData(R),
                diagnostic,
              });
            return {
              status: ready ? "pass" : "blocked",
              ready,
              fields: R.a.n,
              colors: R.used.length,
              faces: R.nf,
              W: R.W,
              H: R.H,
              px: R.px,
              unresolved: R.quality.unresolvedLabels,
              coverage: R.quality.labelCoverage,
              blockers: diagnostic.blockingTotal,
              counts: diagnostic.counts,
              hardMicrofields: micro.remainingHardMicrofields,
              singletons: micro.nonManualSingletons,
              brushFraction: R.quality.brushInaccessibleFraction,
              source,
              fieldBudget: R.fieldBudget,
              shapeSearch: R.productionRepair?.shapeSearch || null,
              repairStop: R.productionRepair?.stopReason,
              repairPasses: R.productionRepair?.passes,
              timing: R.generationTiming,
              coreStages: R.stats?.stageTimings,
              beforeConsolidation,
              consolidationDetails: consolidation
                ? {
                    timings: consolidation.timings,
                    passes: consolidation.passes,
                    initialBlockers: consolidation.initialBlockers,
                    finalBlockers: consolidation.finalBlockers,
                    accepted: consolidation.accepted,
                    sourceAccountBuilds: consolidation.sourceAccountBuilds,
                    stopReason: consolidation.stopReason,
                    microEyeCandidates: consolidation.micro?.eyeHighlights?.map(
                      (v) => v.diagnostics?.candidates || 0,
                    ),
                  }
                : null,
              stages,
              verificationMs: performance.now() - verificationStart,
              contourStatus: R.adaptiveState?.status,
              brushCores: R.adaptiveState?.report.brushCores?.counts,
            };
          } finally {
            runPaintabilityBatch = originalBatch;
            msg = originalMsg;
          }
        }, settings);
        // The browser remains independently closable even when JS/Worker stalls.
        timer = setInterval(() => {
          console.log(
            "WAIT " +
              item.id +
              " elapsed=" +
              Math.round((Date.now() - start) / 1000) +
              "s " +
              last,
          );
          p.evaluate(() => window.referenceProgress || "")
            .then((v) => {
              if (v) last = v;
            })
            .catch(() => {});
        }, 20000);
        let deadline;
        const result = await Promise.race([
          run,
          new Promise((_, reject) => {
            deadline = setTimeout(
              () => reject(Error("generation-timeout")),
              report.timeoutMs,
            );
          }),
        ]).finally(() => clearTimeout(deadline));
        report.cases = report.cases.filter((c) => c.id !== item.id);
        report.cases.push({
          id: item.id,
          inputHash,
          settings,
          ...result,
          wallMs: Date.now() - start,
        });
        console.log(
          "DONE " +
            item.id +
            " " +
            JSON.stringify({
              status: result.status,
              fields: result.fields,
              unresolved: result.unresolved,
              blockers: result.blockers,
              seconds: Math.round(result.timing?.totalMs / 1000),
              shapeSearch: result.shapeSearch,
            }),
        );
      } catch (e) {
        report.cases = report.cases.filter((c) => c.id !== item.id);
        report.cases.push({
          id: item.id,
          inputHash,
          settings,
          status: e.message === "generation-timeout" ? "timeout" : "error",
          error: e.message,
          lastStage: last,
          wallMs: Date.now() - start,
        });
        console.log("FAILED " + item.id + " " + e.message);
      } finally {
        clearInterval(timer);
        save();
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
