// Local saved segmentation only: no quantization, reduction or repair.
// Private pixels/previews stay in ignored outputs; report contains hashes/metrics.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const A = require("./lib/engine-contour-adapter.cjs"),
  G = require("./lib/contour-graph.cjs"),
  F = require("./lib/adaptive-contour.cjs");
const C = require("../tests/fixtures/contour-contract.cjs");
const P = require("../src/engine/core.js");
const hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
(async () => {
  const input = process.argv[2];
  if (!input) throw Error("Provide a local saved engine snapshot");
  const json = fs.readFileSync(input, "utf8"),
    crop = {
      x: Number(process.argv[3] || 220),
      y: Number(process.argv[4] || 430),
      side: Number(process.argv[5] || 96),
    };
  const fullImage = process.argv.includes("--full");
  const capturedSnapshot = process.argv.includes("--snapshot");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const detailMode = process.argv.includes("--details");
  const allBoundaries = process.argv.includes("--all");
  const tolerance = Number(
    process.argv.find((a) => a.startsWith("--tolerance="))?.split("=")[1] ||
      0.6,
  );
  if (!Number.isFinite(tolerance) || tolerance <= 0)
    throw Error("Invalid tolerance");
  const tag =
    process.argv.find((a) => a.startsWith("--tag="))?.split("=")[1] ||
    (fullImage ? "full" : "detail");
  if (!/^[a-z0-9-]+$/.test(tag)) throw Error("Invalid report tag");
  const suffix = detailMode || fullImage ? `-${tag}-${tolerance}` : "";
  const endpointWeight = process.argv.includes("--old-ranking") ? 0 : 2;
  const cornerWindowMm = Number(
    process.argv.find((a) => a.startsWith("--corner-window="))?.split("=")[1] ||
      6,
  );
  const report = {
    inputHash: hash(json),
    crop: fullImage ? null : crop,
    fullImage,
    capturedSnapshot,
    productionReady: false,
    detailMode,
    allBoundaries,
    toleranceMm: tolerance,
    endpointWeight,
    cornerWindowMm,
    scope: capturedSnapshot
      ? "Frozen browser-measured full snapshot: reuse geometry, labels and original numbers; no regeneration, quantization or repair. Private pixels/geometry/previews stay local. Only selected candidates are graph-validated unless allBoundaries is true; fit-only does not validate candidates."
      : fullImage
        ? "Full saved color map; current strong baseline and labels rebuilt once from saved palette/numbers. No quantization/reduction/repair. Compare frozen baseline labels and manual locks against prototype. Not original saved label positions (snapshot has no labels). Private previews local only."
        : "Cropped existing color map; boundary fields truncated and labels placed anew in crop. Not evidence that original full-image labels or all semantic features survive. No quantization/repair. Private previews local only.",
    timings: {},
  };
  const began = performance.now();
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    let t = performance.now();
    const snapshot = capturedSnapshot
      ? JSON.parse(json)
      : await page.evaluate(
          ({ json, crop, fullImage }) => {
            const src = JSON.parse(json, (_, v) =>
              v?.typed
                ? new { Uint8Array, Uint16Array, Uint32Array, Float32Array }[
                    v.typed
                  ](v.data)
                : v,
            );
            const { x, y, side } = crop;
            if (
              !fullImage &&
              (x < 0 || y < 0 || x + side > src.W || y + side > src.H)
            )
              throw Error("Crop outside input");
            const extract = (array) =>
              array
                ? Uint8Array.from(
                    { length: side * side },
                    (_, i) =>
                      array[
                        (y + Math.floor(i / side)) * src.W + x + (i % side)
                      ],
                  )
                : undefined;
            const r = fullImage
              ? {
                  ...src,
                  smoothing: "strong",
                  toleranceMm: 0.4,
                  minFontPt: src.minFontPt || 4.5,
                  brushMm: src.brushMm || 1,
                }
              : {
                  W: side,
                  H: side,
                  cm: extract(src.cm),
                  pri: extract(src.pri),
                  protect: extract(src.protect),
                  pal: src.pal,
                  px: src.px,
                  minFontPt: src.minFontPt || 4.5,
                  brushMm: 1,
                  toleranceMm: 0.4,
                  numberById: src.numberById,
                  smoothing: "strong",
                };
            const before = Array.from(r.cm);
            rf(r);
            const context = document.createElement("canvas").getContext("2d"),
              measure = (text, font) => {
                context.font = font + "px sans-serif";
                const m = context.measureText(text);
                return {
                  width: m.width,
                  height: Math.max(
                    font,
                    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
                  ),
                };
              };
            const lockedFields = [
              ...new Set(
                Array.from(r.protect || [], (v, i) =>
                  v ? r.a.id[i] : -1,
                ).filter((v) => v >= 0),
              ),
            ];
            const mm = 10 / r.px;
            return {
              geometry: r.geometry,
              px: r.px,
              W: r.W,
              H: r.H,
              cm: Array.from(r.cm),
              before,
              lockedFields,
              labels: r.labels.map((l) => ({
                ...l,
                metrics: l.unresolved
                  ? null
                  : PBN.labelMetrics(l.text, l.font, measure, l.angle),
              })),
              svgLabels: r.labels
                .filter((l) => !l.unresolved)
                .map((l) =>
                  PBN.numberLabelSVG(
                    { ...l, x: l.x * mm, y: l.y * mm, font: l.font * mm },
                    "#222",
                  ),
                )
                .join(""),
              colors: r.a.fields.map((f) => hex(r.pal[f.color].c)),
              priorities: r.a.fields.map((f) => f.priority),
            };
          },
          { json, crop, fullImage },
        );
    report.timings.snapshotMs = performance.now() - t;
    assert.deepEqual(snapshot.cm, snapshot.before);
    report.changedMapPixels = 0;
    report.mapHash = hash(Buffer.from(snapshot.cm));
    report.fields = snapshot.geometry.paths.length;
    report.dimensions = {
      widthPx: snapshot.W,
      heightPx: snapshot.H,
      pxPerCm: snapshot.px,
    };
    report.manualLockedFields = snapshot.lockedFields.length;
    if (process.argv.includes("--capture")) {
      const dir = path.join(__dirname, "outputs/adaptive-contour");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(
          dir,
          fullImage
            ? "private-full-snapshot.json"
            : "private-crop-snapshot.json",
        ),
        JSON.stringify(snapshot),
      );
    }
    report.readableLabels = snapshot.labels.filter((l) => !l.unresolved).length;
    report.unresolved = snapshot.labels.filter((l) => l.unresolved).length;
    t = performance.now();
    let graph;
    try {
      graph = A.adapt(snapshot);
    } catch (e) {
      report.blocker = { stage: "adapter", message: e.message };
      return;
    }
    report.timings.adapterMs = performance.now() - t;
    t = performance.now();
    const diagnostics = {};
    const baselineCPU = process.cpuUsage();
    const validation = G.validate(graph, graph, { diagnostics });
    const cpu = process.cpuUsage(baselineCPU);
    report.timings.baselineCPUMs = (cpu.user + cpu.system) / 1000;
    report.timings.baselineValidationMs = performance.now() - t;
    if (!validation.ok) {
      report.blocker = { stage: "baseline", ...validation, diagnostics };
      return;
    }
    console.log(
      `Full baseline PASS: ${report.fields} fields, ${graph.edges.length} boundaries, ${report.timings.baselineValidationMs.toFixed(1)} ms wall / ${report.timings.baselineCPUMs.toFixed(1)} ms CPU`,
    );
    t = performance.now();
    const fittingCPU = process.cpuUsage();
    // Detail mode allows automatic semantic boundaries in this isolated audit.
    // Manual locks and outer canvas boundaries remain excluded in every mode.
    const eligible = {
      ...graph,
      edges: graph.edges.map((e, i) => ({
        ...e,
        manual:
          e.manual ||
          [
            snapshot.geometry.chains[i].left,
            snapshot.geometry.chains[i].right,
          ].some((r) => !detailMode && r >= 0 && snapshot.priorities[r] >= 9),
      })),
    };
    const allEligible = eligible.edges
      .filter(
        (e) => !e.manual && !e.outer && (e.from !== e.to || e.seamMovable),
      )
      .sort(
        (a, b) =>
          (detailMode
            ? Number(b.from === b.to) - Number(a.from === a.to)
            : 0) ||
          C.length(b.raw) - C.length(a.raw) ||
          a.id - b.id,
      );
    const selected = allEligible.slice(0, allBoundaries ? Infinity : 12);
    report.selection = `${allBoundaries ? "All eligible boundaries" : "Longest 12 eligible boundaries"}; ${detailMode ? "closed loops first, automatic priorities allowed for isolated visual audit" : "priority >=9 frozen"}; manual locks hard; closed fallbacks may reduce candidate count`;
    report.graphSize = {
      nodes: graph.nodes.length,
      boundaries: graph.edges.length,
      fields: graph.faces.length,
      eligibleBoundaries: allEligible.length,
      selectedBoundaries: selected.length,
    };
    report.selectedChains = selected.map((e) => e.id);
    report.selectedClosedLoops = selected
      .filter((e) => e.from === e.to)
      .map((e) => e.id);
    const candidates = A.fitCandidates(
      { ...eligible, edges: selected },
      { toleranceMm: tolerance, endpointWeight, cornerWindowMm },
    );
    report.timings.fitMs = performance.now() - t;
    const fittedCPU = process.cpuUsage(fittingCPU);
    report.timings.fitCPUMs = (fittedCPU.user + fittedCPU.system) / 1000;
    if (process.argv.includes("--fit-only")) {
      report.fitOnly = true;
      report.candidates = candidates.length;
      report.candidateSegments = candidates.reduce(
        (n, c) => n + c.segments.length,
        0,
      );
      report.omittedClosedFallbacks = selected.length - candidates.length;
      return;
    }
    // Explain omitted closed candidates separately; do not include this repeated
    // diagnostic fit in the measured fitting/validation time.
    t = performance.now();
    report.closedLoopDiagnostics = selected
      .filter((e) => e.from === e.to)
      .map((e) => {
        const fit = require("./lib/closed-contour.cjs").fitClosed(e.raw, {
          toleranceMm: tolerance,
        });
        return { id: e.id, reason: fit.reason, trials: fit.trials };
      });
    report.timings.closedDiagnosticsMs = performance.now() - t;
    report.candidateComposition = candidates.map((c) => ({
      id: c.id,
      anchors: c.anchors.length,
      lines: c.segments.filter((s) => s.type === "L").length,
      curves: c.segments.filter((s) => s.type === "C").length,
      rawFallbacks: c.segments.filter((s) => s.rawFallback).length,
    }));
    t = performance.now();
    const retryEnabled = process.argv.includes("--retry");
    const retry = A.retryFactory(eligible, {
      toleranceMm: tolerance,
      endpointWeight,
      cornerWindowMm,
    });
    const variants = new Map(candidates.map((c) => [c.id, [c]]));
    let retryFitMs = 0;
    const retryCandidate = retryEnabled
      ? (original, attempt, failure) => {
          const begin = performance.now();
          const candidate = retry(original, attempt, failure);
          retryFitMs += performance.now() - begin;
          if (candidate) variants.get(original.id).push(candidate);
          return candidate;
        }
      : undefined;
    report.guardTimings = {};
    report.guardCounts = {};
    const result = G.applyCandidates(graph, candidates, {
      retryCandidate,
      timings: report.guardTimings,
      stats: report.guardCounts,
    });
    report.timings.validationMs = performance.now() - t - retryFitMs;
    report.timings.retryFitMs = retryFitMs;
    report.retryEnabled = retryEnabled;
    const acceptedCandidates = candidates.flatMap((c) => {
      const decision = result.decisions.find((d) => d.id === c.id);
      return decision.ok
        ? [variants.get(c.id)[decision.acceptedAttempt ?? 0]]
        : [];
    });
    if (process.argv.includes("--compare-validation")) {
      const samples = { full: [], incremental: [] },
        counts = {};
      // Warm both paths, then alternate order on identical immutable inputs.
      for (const incremental of [false, true])
        assert.deepEqual(
          G.applyCandidates(graph, candidates, { incremental, retryCandidate }),
          result,
        );
      for (let run = 0; run < 4; run++)
        for (const incremental of run % 2 ? [true, false] : [false, true]) {
          const key = incremental ? "incremental" : "full",
            stats = {},
            begin = performance.now();
          const checked = G.applyCandidates(graph, candidates, {
            incremental,
            retryCandidate,
            stats,
          });
          samples[key].push(performance.now() - begin);
          counts[key] = stats;
          assert.deepEqual(
            checked,
            result,
            "All decisions and final geometry must match",
          );
        }
      const median = (xs) => {
        const s = [...xs].sort((a, b) => a - b);
        return (s[1] + s[2]) / 2;
      };
      report.validationComparison = {
        samplesMs: samples,
        medianMs: {
          full: median(samples.full),
          incremental: median(samples.incremental),
        },
        counts,
        identical: true,
      };
    }
    report.decisions = result.decisions;
    const finalBegin = performance.now();
    report.finalGraphQA = G.validate(result.graph, graph);
    report.timings.finalGraphQAMs = performance.now() - finalBegin;
    assert.equal(report.finalGraphQA.ok, true, "Full final graph QA");
    report.attemptSummary = {
      candidates: candidates.length,
      accepted: result.decisions.filter((d) => d.ok).length,
      rejected: result.decisions.filter((d) => !d.ok).length,
      acceptedAfterRetry: result.decisions.filter(
        (d) => d.ok && d.acceptedAttempt > 0,
      ).length,
      attempts: result.decisions.reduce(
        (n, d) => n + (d.attempts?.length || 1),
        0,
      ),
      rejectionReasons: result.decisions
        .filter((d) => !d.ok)
        .reduce((counts, d) => {
          counts[d.reason] = (counts[d.reason] || 0) + 1;
          return counts;
        }, {}),
    };
    report.candidates = candidates.length;
    report.maxCertifiedErrorMm = Math.max(
      0,
      ...candidates.flatMap((c) => c.segments.map((s) => s.errorUpperMm || 0)),
    );
    assert.deepEqual(
      graph.faces.map((f) => f.labels),
      result.graph.faces.map((f) => f.labels),
    );
    report.changedChains = result.graph.edges
      .filter((e, i) => F.pathData(e) !== F.pathData(graph.edges[i]))
      .map((e) => e.id);
    report.newUnresolved = 0; // frozen readable envelopes checked on every accepted graph
    report.acceptedMetrics = acceptedCandidates.map((c) => {
      const edge = graph.edges.find((e) => e.id === c.id),
        before = F.flattenChain(edge),
        after = F.flattenChain(c);
      return {
        id: c.id,
        closed: edge.from === edge.to,
        beforeSegments: edge.segments.length,
        afterSegments: c.segments.length,
        turningBefore: C.turning(before),
        turningAfter: C.turning(after),
        // Closed candidates can choose another artificial seam: their
        // endpoint directions are not a correspondence-based metric.
        endpointTurnBefore:
          edge.from === edge.to ? null : F.endpointTurn(edge.raw, edge),
        endpointTurnAfter:
          edge.from === edge.to ? null : F.endpointTurn(edge.raw, c),
        errorUpperMm: Math.max(...c.segments.map((s) => s.errorUpperMm || 0)),
      };
    });
    const widthMm = (snapshot.W * 10) / snapshot.px,
      heightMm = (snapshot.H * 10) / snapshot.px;
    const svg = (g) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${(480 * heightMm) / widthMm}" viewBox="0 0 ${widthMm} ${heightMm}">${g.faces.map((f) => `<path fill="${snapshot.colors[f.id]}" fill-rule="evenodd" d="${A.facePath(g, f)}"/>`).join("")}<g fill="none" stroke="#444" stroke-width=".16" stroke-linejoin="round">${g.edges.map((e) => `<path d="${F.pathData(e)}"/>`).join("")}</g><g font-family="sans-serif" text-anchor="middle" dominant-baseline="central">${snapshot.svgLabels}</g></svg>`;
    const dir = path.join(__dirname, "outputs/adaptive-contour");
    fs.mkdirSync(dir, { recursive: true });
    if (process.argv.includes("--inspect-joins"))
      fs.writeFileSync(
        path.join(dir, "private-join-inspection.json"),
        JSON.stringify({
          graph,
          fitted: result.graph,
          candidates,
          decisions: result.decisions,
        }),
      );
    await page.setViewportSize({ width: 960, height: 510 });
    await page.setContent(
      `<style>body{margin:0;font:16px sans-serif}main{display:flex}section{width:480px}</style><main><section>Obecny strong${svg(graph)}</section><section>Prototyp ${tolerance} mm${svg(result.graph)}</section></main>`,
    );
    await page.evaluate(() => document.fonts.ready);
    const svgQABegin = performance.now();
    const glyphs = await page.evaluate(() =>
      [...document.querySelectorAll("svg")].map((root) =>
        [...root.querySelectorAll("text")].map((text) => {
          const group = text.parentElement,
            b = group.getBBox(),
            m = root.getCTM().inverse().multiply(group.getCTM());
          return [
            [b.x - 0.15, b.y - 0.15],
            [b.x + b.width + 0.15, b.y - 0.15],
            [b.x + b.width + 0.15, b.y + b.height + 0.15],
            [b.x - 0.15, b.y + b.height + 0.15],
          ].map(([x, y]) => {
            const p = new DOMPoint(x, y).matrixTransform(m);
            return [p.x, p.y];
          });
        }),
      ),
    );
    report.renderedGlyphQA = [];
    for (const [i, g] of [graph, result.graph].entries()) {
      const check = structuredClone(g);
      check.faces.forEach((f) => (f.labels = []));
      snapshot.labels
        .filter((l) => !l.unresolved)
        .forEach((l, j) =>
          check.faces[l.r].labels.push({ polygon: glyphs[i][j] }),
        );
      report.renderedGlyphQA.push(G.validate(check));
    }
    report.svgEnvelopeFailures = [graph, result.graph].map((g, i) =>
      snapshot.labels
        .filter((l) => !l.unresolved)
        .flatMap((l, j) => {
          const angle = ((l.angle || 0) * Math.PI) / 180,
            c = Math.cos(angle),
            s = Math.sin(angle);
          const rotate = ([x, y]) => [c * x + s * y, -s * x + c * y];
          const poly = glyphs[i][j].map(rotate),
            xs = poly.map((p) => p[0]),
            ys = poly.map((p) => p[1]);
          const x0 = Math.min(...xs),
            x1 = Math.max(...xs),
            y0 = Math.min(...ys),
            y1 = Math.max(...ys);
          const loops = G.rings(g, g.faces[l.r], 0.002).map((r) =>
            r.map(rotate),
          );
          return P.labelFits(
            loops,
            (x0 + x1) / 2,
            (y0 + y1) / 2,
            x1 - x0,
            y1 - y0,
            0,
          )
            ? []
            : [l.r];
        }),
    );
    report.newSvgEnvelopeFailures = report.svgEnvelopeFailures[1].filter(
      (id) => !report.svgEnvelopeFailures[0].includes(id),
    );
    report.timings.svgQAMs = performance.now() - svgQABegin;
    // A preview-scale getBBox is a diagnostic em-box, not actual glyph ink.
    // Investigate ONLY new alarms using the real SVG label renderer, fixed
    // font/margin, and two independent raster scales before accepting a result.
    const inkBegin = performance.now();
    const inkCPU = process.cpuUsage();
    report.svgInkDiagnostics = [];
    for (const id of report.newSvgEnvelopeFailures) {
      const l = snapshot.labels.find((l) => l.r === id && !l.unresolved);
      const mm = 10 / snapshot.px,
        font = l.font * mm;
      const qa = { width: l.metrics.width * mm, height: l.metrics.height * mm };
      // Keep the same physical raster precision, but allocate around the
      // measured glyph instead of a font*digit-count frame. Clipping still
      // throws in glyphInk; a large font must not allocate a gigapixel canvas.
      const extent = Math.max(2, qa.width / 2 + 1, qa.height / 2 + 1);
      const mark = P.numberLabelSVG({ ...l, x: 0, y: 0, font }, "black");
      const svgInk = `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * extent}" height="${2 * extent}" viewBox="${-extent} ${-extent} ${2 * extent} ${2 * extent}"><g font-family="sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${-l.angle || 0})">${mark}</g></svg>`;
      const rasters = await page.evaluate(
        require("./lib/glyph-ink.cjs").glyphInk,
        { svg: svgInk, extent },
      );
      const angle = ((l.angle || 0) * Math.PI) / 180,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const localLoops = [graph, result.graph].map((g) =>
        G.rings(g, g.faces[id], 0.002).map((r) =>
          r.map(([x, y]) => {
            x -= l.x * mm;
            y -= l.y * mm;
            return [c * x + s * y, -s * x + c * y];
          }),
        ),
      );
      const checks = rasters.map(({ ink, pixelMm, scale }) => ({
        scale,
        pixelMm,
        ink,
        insideMeasuredQA:
          ink.x >= -qa.width / 2 - pixelMm &&
          ink.y >= -qa.height / 2 - pixelMm &&
          ink.x + ink.width <= qa.width / 2 + pixelMm &&
          ink.y + ink.height <= qa.height / 2 + pixelMm,
        marginFits: localLoops.map((loops) =>
          P.labelFits(
            loops,
            ink.x + ink.width / 2,
            ink.y + ink.height / 2,
            ink.width,
            ink.height,
            0.15 + pixelMm,
          ),
        ),
      }));
      report.svgInkDiagnostics.push({
        field: id,
        text: l.text,
        angle: l.angle,
        fontPt: (font * 72) / 25.4,
        checks,
      });
    }
    report.timings.svgInkDiagnosticMs = performance.now() - inkBegin;
    const usedInkCPU = process.cpuUsage(inkCPU);
    report.timings.svgInkDiagnosticCPUMs =
      (usedInkCPU.user + usedInkCPU.system) / 1000;
    report.unresolvedSvgInkFailures = report.svgInkDiagnostics
      .filter((d) => d.checks.some((s) => !s.marginFits.every(Boolean)))
      .map((d) => d.field);
    report.measuredQAInkMismatches = report.svgInkDiagnostics
      .filter((d) => d.checks.some((s) => !s.insideMeasuredQA))
      .map((d) => d.field);
    assert.equal(
      report.unresolvedSvgInkFailures.length,
      0,
      "New SVG glyph ink/margin regressions",
    );
    report.productionReady = false;
    await page.screenshot({
      path: path.join(dir, `real-crop-comparison${suffix}.png`),
    });
    report.preview = "local ignored output";
  } catch (error) {
    report.blocker ||= { stage: "runtime", message: error.message };
    throw error;
  } finally {
    report.totalMs = performance.now() - began;
    report.hashes = Object.fromEntries(
      [
        "lib/engine-contour-adapter.cjs",
        "lib/contour-graph.cjs",
        "lib/adaptive-contour.cjs",
        "lib/closed-contour.cjs",
        "lib/continuous-guide.cjs",
        "lib/contour-spatial-index.cjs",
        "lib/glyph-ink.cjs",
        ...require("../scripts/contour-bundle.cjs").names.map(
          (name) => "../src/engine/contours/" + name + ".cjs",
        ),
      ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, f)))]),
    );
    fs.writeFileSync(
      path.join(__dirname, `real-contour-results${suffix}.json`),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(
      JSON.stringify(
        process.argv.includes("--summary")
          ? {
              fields: report.fields,
              readableLabels: report.readableLabels,
              unresolved: report.unresolved,
              blocker: report.blocker,
              attemptSummary: report.attemptSummary,
              graphSize: report.graphSize,
              fitOnly: report.fitOnly,
              candidates: report.candidates,
              guardTimings: report.guardTimings,
              guardCounts: report.guardCounts,
              finalGraphQA: report.finalGraphQA,
              newSvgEnvelopeFailures: report.newSvgEnvelopeFailures,
              unresolvedSvgInkFailures: report.unresolvedSvgInkFailures,
              timings: report.timings,
              totalMs: report.totalMs,
            }
          : report,
        null,
        2,
      ),
    );
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
