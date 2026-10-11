// Reuse the SAME frozen real map and the verified persisted graph. Exercise
// the actual portable application's Blob Worker, not a second fitter.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright"),
  C = require("../src/engine/contours/controller.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
(async () => {
  const input = process.argv[2];
  if (!input) throw Error("Provide private frozen full snapshot");
  const bytes = fs.readFileSync(input),
    snapshot = JSON.parse(bytes),
    verified = require("./contour-full-queue-verification.json");
  assert.equal(hash(bytes), verified.inputHash);
  const persisted = JSON.parse(
      fs.readFileSync(
        path.join(
          __dirname,
          "outputs/adaptive-contour/private-join-inspection.json",
        ),
      ),
    ),
    expected = C.renderGeometry(snapshot, persisted.graph, persisted.fitted),
    expectedHash = hash(JSON.stringify(expected));
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const start = performance.now();
    const actual = await page.evaluate(async (snapshot) => {
      const before = JSON.stringify(snapshot),
        began = performance.now();
      const result = await runAdaptiveWorker(snapshot, 0.6);
      return {
        result,
        browserWallMs: performance.now() - began,
        inputUnchanged: JSON.stringify(snapshot) === before,
        workerCleared: engineWorker === null && pendingEngine === null,
      };
    }, snapshot);
    const bridgeWallMs = performance.now() - start;
    assert.equal(
      hash(JSON.stringify(actual.result.geometry)),
      expectedHash,
      "Exact geometry parity with the verified full queue after module promotion/bundling",
    );
    assert.equal(
      actual.result.report.accepted,
      verified.attemptSummary.accepted,
    );
    assert.equal(
      actual.result.report.fallback,
      verified.fitFallbacks + verified.attemptSummary.rejected,
    );
    assert.equal(actual.inputUnchanged, true);
    assert.equal(actual.workerCleared, true);
    const report = {
      scope:
        "Same frozen real full map and labels in actual portable app Blob Worker; exact rendering geometry equality with independently validated full queue. No new segmentation or gallery. This controlled parity test omits app's additional conservative brush-core locks; synthetic integration tests cover those. Not a full generator timing or vector brush certificate.",
      inputHash: verified.inputHash,
      referenceReport: "contour-full-queue-verification.json",
      geometryHash: expectedHash,
      exactFullGeometryParity: true,
      fields: snapshot.geometry.paths.length,
      boundaries: snapshot.geometry.chains.length,
      unchangedInput: actual.inputUnchanged,
      workerCleared: actual.workerCleared,
      browserWallMs: actual.browserWallMs,
      bridgeWallMs,
      report: actual.result.report,
      hashes: Object.fromEntries(
        [
          "benchmark/adaptive-app-probe.cjs",
          "scripts/contour-bundle.cjs",
          "src/export/adaptive.js",
          "src/export/vector.js",
          "malowanie-po-numerach.html",
          ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
        ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, "..", f)))]),
      ),
    };
    fs.writeFileSync(
      path.join(__dirname, "adaptive-app-full-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        exactFullGeometryParity: true,
        accepted: report.report.accepted,
        fallback: report.report.fallback,
        browserWallMs: report.browserWallMs,
        timings: report.report.timings,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
