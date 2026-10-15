// Frozen accepted maps only; no gallery or private geometry in scalar evidence.
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  os = require("node:os");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  cases = process.argv.slice(2).filter((v) => !v.startsWith("--")),
  quick = process.argv.includes("--quick"),
  original = process.argv.includes("--original"),
  rows = [];
if (!cases.length) cases.push("animal-portrait", "group-standard");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    for (const [index, id] of cases.entries()) {
      const bytes = fs.readFileSync(
          "benchmark/outputs/brush-certificate-frozen-review/" +
            id +
            "-1-private.json",
        ),
        saved = JSON.parse(bytes);
      let expected, semantic;
      for (const mode of quick ? (index % 2 ? [4, 1] : [1, 4]) : [1, 4, 4, 1]) {
        const page = await browser.newPage();
        const file =
          original && mode === 1
            ? "benchmark/outputs/parallel-contours/before.html"
            : "malowanie-po-numerach.html";
        await page.goto(pathToFileURL(path.resolve(file)).href);
        await page.evaluate((result) => {
          window.parallelInput = decodeResult(result);
          rf(parallelInput);
        }, saved.result);
        const freeBefore = os.freemem(),
          r = await page.evaluate(async (workers) => {
            const began = performance.now(),
              snapshot = adaptiveSnapshot(parallelInput),
              input = JSON.stringify(snapshot),
              result = await runAdaptiveWorker(snapshot, 1.2, {
                maxWorkers: workers,
              });
            parallelInput.adaptiveState = {
              geometry: result.geometry,
              report: result.report,
            };
            parallelInput.geometry = result.geometry;
            const svg = svgDocument(parallelInput, false),
              report = structuredClone(result.report);
            delete report.timings;
            delete report.guardTimings;
            delete report.parallelFit;
            delete report.brushOpening.totalMs;
            return {
              svg,
              report,
              totalMs: performance.now() - began,
              timings: result.report.timings,
              parallel: result.report.parallelFit,
              hardware: navigator.hardwareConcurrency,
              memory: navigator.deviceMemory,
              unchanged: JSON.stringify(snapshot) === input,
              activeWorker:
                !!engineWorker ||
                !!pendingEngine ||
                idleWorkers.has("adaptive"),
            };
          }, mode);
        const svgHash = hash(r.svg),
          qaHash = hash(JSON.stringify(r.report));
        expected ||= svgHash;
        semantic ||= qaHash;
        assert.equal(svgHash, expected, id + " exact SVG");
        assert.equal(qaHash, semantic, id + " exact full decisions/QA");
        assert(r.unchanged);
        assert(!r.activeWorker);
        if (mode === 4)
          assert(r.parallel.workers > 1, JSON.stringify(r.parallel));
        delete r.svg;
        delete r.report;
        const row = {
          id,
          workersRequested: mode,
          htmlHash: hash(fs.readFileSync(file)),
          inputHash: hash(bytes),
          svgHash,
          qaHash,
          hostFreeBytes: { before: freeBefore, after: os.freemem() },
          ...r,
        };
        rows.push(row);
        console.log(JSON.stringify(row));
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(
    "benchmark/parallel-contours-results.json",
    JSON.stringify(
      {
        scope:
          (original
            ? "Original serial vs new parallel"
            : "Current serial vs parallel") +
          " full controller/Worker on frozen accepted maps, fresh page/trial, all QA active; excludes detection, segmentation and preview. " +
          (quick
            ? "One alternating pair per image; preliminary."
            : "A/B/B/A per image; cold Workers each trial."),
        htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
        host: {
          cpu: os.cpus()[0]?.model,
          logicalThreads: os.cpus().length,
          ramBytes: os.totalmem(),
        },
        rows,
      },
      null,
      2,
    ) + "\n",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
