// Small end-of-stage A/B on real references; no gallery. Images/results with
// pixel coordinates remain in ignored outputs. Older code is read, never checked out.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/region-quality"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  records = [],
  reference = "610242d";
fs.mkdirSync(out, { recursive: true });
const old = execFileSync(
  "git",
  ["show", reference + ":malowanie-po-numerach.html"],
  { cwd: root, maxBuffer: 2e6 },
);
fs.writeFileSync(path.join(out, "reference.html"), old);
const cases = [
  {
    id: "group-standard",
    file: "ReferencjePicarta/45x65.png",
    size: "45x65",
    land: true,
    faces: 7,
    crop: [0.575, 0.14, 0.15, 0.15],
  },
  {
    id: "animal-portrait",
    file: "images.jpg",
    size: "45x55",
    land: false,
    crop: [0.2, 0.15, 0.6, 0.35],
  },
  {
    id: "animal-scene",
    file: "ReferencjePicarta/22.jpg",
    size: "45x65",
    land: true,
    faces: 0,
    crop: [0.265, 0.42, 0.2, 0.23],
  },
];
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const pages = [];
    for (const f of [
      path.join(out, "reference.html"),
      path.join(root, "malowanie-po-numerach.html"),
    ]) {
      const p = await browser.newPage();
      await p.goto("file:///" + f.replaceAll("\\", "/"));
      p.on("console", (m) => {
        if (m.text().startsWith("REGION_STAGE")) console.log(m.text());
      });
      pages.push(p);
    }
    for (const [index, item] of cases.entries()) {
      const pair = { id: item.id };
      const reuse = process.argv.includes("--current-only");
      if (reuse)
        pair.reference = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-0-private.json")),
        ).summary;
      for (const variant of reuse ? [1] : index % 2 ? [1, 0] : [0, 1]) {
        const p = pages[variant],
          seq = await p.evaluate(() => imgSeq);
        await p
          .locator("#fi")
          .setInputFiles(
            path.resolve(root, "../DodatkoweReferencje", item.file),
          );
        await p.waitForFunction((n) => !!img && imgSeq > n, seq);
        const trial = await p.evaluate(async (item) => {
          $("size").value = item.size;
          $("land").checked = item.land;
          $("production-profile").value = "1024";
          $("production-profile").onchange();
          $("nc").value = 30;
          $("dt").value = 3;
          $("seed").value = 42;
          $("repeat-lobe-numbers").checked = false;
          $("smoothing").value = "adaptive";
          $("tolerance-mm").value = 1.2;
          crop = { x: 0.5, y: 0.5, z: 1 };
          dc();
          const start = performance.now(),
            r = await build(42, outputPx()),
            buildMs = performance.now() - start;
          console.log(
            "REGION_STAGE " + item.id + " core " + Math.round(buildMs) + "ms",
          );
          const prepare = performance.now();
          await prepareProduction(r);
          const preparationMs = performance.now() - prepare;
          const finalize = performance.now();
          R = r;
          rf(r);
          const finalizeMs = performance.now() - finalize;
          const preview = performance.now();
          const image = paint(r, 1, "done", false),
            [x, y, w, h] = item.crop,
            c = document.createElement("canvas");
          c.width = 620;
          c.height = Math.round((620 * h * r.H) / (w * r.W));
          c.getContext("2d").drawImage(
            image,
            x * image.width,
            y * image.height,
            w * image.width,
            h * image.height,
            0,
            0,
            c.width,
            c.height,
          );
          const svg = productionReady(r, true)
              ? svgDocument(r, false, true)
              : null,
            previewMs = performance.now() - preview,
            totalMs = performance.now() - start;
          let de = 0,
            weighted = 0,
            weights = 0;
          for (let p = 0; p < r.cm.length; p++) {
            const source = PBN.lab(
                Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3)),
              ),
              d = Math.sqrt(PBN.delta2(source, r.pal[r.cm[p]].l)),
              weight = 1 + (r.pri[p] || 0);
            de += d;
            weighted += d * weight;
            weights += weight;
          }
          const micro = Paintability.microfieldMetrics(r),
            qa = r.quality,
            semantic = Paintability.featureInstances(r);
          return {
            result: resultData(r),
            diagnostic: r.paintabilityDiagnostic,
            image: c.toDataURL("image/png"),
            svg,
            cm: Array.from(r.cm),
            pri: Array.from(r.pri),
            palette: r.pal.map((p) => p.c),
            summary: {
              fields: r.a.n,
              faces: r.nf,
              colors: r.used.length,
              budget: r.fieldBudget.limit,
              exportReady: productionReady(r, true),
              unresolved: qa.unresolvedLabels,
              coverage: qa.labelCoverage,
              hardMicrofields: micro.remainingHardMicrofields,
              singletons: micro.nonManualSingletons,
              meanDeltaE: de / r.cm.length,
              semanticWeightedDeltaE: weighted / weights,
              featureInstances: semantic.filter((f) => f.supported).length,
              semanticWarnings: r.semanticWarnings,
              semanticQA: r.semanticQA,
              brushFraction: qa.brushInaccessibleFraction,
              thinTails: Paintability.terminalTails(r).size,
              neckWarnings: qa.fields.filter((f) => f.narrowNeck).length,
              repairOperations: r.productionRepair.accepted.length,
              neckOperations: r.neckRepair.accepted.length,
              core: {
                glyphChecks: r.fieldBudget.reduced.glyphChecks || 0,
                totalMs: r.stats.totalMs,
                stageTimings: r.stats.stageTimings,
                earlyThinMerges: r.stats.earlyThinMerges,
                earlyThinPixels: r.stats.earlyThinPixels,
                earlyThinCandidates: r.stats.earlyThinCandidates,
                microfields: r.stats.microfields,
                recoloredFields: r.stats.recoloredFields,
                colorErrorGain: r.stats.colorErrorGain,
                consolidation: {
                  timings: r.stats.consolidation.timings,
                  accepted: r.stats.consolidation.accepted,
                  finalBlockers: r.stats.consolidation.finalBlockers,
                },
              },
              contours: r.adaptiveState.report.timings,
              vectorOpening: r.adaptiveState.report.brushOpening.opening.counts,
              vectorBrush: r.adaptiveState.report.brushCores.counts,
              timings: {
                buildMs,
                preparationMs,
                finalizeMs,
                previewMs,
                totalMs,
              },
            },
          };
        }, item);
        fs.writeFileSync(
          path.join(out, item.id + "-" + variant + "-private.json"),
          JSON.stringify(trial),
        );
        fs.writeFileSync(
          path.join(out, item.id + "-" + variant + ".png"),
          Buffer.from(trial.image.split(",")[1], "base64"),
        );
        if (trial.svg)
          fs.writeFileSync(
            path.join(out, item.id + "-" + variant + ".svg"),
            trial.svg,
          );
        pair[variant ? "current" : "reference"] = trial.summary;
        if (item.faces !== undefined)
          assert.equal(trial.summary.faces, item.faces);
        assert.equal(trial.summary.hardMicrofields, 0);
        assert.equal(trial.summary.singletons, 0);
        assert.equal(trial.summary.vectorBrush.fits, trial.summary.fields);
        console.log(
          JSON.stringify({
            id: item.id,
            variant,
            fields: trial.summary.fields,
            ms: trial.summary.timings.totalMs,
            early: trial.summary.core.earlyThinMerges,
            semanticMs: trial.summary.semanticQA.elapsedMs,
          }),
        );
      }
      const a = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-0-private.json")),
        ),
        b = JSON.parse(
          fs.readFileSync(path.join(out, item.id + "-1-private.json")),
        );
      assert.deepEqual(b.pri, a.pri);
      assert.deepEqual(b.palette, a.palette);
      pair.changedPixelFraction =
        b.cm.reduce((s, c, i) => s + Number(c !== a.cm[i]), 0) / b.cm.length;
      records.push(pair);
      fs.writeFileSync(
        path.join(__dirname, "region-quality-results.json"),
        JSON.stringify(
          {
            scope:
              "Three real standard/30-color/16px references. Alternating single full A/B observations against 610242d; cold model/detection/system effects mean whole times are not a controlled speed benchmark. Actual source fidelity, semantic weighted error, invariant checks and final QA; six private crops only, no gallery.",
            reference,
            reusedReference: reuse,
            referenceHtmlHash: hash(old),
            currentHtmlHash: hash(
              fs.readFileSync(path.join(root, "malowanie-po-numerach.html")),
            ),
            records,
          },
          null,
          2,
        ) + "\n",
      );
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
