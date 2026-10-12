// Compare two private frozen-map contour captures, then verify the new result
// through the actual portable app Worker. Pixels/previews never enter the report.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright");
const G = require("../src/engine/contours/contour-graph.cjs"),
  C = require("../src/engine/contours/controller.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
(async () => {
  const [capturePath, beforePath, afterPath] = process.argv.slice(2);
  if (!afterPath)
    throw Error("Provide private capture, before and after contour JSON files");
  const captureBytes = fs.readFileSync(capturePath),
    capture = JSON.parse(captureBytes),
    before = JSON.parse(fs.readFileSync(beforePath)),
    after = JSON.parse(fs.readFileSync(afterPath));
  assert.deepEqual(before.baseline.faces, after.baseline.faces);
  assert.deepEqual(after.trace.graph.faces, after.baseline.faces);
  assert.equal(G.validate(after.trace.graph, after.baseline).ok, true);
  assert(
    after.trace.graph.edges.every((e) =>
      e.segments.every((s) => !s.rawFallback),
    ),
  );
  const guaranteed = new Set(
    C.brushCoreFields(capture.snapshot.labels, capture.snapshot.px, 1),
  );
  const snapshot = {
    ...capture.snapshot,
    lockedFields: capture.snapshot.lockedFields.filter(
      (id) => !guaranteed.has(id),
    ),
  };
  // Scope is a freshly generated unprotected reference, not a generic project:
  // never infer that arbitrary locked fields are only automatic core locks.
  assert.equal(snapshot.lockedFields.length, 0);
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  let actual;
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    actual = await page.evaluate(async (snapshot) => {
      const frozen = JSON.stringify(snapshot),
        t = performance.now(),
        r = await runAdaptiveWorker(snapshot, 0.6);
      return {
        geometry: r.geometry,
        report: r.report,
        browserWallMs: performance.now() - t,
        inputUnchanged: JSON.stringify(snapshot) === frozen,
        workerCleared: engineWorker === null && pendingEngine === null,
      };
    }, snapshot);
    assert.equal(
      hash(JSON.stringify(actual.geometry)),
      hash(JSON.stringify(after.result.geometry)),
    );
    assert.equal(actual.inputUnchanged, true);
    assert.equal(actual.workerCleared, true);
  } finally {
    await browser.close();
  }
  const summary = (d) => ({
    selected: d.result.report.selected,
    accepted: d.result.report.accepted,
    fallback: d.result.report.fallback,
    lockedEdges: d.result.report.manualEdges,
    frozenLabels: d.result.report.frozenLabels,
    rawFallbackSegments: d.trace.graph.edges.reduce(
      (n, e) => n + e.segments.filter((s) => s.rawFallback).length,
      0,
    ),
    timings: d.result.report.timings,
    guardTimings: d.result.report.guardTimings,
    rejectionReasons: d.trace.decisions
      .filter((d) => !d.ok)
      .reduce((s, d) => ((s[d.reason] = (s[d.reason] || 0) + 1), s), {}),
  });
  const report = {
    scope:
      "One newly generated local portrait, 45x55 cm landscape, default 30 colors/standard1024/seed42 and repeated labels. The exact same frozen region map, palette numbering and measured label boxes for both contour policies; before uses checkpoint88cdfb4 blanket core locks. No manual protection in this fresh reference. No claim to reproduce user crop or unspecified color choices. Full final validation and exact offline Worker equality; brush disk at checked number box only, not full vector accessibility. Single timings under varying load, not controlled speed comparison.",
    inputHash: hash(captureBytes),
    snapshotHash: hash(JSON.stringify(capture.snapshot)),
    settings: {
      size: "45x55",
      landscape: true,
      profile: "1024",
      colors: 30,
      detail: 3,
      seed: 42,
      repeatLobeNumbers: true,
      toleranceMm: 0.6,
      brushMm: 1,
      minFontPt: 4.5,
    },
    fields: capture.fields.length,
    readablePrimaryLabels:
      capture.snapshot.labels.filter((l) => !l.unresolved).length -
      capture.extra,
    extraLabels: capture.extra,
    unresolved: capture.unresolved,
    unchangedFaceReferencesAndLabels: true,
    independentFinalValidation: true,
    rawFallbacksRemoved: true,
    oldCoreLockedFields: capture.snapshot.lockedFields.length,
    newCoreLockedFields: snapshot.lockedFields.length,
    generationTimings: capture.timings,
    before: summary(before),
    after: summary(after),
    application: {
      exactGeometryParity: true,
      browserWallMs: actual.browserWallMs,
      inputUnchanged: actual.inputUnchanged,
      workerCleared: actual.workerCleared,
      report: actual.report,
    },
    geometryHash: hash(JSON.stringify(actual.geometry)),
    graphHash: hash(JSON.stringify(after.trace.graph)),
    hashes: Object.fromEntries(
      [
        "benchmark/contour-core-probe.cjs",
        "src/export/adaptive.js",
        "tests/adaptive-browser.cjs",
        "tests/engine-contour-adapter.test.cjs",
        "malowanie-po-numerach.html",
        ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
      ].map((f) => [
        f,
        hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
      ]),
    ),
  };
  fs.writeFileSync(
    path.join(__dirname, "contour-core-results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      before: report.before.accepted,
      after: report.after.accepted,
      fields: report.fields,
      labels: report.after.frozenLabels,
      unresolved: report.unresolved,
      exactWorker: true,
      applicationMs: report.application.browserWallMs,
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
