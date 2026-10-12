const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
(async () => {
  const [projectPath, svgPath, tracePath] = process.argv.slice(2);
  if (!tracePath)
    throw Error(
      "Provide local project, its old SVG, and private independently calculated contour trace",
    );
  const projectBytes = fs.readFileSync(projectPath),
    svgBytes = fs.readFileSync(svgPath),
    project = JSON.parse(projectBytes),
    trace = JSON.parse(fs.readFileSync(tracePath));
  assert.equal(G.validate(trace.trace.graph, trace.baseline).ok, true);
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  let data;
  try {
    const p = await browser.newPage();
    await p.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    data = await p.evaluate(
      async ({ input, svg }) => {
        const r = decodeResult(input),
          t = performance.now();
        rf(r);
        const preparationMs = performance.now() - t,
          snapshot = adaptiveSnapshot(r),
          frozen = JSON.stringify({
            cm: Array.from(r.cm),
            labels: r.labels,
            extra: r.extraLabels,
            numbers: r.numberById,
          }),
          oldDoc = new DOMParser().parseFromString(svg, "image/svg+xml"),
          oldPaths = [...oldDoc.querySelectorAll("#kontury path")].map((e) =>
            e.getAttribute("d"),
          ),
          oldLabels = [...oldDoc.querySelectorAll("#numery text")].map((e) => ({
            text: e.textContent,
            font: +e.getAttribute("font-size"),
            transform: e.parentNode.getAttribute("transform"),
          }));
        const labels = () =>
          [...r.labels, ...r.extraLabels]
            .filter((l) => !l.unresolved)
            .map((l) => ({
              text: String(l.text),
              font: l.font,
              transform:
                "translate(" +
                l.x +
                " " +
                l.y +
                ") rotate(" +
                (l.angle || 0) +
                ")",
            }));
        const beforeLabels = labels();
        await prepareAdaptiveContours(r);
        if (!r.adaptiveState) throw Error(r.adaptiveError);
        const output = svgDocument(r, false, true),
          newDoc = new DOMParser().parseFromString(output, "image/svg+xml"),
          newPaths = [...newDoc.querySelectorAll("#kontury path")].map((e) =>
            e.getAttribute("d"),
          );
        const canvas = paint(r, 1, "tpl", false);
        return {
          geometry: r.geometry,
          report: r.adaptiveState.report,
          snapshot,
          preparationMs,
          totalMs: performance.now() - t,
          unchangedMapNumbersAndLabels:
            frozen ===
            JSON.stringify({
              cm: Array.from(r.cm),
              labels: r.labels,
              extra: r.extraLabels,
              numbers: r.numberById,
            }),
          exactOriginalSvgLabels:
            JSON.stringify(beforeLabels) === JSON.stringify(oldLabels),
          sharedExportGeometry:
            JSON.stringify(newPaths) === JSON.stringify(r.geometry.chainData),
          unresolved: r.quality.unresolvedLabels,
          fields: r.a.n,
          extra: r.extraLabels.length,
          ready: productionReady(r, true),
          workerCleared: engineWorker === null && pendingEngine === null,
          oldPaths,
          newPaths,
          output,
        };
      },
      { input: project.result, svg: svgBytes.toString() },
    );
  } finally {
    await browser.close();
  }
  assert(
    data.unchangedMapNumbersAndLabels &&
      data.exactOriginalSvgLabels &&
      data.sharedExportGeometry &&
      data.ready &&
      data.workerCleared,
  );
  assert.equal(data.fields, 1322);
  assert.equal(data.unresolved, 0);
  assert.equal(
    hash(JSON.stringify(data.geometry)),
    hash(JSON.stringify(trace.result.geometry)),
    "Exact full offline Worker / independently validated Node geometry equality",
  );
  function stair(path) {
    const cmds = [...path.matchAll(/([MLC])([^MLC]+)/g)];
    let p = cmds[0][2].trim().split(/[ ,]+/).map(Number),
      short = 0,
      curves = 0,
      turns = 0,
      previous = null;
    for (const cmd of cmds.slice(1)) {
      const values = cmd[2].trim().split(/[ ,]+/).map(Number),
        q = values.slice(-2),
        v = [q[0] - p[0], q[1] - p[1]];
      if (cmd[1] === "C") curves++;
      else {
        if ((v[0] === 0 || v[1] === 0) && Math.hypot(...v) <= 2) short++;
        if (
          previous &&
          Math.abs(
            Math.atan2(
              previous[0] * v[1] - previous[1] * v[0],
              previous[0] * v[0] + previous[1] * v[1],
            ),
          ) >
            Math.PI / 9
        )
          turns++;
      }
      previous = v;
      p = q;
    }
    return {
      short,
      curves,
      turns,
      suspect: curves === 0 && short >= 8 && turns >= 8,
    };
  }
  const before = data.oldPaths.map(stair),
    after = data.newPaths.map(stair),
    report = {
      scope:
        "Exact user-supplied saved project and SVG, no new segmentation/detection/palette. Before trace was exactly SVG-identical. Actual portable app RF and contour Worker compared with independently full-validated current Node graph; same region map, primary/repeated labels and paint numbers, exact shared SVG paths. Raster brush QA remains distinct from vector contour QA. Single total/stage times are observations, not controlled whole-generator speed claims. Stair metric is a line-only short-axis/many-turn diagnostic, not a universal visual-quality score.",
      projectHash: hash(projectBytes),
      referenceSvgHash: hash(svgBytes),
      fields: data.fields,
      extraLabels: data.extra,
      unresolved: data.unresolved,
      unchangedMapNumbersAndLabels: true,
      exactOriginalSvgLabels: true,
      sharedExportGeometry: true,
      exactNodeWorkerGeometry: true,
      independentFinalValidation: true,
      exportReady: true,
      workerCleared: true,
      preparationMs: data.preparationMs,
      totalMs: data.totalMs,
      report: data.report,
      stairDiagnostic: {
        before: before.filter((e) => e.suspect).length,
        after: after.filter((e) => e.suspect).length,
        remainingIds: after.flatMap((e, id) => (e.suspect ? [id] : [])),
      },
      geometryHash: hash(JSON.stringify(data.geometry)),
      hashes: Object.fromEntries(
        [
          "benchmark/label-aware-project-probe.cjs",
          "malowanie-po-numerach.html",
          "src/export/adaptive.js",
          "src/export/vector.js",
          "tests/adaptive-browser.cjs",
          ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
        ].map((f) => [
          f,
          hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
        ]),
      ),
    };
  fs.writeFileSync(
    path.join(__dirname, "label-aware-project-results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  const dir = path.dirname(tracePath);
  fs.writeFileSync(path.join(dir, "after.svg"), data.output);
  fs.writeFileSync(
    path.join(dir, "private-final-app.json"),
    JSON.stringify(data),
  );
  console.log(
    JSON.stringify({
      totalMs: report.totalMs,
      stages: report.report.timings,
      accepted: report.report.accepted,
      fallback: report.report.fallback,
      stair: report.stairDiagnostic,
      fields: data.fields,
      labels: true,
      unresolved: 0,
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
