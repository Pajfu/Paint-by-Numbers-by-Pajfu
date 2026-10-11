// Independent checkpoint of the persisted full-queue experiment. The snapshot
// and geometry stay private; only aggregate/hash evidence is written publicly.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const A = require("./lib/engine-contour-adapter.cjs"),
  G = require("./lib/contour-graph.cjs");
const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const input = process.argv[2];
if (!input) throw Error("Provide the same private frozen full snapshot");
const reportName = "real-contour-results-full-queue-0.6.json",
  report = read(path.join(__dirname, reportName)),
  prefixName = "contour-structure-results-512.json",
  prefix = read(path.join(__dirname, prefixName)),
  captured = fs.readFileSync(input),
  snapshot = JSON.parse(captured),
  persisted = read(
    path.join(
      __dirname,
      "outputs/adaptive-contour/private-join-inspection.json",
    ),
  );
assert.equal(report.blocker, undefined, "Complete full experiment first");
assert.equal(report.fitOnly, undefined);
assert.equal(report.allBoundaries, true);
assert.equal(report.finalGraphQA.ok, true);
assert.equal(report.changedMapPixels, 0);
assert.equal(report.inputHash, hash(captured));
assert.equal(prefix.capturedHash, report.inputHash);
for (const [file, expected] of Object.entries(report.hashes))
  assert.equal(
    hash(fs.readFileSync(path.join(__dirname, file))),
    expected,
    file,
  );
assert.deepEqual(report.selectedChains.slice(0, 512), prefix.selectedChains);
assert.deepEqual(
  report.decisions.slice(0, prefix.candidates),
  prefix.decisions,
);
assert.equal(
  report.graphSize.selectedBoundaries,
  report.graphSize.eligibleBoundaries,
);
assert.equal(
  report.candidates +
    report.closedLoopDiagnostics.filter(
      (d) => !persisted.candidates.some((c) => c.id === d.id),
    ).length,
  report.graphSize.selectedBoundaries,
);
assert.equal(report.decisions.length, report.candidates);
assert.deepEqual(persisted.decisions, report.decisions);
assert.deepEqual(persisted.graph, A.adapt(snapshot));
assert.deepEqual(persisted.fitted.faces, persisted.graph.faces);
assert.equal(hash(JSON.stringify(persisted.graph)), prefix.inputGraphHash);
assert.equal(report.readableLabels, prefix.frozenReadableLabels);
assert.equal(report.newUnresolved, 0);
assert.deepEqual(report.unresolvedSvgInkFailures, []);
assert(
  report.svgInkDiagnostics.every(
    (d) =>
      d.checks.length === 2 &&
      d.checks.every((c) => c.insideMeasuredQA && c.marginFits.every(Boolean)),
  ),
);
assert.equal(
  report.attemptSummary.accepted + report.attemptSummary.rejected,
  report.candidates,
);
const began = performance.now(),
  validation = G.validate(persisted.fitted, persisted.graph),
  independentFinalMs = performance.now() - began;
assert.equal(validation.ok, true, "Validate again after disk roundtrip");
const locked = persisted.graph.edges.filter((e) => e.manual);
for (const edge of locked)
  assert.deepEqual(
    persisted.fitted.edges.find((e) => e.id === edge.id),
    edge,
  );
const segments = (graph) => ({
  total: graph.edges.reduce((n, e) => n + e.segments.length, 0),
  cubic: graph.edges.reduce(
    (n, e) => n + e.segments.filter((s) => s.type === "C").length,
    0,
  ),
});
const output = {
  scope:
    "One frozen real full graph, entire eligible queue; independent persisted-graph check and 512-boundary prefix equality. No new segmentation. Does not certify all photographs, vector brush accessibility or visual acceptance.",
  productionReady: false,
  sourceReport: reportName,
  prefixReport: prefixName,
  inputHash: report.inputHash,
  outputGraphHash: hash(JSON.stringify(persisted.fitted)),
  sourceHashes: Object.fromEntries(
    [
      "contour-full-queue-check.cjs",
      "real-contour-probe.cjs",
      "lib/contour-graph.cjs",
      "lib/contour-transaction-index.cjs",
      "lib/engine-contour-adapter.cjs",
      "lib/adaptive-contour.cjs",
      "lib/closed-contour.cjs",
      "lib/continuous-guide.cjs",
      "lib/contour-spatial-index.cjs",
      "lib/glyph-ink.cjs",
      "../tests/fixtures/contour-contract.cjs",
      "../src/engine/core.js",
    ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, f)))]),
  ),
  fields: report.fields,
  boundaries: report.graphSize.boundaries,
  selected: report.graphSize.selectedBoundaries,
  candidates: report.candidates,
  fitFallbacks: report.graphSize.selectedBoundaries - report.candidates,
  attemptSummary: report.attemptSummary,
  readableLabels: report.readableLabels,
  baselineUnresolved: report.unresolved,
  newUnresolved: 0,
  manualEdges: locked.length,
  unchangedMapAndFrozenLabels: true,
  identicalPrefixDecisions: true,
  finalValidation: validation,
  independentFinalMs,
  segments: {
    before: segments(persisted.graph),
    after: segments(persisted.fitted),
  },
  maxCertifiedErrorMm: report.maxCertifiedErrorMm,
  svgEnvelopeAlarms: report.newSvgEnvelopeFailures.length,
  svgInkRegressions: report.unresolvedSvgInkFailures.length,
  timings: report.timings,
  guardTimings: report.guardTimings,
  guardCounts: report.guardCounts,
  experimentTotalMs: report.totalMs,
};
fs.writeFileSync(
  path.join(__dirname, "contour-full-queue-verification.json"),
  JSON.stringify(output, null, 2) + "\n",
);
console.log(JSON.stringify(output, null, 2));
