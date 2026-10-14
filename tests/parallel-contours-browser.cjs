const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    cdp = await browser.newBrowserCDPSession(),
    errors = [],
    checks = [];
  const targets = async () =>
    (await cdp.send("Target.getTargets")).targetInfos.filter(
      (t) => t.type === "worker",
    );
  const waitTargets = async (predicate) => {
    const start = performance.now();
    while (performance.now() - start < 10000) {
      const current = await targets();
      if (predicate(current)) return current;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw Error(
      "Worker lifecycle did not reach expected state: " +
        JSON.stringify(await targets()),
    );
  };
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    await page.evaluate(() => {
      const W = 384,
        H = 288,
        px = 20,
        cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = i % W,
            y = Math.floor(i / W),
            dx = (x % 24) - 12,
            dy = (y % 24) - 12,
            r = 8 + 0.7 * Math.sin(Math.atan2(dy, dx) * 5);
          return dx * dx + dy * dy < r * r
            ? 2 + ((Math.floor(x / 24) + Math.floor(y / 24)) % 3)
            : x < W / 2
              ? 0
              : 1;
        }),
        r = {
          W,
          H,
          px,
          cm,
          size: "45x55",
          land: true,
          smoothing: "adaptive",
          toleranceMm: 1.2,
          minFontPt: 4.5,
          brushMm: 1,
          pal: [40, 80, 120, 180, 230].map((v) => ({ c: [v, v, v] })),
          protect: new Uint8Array(W * H),
        };
      r.protect[12 * W + 12] = 1;
      rf(r);
      window.parallelResult = r;
      window.parallelSnapshot = adaptiveSnapshot(r);
      window.parallelFingerprint = JSON.stringify(parallelSnapshot);
    });
    const comparison = await page.evaluate(async () => {
      const clean = (r) => {
          const q = structuredClone(r);
          delete q.report.timings;
          delete q.report.guardTimings;
          delete q.report.parallelFit;
          delete q.report.brushOpening.totalMs;
          return JSON.stringify(q);
        },
        original = createAdaptiveContours().run(parallelSnapshot, {
          toleranceMm: 1.2,
        }),
        serial = await runAdaptiveWorker(parallelSnapshot, 1.2, {
          maxWorkers: 1,
        }),
        parallel = await runAdaptiveWorker(parallelSnapshot, 1.2, {
          hardwareConcurrency: 8,
          deviceMemory: 8,
        });
      window.parallelExpected = clean(serial);
      return {
        syncExact: clean(original) === clean(serial),
        parallelExact: clean(parallel) === clean(serial),
        workers: parallel.report.parallelFit.workers,
        batches: parallel.report.parallelFit.batches,
        unchanged: JSON.stringify(parallelSnapshot) === parallelFingerprint,
        manual: parallel.report.manualEdges,
        idle: !!engineWorker || !!pendingEngine || idleWorkers.has("adaptive"),
      };
    });
    assert(comparison.syncExact);
    assert(comparison.parallelExact);
    assert(comparison.workers > 1);
    assert(comparison.batches > comparison.workers);
    assert(comparison.unchanged);
    assert(comparison.manual > 0);
    assert(!comparison.idle);
    await waitTargets((ts) => ts.length === 0);
    checks.push(
      "real-nested-workers-exact-geometry-full-QA-manual-and-release",
    );
    const integrated = await page.evaluate(async () => {
      await prepareAdaptiveContours(parallelResult);
      const doc = new DOMParser().parseFromString(
        svgDocument(parallelResult, false),
        "image/svg+xml",
      );
      return {
        workers: parallelResult.adaptiveState?.report.parallelFit.workers,
        exactGeometry:
          JSON.stringify(parallelResult.geometry) ===
          JSON.stringify(JSON.parse(parallelExpected).geometry),
        ready: productionReady(parallelResult),
        svg:
          JSON.stringify(
            [...doc.querySelectorAll("#kontury path")].map((p) =>
              p.getAttribute("d"),
            ),
          ) === JSON.stringify(parallelResult.geometry.chainData),
      };
    });
    assert(integrated.workers > 1);
    assert(integrated.exactGeometry);
    assert(integrated.ready);
    assert(integrated.svg);
    await waitTargets((ts) => ts.length === 0);
    checks.push("application-preparation-fresh-export-QA-and-SVG");
    for (const failure of ["constructor", "runtime"]) {
      const recovered = await page.evaluate(async (failure) => {
        let source = adaptiveWorkerSource();
        if (failure === "constructor")
          source =
            "globalThis.Worker=class{constructor(){throw Error('test nested constructor')}};" +
            source;
        else
          source = source.replace(
            "candidates:C.fitBatch(e.data.graph,e.data.options)",
            'candidates:(()=>{throw Error("test nested runtime")})()',
          );
        const { result } = await workerJob("adaptive", () => source, {
          snapshot: parallelSnapshot,
          options: { toleranceMm: 1.2, parallel: { hardwareConcurrency: 8 } },
        });
        const report = result.report.parallelFit;
        delete result.report.timings;
        delete result.report.guardTimings;
        delete result.report.parallelFit;
        delete result.report.brushOpening.totalMs;
        return { exact: JSON.stringify(result) === parallelExpected, report };
      }, failure);
      assert(recovered.exact);
      assert.equal(recovered.report.workers, 1);
      assert(recovered.report.fallback);
      await waitTargets((ts) => ts.length === 0);
    }
    checks.push("nested-constructor-runtime-failure-exact-serial-recovery");
    const pending = page.evaluate(() =>
      runAdaptiveWorker(parallelSnapshot, 1.2, { hardwareConcurrency: 8 }).then(
        () => ({ canceled: false }),
        (e) => ({ canceled: e.message.includes("Anulowano") }),
      ),
    );
    await waitTargets((ts) => ts.length >= 3);
    await page.evaluate(() => cancelOperation());
    assert((await pending).canceled);
    await waitTargets((ts) => ts.length === 0);
    assert(
      await page.evaluate(
        () =>
          JSON.stringify(parallelSnapshot) === parallelFingerprint &&
          !engineWorker &&
          !pendingEngine,
      ),
    );
    checks.push(
      "cancel-terminates-coordinator-and-all-children-without-publishing",
    );
    const resumed = await page.evaluate(async () => {
      const r = await runAdaptiveWorker(parallelSnapshot, 1.2, {
        hardwareConcurrency: 8,
      });
      delete r.report.timings;
      delete r.report.guardTimings;
      delete r.report.parallelFit;
      delete r.report.brushOpening.totalMs;
      return JSON.stringify(r) === parallelExpected;
    });
    assert(resumed);
    await waitTargets((ts) => ts.length === 0);
    checks.push("successful-retry-after-cancel");
    const abandoned = page
      .evaluate(() =>
        runAdaptiveWorker(parallelSnapshot, 1.2, { hardwareConcurrency: 8 }),
      )
      .catch(() => null);
    await waitTargets((ts) => ts.length >= 3);
    await page.goto("about:blank");
    await abandoned;
    await waitTargets((ts) => ts.length === 0);
    checks.push("page-exit-terminates-whole-worker-tree");
    assert.deepEqual(errors, []);
    const results = {
      htmlHash: crypto
        .createHash("sha256")
        .update(fs.readFileSync("malowanie-po-numerach.html"))
        .digest("hex"),
      checks,
      comparison,
    };
    fs.writeFileSync(
      "benchmark/parallel-contours-regression-results.json",
      JSON.stringify(results, null, 2) + "\n",
    );
    console.log("PASS: " + checks.join(", "));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
