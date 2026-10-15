// Current implementation vs complete hypot diagnostics on frozen private cases.
// One full controller rerun verifies the actual local rollback without another
// detection/quantization/image-generation or gallery pass.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright"),
  { finalGraph } = require("./vector-brush-probe.cjs"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  O = require("../src/engine/contours/brush-opening.cjs"),
  C = require("../src/engine/contours/controller.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  records = [];
(async () => {
  for (const id of process.argv[2]
    ? [process.argv[2]]
    : ["45x65", "55x75", "22"]) {
    const bytes = fs.readFileSync(
        path.join(
          __dirname,
          "outputs/vector-brush-stage",
          id + "-private.json",
        ),
      ),
      d = JSON.parse(bytes),
      base = A.adapt(d.snapshot),
      g = finalGraph(d.snapshot, d.geometry);
    assert.equal(G.validate(g, base).ok, true);
    const a = O.graphOpening(g, { squaredDistances: false }),
      b = O.graphOpening(g);
    assert.deepEqual(
      b,
      a,
      "Every diagnostic and bound identical to hypot reference: " + id,
    );
    const record = {
      id,
      inputHash: hash(bytes),
      fullFinalValidation: true,
      identicalDiagnostics: true,
      diagnosticHash: hash(JSON.stringify(b)),
      counts: b.counts,
    };
    if (id === "22") {
      const t = performance.now(),
        r = C.run(d.snapshot, { toleranceMm: 1.2 });
      fs.writeFileSync(
        path.join(
          __dirname,
          "outputs/vector-brush-stage/22-controller-private.json",
        ),
        JSON.stringify(r),
      );
      assert.equal(
        G.validate(finalGraph(d.snapshot, r.geometry), base).ok,
        true,
      );
      record.nodeControllerMs = performance.now() - t;
      record.nodeGeometryHash = hash(JSON.stringify(r.geometry));
      record.nodeFullFinalValidation = true;
      // Exact regression compares the production Worker to its own earlier
      // browser result. Node is a separate independent geometry/safety check:
      // floating-point fits near competing span choices can differ by runtime.
      const browser = await chromium.launch({
        channel: process.env.PBN_BROWSER || "msedge",
        headless: true,
      });
      let worker;
      const workerStart = performance.now();
      try {
        const page = await browser.newPage();
        await page.goto(
          "file:///" +
            path
              .resolve(__dirname, "../malowanie-po-numerach.html")
              .replaceAll("\\", "/"),
        );
        worker = await page.evaluate(
          (s) => runAdaptiveWorker(s, 1.2),
          d.snapshot,
        );
      } finally {
        await browser.close();
      }
      assert.equal(
        G.validate(finalGraph(d.snapshot, worker.geometry), base).ok,
        true,
      );
      assert.equal(
        hash(JSON.stringify(worker.geometry)),
        hash(JSON.stringify(d.geometry)),
        "Current production Worker must retain exact frozen browser paths, including five reverted edges",
      );
      assert.equal(r.report.brushOpening.provenWorseFields.length, 1);
      assert.equal(r.report.brushOpening.fallbackEdges.length, 5);
      assert.deepEqual(
        worker.report.brushOpening.fallbackEdges,
        r.report.brushOpening.fallbackEdges,
      );
      record.workerMs = performance.now() - workerStart;
      record.workerGeometryHash = hash(JSON.stringify(worker.geometry));
      record.exactProductionWorkerGeometry = true;
      record.crossRuntimeDifferingPaths = worker.geometry.chainData.filter(
        (p, i) => p !== r.geometry.chainData[i],
      ).length;
      record.timings = worker.report.timings;
    }
    records.push(record);
    console.log(JSON.stringify(record));
  }
  fs.writeFileSync(
    path.join(__dirname, "vector-brush-verification.json"),
    JSON.stringify(
      {
        scope:
          "Three complete frozen current production graphs at 1.2 mm. All fields/physical bounds/QA warnings/cell budgets/refinement ordering exactly match original hypot diagnostics with identical numerical allowances. Independent full graph validation on all. Full production Worker rerun of the five-edge fallback retains exact earlier browser geometry. Independent Node controller also passes full QA; one safe path differs across Node/Edge, so cross-runtime bitwise fit equivalence is not asserted. No new segmentation/gallery. Earlier whole generation timings retain their source hashes.",
        records,
        sourceHashes: Object.fromEntries(
          [
            "benchmark/vector-brush-verification.cjs",
            ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
          ].map((f) => [
            f,
            hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
          ]),
        ),
      },
      null,
      2,
    ) + "\n",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
