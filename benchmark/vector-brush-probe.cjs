// One current group image, no gallery. Only numeric summaries/hashes are public.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  B = require("../src/engine/contours/brush-core.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/vector-brush"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
fs.mkdirSync(out, { recursive: true });
function finalGraph(snapshot, geometry) {
  const graph = A.adapt(snapshot),
    mm = 10 / snapshot.px,
    nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  graph.edges.forEach((edge, i) => {
    let previous;
    const segments = [];
    for (const [, command, values] of geometry.chainData[i].matchAll(
      /([MLC])([^MLC]*)/g,
    )) {
      const numbers = values.trim().split(/\s+/).map(Number);
      assert(numbers.every(Number.isFinite));
      const ps = [];
      for (let k = 0; k < numbers.length; k += 2)
        ps.push([numbers[k] * mm, numbers[k + 1] * mm]);
      if (command === "M") {
        assert.equal(ps.length, 1);
        previous = ps[0];
      } else {
        assert.equal(ps.length, command === "L" ? 1 : 3);
        segments.push({ type: command, points: [previous, ...ps] });
        previous = ps.at(-1);
      }
    }
    edge.segments = segments;
    nodes.get(edge.from).point = segments[0].points[0];
    nodes.get(edge.to).point = segments.at(-1).points.at(-1);
  });
  return graph;
}
async function main() {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  let trial;
  try {
    const p = await browser.newPage();
    p.on("console", (msg) => {
      if (msg.text().startsWith("VECTOR_STAGE")) console.log(msg.text());
    });
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    await p
      .locator("#fi")
      .setInputFiles(
        path.resolve(
          root,
          "../DodatkoweReferencje/ReferencjePicarta/45x65.png",
        ),
      );
    await p.waitForFunction(() => !!img);
    trial = await p.evaluate(async () => {
      $("size").value = "45x65";
      $("land").checked = true;
      $("production-profile").value = "1024";
      $("production-profile").onchange();
      $("nc").value = 30;
      $("dt").value = 3;
      $("seed").value = 42;
      $("repeat-lobe-numbers").checked = true;
      $("sc").value = "auto";
      $("smoothing").value = "strong";
      $("tolerance-mm").value = 0.4;
      crop = { x: 0.5, y: 0.5, z: 1 };
      dc();
      const began = performance.now(),
        r = await build(42, outputPx()),
        buildMs = performance.now() - began,
        t = performance.now();
      console.log("VECTOR_STAGE core ready");
      await prepareProduction(r);
      rf(r);
      const preparationMs = performance.now() - t;
      r.smoothing = "adaptive";
      r.toleranceMm = 1.2;
      const baselineStart = performance.now();
      rf(r);
      const baselineMs = performance.now() - baselineStart,
        snapshot = adaptiveSnapshot(r),
        frozen = JSON.stringify({
          cm: Array.from(r.cm),
          labels: r.labels,
          extra: r.extraLabels,
          pal: r.pal,
        }),
        start = performance.now();
      console.log("VECTOR_STAGE adaptive contours");
      await prepareAdaptiveContours(r);
      const contourMs = performance.now() - start;
      if (r.smoothingStatus !== "adaptive")
        throw Error(r.adaptiveError || "No adaptive result");
      if (
        frozen !==
        JSON.stringify({
          cm: Array.from(r.cm),
          labels: r.labels,
          extra: r.extraLabels,
          pal: r.pal,
        })
      )
        throw Error("Map/numbers changed");
      const svg = svgDocument(r),
        totalMs = performance.now() - began;
      return {
        snapshot,
        geometry: r.geometry,
        report: r.adaptiveState.report,
        svg,
        summary: {
          faces: r.nf,
          fields: r.a.n,
          unresolved: r.labels.filter((l) => l.unresolved).length,
          exportReady: productionReady(r, true),
          buildMs,
          preparationMs,
          baselineMs,
          contourMs,
          totalMs,
          core: r.stats,
          detector: mpInfo.search,
        },
      };
    });
    fs.writeFileSync(
      path.join(out, "45x65-private.json"),
      JSON.stringify(trial),
    );
    fs.writeFileSync(path.join(out, "45x65-template.svg"), trial.svg);
  } finally {
    await browser.close();
  }
  assert.equal(trial.summary.faces, 7);
  assert.equal(trial.summary.unresolved, 0);
  assert.equal(trial.summary.exportReady, true);
  const baseline = A.adapt(trial.snapshot),
    final = finalGraph(trial.snapshot, trial.geometry),
    finalCheck = G.validate(final, baseline);
  assert.equal(finalCheck.ok, true, JSON.stringify(finalCheck));
  const before = B.graphCores(baseline),
    after = B.graphCores(final);
  assert.deepEqual(after.counts, trial.report.brushCores.counts);
  const lost = after.fields
    .filter((f, i) => before.fields[i].status === "fits" && f.status !== "fits")
    .map((f) => f.id);
  assert.equal(lost.length, 0, "No newly lost or uncertain brush cores");
  // Controlled comparison of this new diagnostic stage only: same final graph,
  // after full label validation, both methods warm, two alternating pairs.
  const run = (fast) => {
    const t = performance.now(),
      q = B.graphCores(final, { validatedLabelBoxes: fast });
    assert.deepEqual(q.counts, after.counts);
    return {
      fast,
      ms: performance.now() - t,
      queries: q.distanceEvaluations,
      labelCertificates: q.labelCertificates,
    };
  };
  run(false);
  run(true);
  const samples = [false, true, true, false].map(run),
    result = {
      scope:
        "One current 7-face group, adaptive 1.2 mm. Disk-core QA only; no certification of tails/necks/opening. Frozen cm, palette, primary and extra labels unchanged. Independent full final graph/label validation and boundary-distance diagnostic agree with production label-box certificates. Whole generation timings are one observation, not a controlled speed comparison.",
      summary: trial.summary,
      contours: { ...trial.report, brushCores: undefined },
      before: before.counts,
      after: after.counts,
      newCoreLosses: lost.length,
      fullFinalValidation: true,
      geometryHash: hash(JSON.stringify(trial.geometry)),
      coreStageSpeed: {
        scope:
          "Same final graph, two alternating pairs after warmup; new QA stage only",
        samples,
      },
      sourceHashes: Object.fromEntries(
        [
          "benchmark/vector-brush-probe.cjs",
          "src/export/adaptive.js",
          "src/export/vector.js",
          "malowanie-po-numerach.html",
          ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
        ].map((f) => [f, hash(fs.readFileSync(path.join(root, f)))]),
      ),
    };
  fs.writeFileSync(
    path.join(__dirname, "vector-brush-results.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(
    JSON.stringify({
      summary: trial.summary,
      counts: after.counts,
      coreStageSpeed: result.coreStageSpeed,
    }),
  );
}
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { finalGraph };
