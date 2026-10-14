// Fresh native worker diagnosis after a wall-time outlier. No re-detection,
// segmentation or gallery; all private data remains in ignored outputs.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  os = require("node:os"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const [input, key] = process.argv.slice(2);
if (!input || !/^[a-z0-9-]+$/.test(key || ""))
  throw Error("Usage: PRIVATE_RESULT output-key");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  data = JSON.parse(fs.readFileSync(input));
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage(),
      cdp = await browser.newBrowserCDPSession();
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const snapshot = await page.evaluate((saved) => {
      globalThis.runtimeResult = decodeResult(saved);
      rf(runtimeResult);
      return adaptiveSnapshot(runtimeResult);
    }, data.result);
    const before = (await cdp.send("SystemInfo.getProcessInfo")).processInfo,
      freeBefore = os.freemem(),
      start = performance.now(),
      actual = await page.evaluate(async () => {
        await prepareAdaptiveContours(runtimeResult);
        if (!runtimeResult.adaptiveState)
          throw Error(runtimeResult.adaptiveError || "No adaptive result");
        return {
          report: runtimeResult.adaptiveState.report,
          svg: svgDocument(runtimeResult, false, true),
          workerCleared: engineWorker === null && pendingEngine === null,
        };
      }),
      wallMs = performance.now() - start,
      after = (await cdp.send("SystemInfo.getProcessInfo")).processInfo,
      cpuMs = after
        .filter((p) => p.type === "renderer")
        .reduce(
          (sum, p) =>
            sum +
            Math.max(
              0,
              p.cpuTime - (before.find((b) => b.id === p.id)?.cpuTime || 0),
            ) *
              1000,
          0,
        );
    assert(actual.workerCleared);
    const exactSVG = actual.svg === data.svg;
    fs.mkdirSync("benchmark/outputs/runtime", { recursive: true });
    fs.writeFileSync(
      "benchmark/outputs/runtime/" + key + "-private.json",
      JSON.stringify({ snapshot }),
    );
    const report = {
      scope:
        "Fresh Edge page/worker on an accepted frozen result. Excludes segmentation/detection. Renderer CPU is the positive delta of surviving renderer processes and may undercount exited processes; not an explanation of a prior unprofiled outlier.",
      htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
      snapshotHash: hash(JSON.stringify(snapshot)),
      wallMs,
      hostFreeMemory: { before: freeBefore, after: os.freemem() },
      idleSleepRequested: process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
      rendererCpuMs: cpuMs,
      exactSVG,
      svgHash: hash(actual.svg),
      originalSVGHash: hash(data.svg),
      originalTimings: data.summary.contours,
      timings: actual.report.timings,
      fields: snapshot.geometry.paths.length,
      cores: actual.report.brushCores.counts,
    };
    fs.writeFileSync(
      "benchmark/" + key + "-results.json",
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
    assert(
      exactSVG,
      "Replayed frozen result must produce exactly the original SVG",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
