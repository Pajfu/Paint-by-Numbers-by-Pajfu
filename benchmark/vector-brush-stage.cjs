// Bounded end-of-stage check of three requested references. No new gallery.
// Private snapshots/SVG/crops stay ignored; public report contains only metrics.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright"),
  { names } = require("../scripts/contour-bundle.cjs"),
  { finalGraph } = require("./vector-brush-probe.cjs"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  B = require("../src/engine/contours/brush-core.cjs");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/vector-brush-stage"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  cases = [
    {
      id: "45x65",
      ext: ".png",
      size: "45x65",
      faces: 7,
      crop: [0.575, 0.14, 0.15, 0.15],
      repeat: true,
    },
    {
      id: "55x75",
      ext: ".jpg",
      size: "55x75",
      faces: 8,
      crop: [0.17, 0.57, 0.19, 0.17],
      repeat: true,
    },
    {
      id: "22",
      ext: ".jpg",
      size: "45x65",
      faces: 0,
      crop: [0.265, 0.42, 0.2, 0.23],
      repeat: false,
    },
  ];
const sourceHashes = Object.fromEntries(
  [
    "benchmark/vector-brush-stage.cjs",
    "src/template.html",
    "src/export/adaptive.js",
    "src/export/vector.js",
    "src/app/project.js",
    "malowanie-po-numerach.html",
    ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
  ].map((f) => [f, hash(fs.readFileSync(path.join(root, f)))]),
);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    records = [];
  try {
    const p = await browser.newPage();
    p.on("console", (m) => {
      if (m.text().startsWith("VECTOR_STAGE")) console.log(m.text());
    });
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    assert.equal(await p.locator("#smoothing").inputValue(), "adaptive");
    assert.equal(await p.locator("#tolerance-mm").inputValue(), "1.2");
    for (const item of cases) {
      const seq = await p.evaluate(() => imgSeq);
      await p
        .locator("#fi")
        .setInputFiles(
          path.resolve(
            root,
            "../DodatkoweReferencje/ReferencjePicarta/" + item.id + item.ext,
          ),
        );
      await p.waitForFunction((n) => !!img && imgSeq > n, seq);
      const trial = await p.evaluate(async (item) => {
        $("size").value = item.size;
        $("land").checked = true;
        $("production-profile").value = "1024";
        $("production-profile").onchange();
        $("nc").value = 30;
        $("dt").value = 3;
        $("seed").value = 42;
        $("repeat-lobe-numbers").checked = item.repeat;
        $("sc").value = "auto";
        $("smoothing").value = "adaptive";
        $("tolerance-mm").value = 1.2;
        crop = { x: 0.5, y: 0.5, z: 1 };
        dc();
        const began = performance.now(),
          r = await build(42, outputPx()),
          buildMs = performance.now() - began;
        console.log("VECTOR_STAGE " + item.id + " prepared core");
        let snapshot, frozen, beforeColor, beforeTemplate;
        const renderCrop = (mode) => {
            const source = paint(r, 2, mode, false),
              c = document.createElement("canvas"),
              [x, y, w, h] = item.crop;
            c.width = 620;
            c.height = Math.round((620 * (h * r.H)) / (w * r.W));
            c.getContext("2d").drawImage(
              source,
              x * source.width,
              y * source.height,
              w * source.width,
              h * source.height,
              0,
              0,
              c.width,
              c.height,
            );
            return c.toDataURL("image/png");
          },
          original = runAdaptiveWorker;
        runAdaptiveWorker = async (s, t) => {
          snapshot = s;
          frozen = JSON.stringify({
            cm: Array.from(r.cm),
            pal: r.pal,
            labels: r.labels,
            extra: r.extraLabels,
            pri: Array.from(r.pri),
          });
          beforeColor = renderCrop("done");
          beforeTemplate = renderCrop("tpl");
          return original(s, t);
        };
        const prepStart = performance.now();
        try {
          await prepareProduction(r);
          rf(r);
          await prepareAdaptiveContours(r);
        } finally {
          runAdaptiveWorker = original;
        }
        const preparationMs = performance.now() - prepStart;
        if (r.smoothingStatus !== "adaptive")
          throw Error(r.adaptiveError || "Missing adaptive output");
        if (
          !snapshot ||
          frozen !==
            JSON.stringify({
              cm: Array.from(r.cm),
              pal: r.pal,
              labels: r.labels,
              extra: r.extraLabels,
              pri: Array.from(r.pri),
            })
        )
          throw Error("Frozen map/palette/labels/semantics changed");
        R = r;
        updateQuality();
        const svg = svgDocument(r, false),
          doc = new DOMParser().parseFromString(svg, "image/svg+xml"),
          meta = JSON.parse(doc.querySelector("metadata").textContent),
          report = r.adaptiveState.report,
          totalMs = performance.now() - began;
        return {
          snapshot,
          geometry: r.geometry,
          report,
          svg,
          beforeColor,
          beforeTemplate,
          afterColor: renderCrop("done"),
          afterTemplate: renderCrop("tpl"),
          summary: {
            W: r.W,
            H: r.H,
            px: r.px,
            canvasCm: dm(r.size, r.land).slice(0, 2),
            colors: r.used.length,
            faces: r.nf,
            fields: r.a.n,
            labels: r.labels.length,
            extraLabels: r.extraLabels.length,
            unresolved: r.labels.filter((l) => l.unresolved).length,
            exportReady: productionReady(r, true),
            buildMs,
            preparationMs,
            totalMs,
            contourMs: report.timings.applicationMs,
            productionWithoutContoursMs:
              preparationMs - report.timings.applicationMs,
            repeat: item.repeat,
            core: r.stats,
            meta,
            qualityText: $("quality").textContent,
          },
        };
      }, item);
      fs.writeFileSync(
        path.join(out, item.id + "-private.json"),
        JSON.stringify(trial),
      );
      fs.writeFileSync(path.join(out, item.id + "-template.svg"), trial.svg);
      for (const k of [
        "beforeColor",
        "beforeTemplate",
        "afterColor",
        "afterTemplate",
      ])
        fs.writeFileSync(
          path.join(out, item.id + "-" + k + ".png"),
          Buffer.from(trial[k].split(",")[1], "base64"),
        );
      assert.equal(trial.summary.faces, item.faces);
      assert.equal(trial.summary.unresolved, 0);
      assert.equal(trial.summary.exportReady, true);
      assert.equal(trial.report.brushOpening.opening.counts.unknown, 0);
      const baseline = A.adapt(trial.snapshot),
        final = finalGraph(trial.snapshot, trial.geometry),
        checked = G.validate(final, baseline);
      assert.equal(checked.ok, true, JSON.stringify(checked));
      const core = B.graphCores(final);
      assert.equal(core.counts.fits, trial.summary.fields);
      assert.deepEqual(core.counts, trial.summary.meta.vectorBrushCore.counts);
      assert.deepEqual(
        trial.summary.meta.vectorBrushOpening.counts,
        trial.report.brushOpening.opening.counts,
      );
      const summary = {
          ...trial.summary,
          meta: undefined,
          qualityText: undefined,
        },
        record = {
          id: item.id,
          summary,
          fullFinalValidation: true,
          unchangedMapPaletteLabelsSemantics: true,
          geometryHash: hash(JSON.stringify(trial.geometry)),
          cores: core.counts,
          contours: {
            accepted: trial.report.accepted,
            fallback: trial.report.fallback,
            timings: trial.report.timings,
          },
          opening: {
            counts: trial.report.brushOpening.opening.counts,
            fraction: trial.report.brushOpening.opening.inaccessibleFraction,
            workCells: trial.report.brushOpening.opening.workCells,
            provenWorseFields:
              trial.report.brushOpening.provenWorseFields.length,
            fallbackEdges: trial.report.brushOpening.fallbackEdges.length,
            finalValidation: trial.report.brushOpening.finalValidation,
          },
        };
      records.push(record);
      console.log(
        JSON.stringify({
          id: item.id,
          faces: summary.faces,
          fields: summary.fields,
          totalMs: summary.totalMs,
          opening: record.opening,
        }),
      );
      fs.writeFileSync(
        path.join(__dirname, "vector-brush-stage-results.json"),
        JSON.stringify(
          {
            scope:
              "Three current standard-profile references. Actual adaptive 1.2 mm production flow, two group photos with recovered faces and one animal picture. Disk-opening bounds/cores, independent final graph+labels, same map/colors/semantics/primary+extra labels through contour stage. Whole times are individual observations, not a controlled before/after speed comparison. No new gallery; private SVG/crops ignored.",
            sourceHashes,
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
