// The worker sees an owned geometry/label snapshot, never live app buffers.
const A = require("./engine-contour-adapter.cjs"),
  G = require("./contour-graph.cjs"),
  F = require("./adaptive-contour.cjs"),
  M = require("./geometry-measure.cjs"),
  B = require("./brush-core.cjs"),
  O = require("./brush-opening.cjs"),
  P = require("./parallel-fit.cjs");
function renderGeometry(snapshot, baseline, graph, options = {}) {
  const scale = snapshot.px / 10,
    originalNodes = new Map(baseline.nodes.map((n) => [n.id, n.point])),
    finalNodes = new Map(graph.nodes.map((n) => [n.id, n.point]));
  const unchangedNode = (id) =>
    JSON.stringify(originalNodes.get(id)) ===
    JSON.stringify(finalNodes.get(id));
  // Keep untouched/manual pixel coordinates exact, including local fallbacks.
  const pixel = {
    ...graph,
    edges: graph.edges.map((e, i) => ({
      ...e,
      segments:
        JSON.stringify(e.segments) ===
        JSON.stringify(baseline.edges[i].segments)
          ? snapshot.geometry.chains[i].points.slice(1).map((p, j) => ({
              type: "L",
              points: [snapshot.geometry.chains[i].points[j], p],
            }))
          : e.segments.map((s, j) => ({
              ...s,
              points: s.points.map((p, k) =>
                j === 0 && k === 0 && unchangedNode(e.from)
                  ? snapshot.geometry.chains[i].points[0].slice()
                  : j === e.segments.length - 1 &&
                      k === s.points.length - 1 &&
                      unchangedNode(e.to)
                    ? snapshot.geometry.chains[i].points.at(-1).slice()
                    : p.map((v) => v * scale),
              ),
            })),
    })),
  };
  // The just-created pixel graph is owned and validated, with unique edge IDs.
  // Avoid rescanning thousands of edges for every face reference. Keep the
  // linear reference executable for complete rendering parity/performance tests.
  const lookup =
    options.indexed === false
      ? null
      : new Map(pixel.edges.map((e) => [e.id, e]));
  return {
    ...snapshot.geometry,
    paths: pixel.faces.map((f) =>
      G.rings(pixel, f, 0.005 * scale, lookup).map((ring) => ring.slice(0, -1)),
    ),
    chains: pixel.edges.map((e, i) => ({
      ...snapshot.geometry.chains[i],
      points: F.flattenChain(e, 0.005 * scale),
    })),
    faceData: pixel.faces.map((f) => A.facePath(pixel, f, lookup)),
    chainData: pixel.edges.map((e) => F.pathData(e)),
    adaptive: true,
    flattenErrorMm: 0.005,
  };
}
// Only curve coordinates and movable seam positions cross the file boundary.
// Incidence, faces, manual locks, raw guides and measured glyphs are rebuilt.
function savedCurves(baseline, graph) {
  return {
    version: 1,
    edges: graph.edges.flatMap((e, i) =>
      JSON.stringify(e.segments) === JSON.stringify(baseline.edges[i].segments)
        ? []
        : [
            [
              e.id,
              e.segments.map((s) => [
                s.type === "L" ? 0 : 1,
                ...s.points.flat(),
              ]),
            ],
          ],
    ),
    nodes: graph.nodes.flatMap((n, i) =>
      JSON.stringify(n.point) === JSON.stringify(baseline.nodes[i].point)
        ? []
        : [[n.id, ...n.point]],
    ),
  };
}
function prepare(snapshot, options, progress) {
  const toleranceMm = options.toleranceMm;
  if (!(Number.isFinite(toleranceMm) && toleranceMm > 0 && toleranceMm <= 1.2))
    throw Error("Adaptive tolerance must be in (0, 1.2] mm");
  const timings = {},
    began = performance.now();
  let t = performance.now();
  const graph = A.adapt(snapshot);
  timings.adapterMs = performance.now() - t;
  progress(
    options.restoring
      ? "Odtwarzanie zapisanych krzywych"
      : "Dopasowanie wspólnych krzywych",
  );
  const selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .map((edge) => ({ edge, length: M.length(edge.raw) }))
    .sort(
      (a, b) =>
        Number(b.edge.from === b.edge.to) - Number(a.edge.from === a.edge.to) ||
        b.length - a.length ||
        a.edge.id - b.edge.id,
    )
    .map(({ edge }) => edge);
  const fitOptions = {
    toleranceMm,
    endpointWeight: 2,
    cornerWindowMm: 6,
    referenceCache: options.referenceCache !== false,
    earlyDistanceReject: options.earlyDistanceReject !== false,
    onFitProgress: (done, total) =>
      progress(`Dopasowanie krzywych: ${done} / ${total} granic`),
  };
  return { graph, selected, fitOptions, timings, began };
}
function finish(snapshot, progress, prepared, candidates) {
  const { graph, selected, fitOptions, timings, began } = prepared;
  let t;
  const retry = A.retryFactory(graph, {
      ...fitOptions,
      onFitProgress: undefined,
    }),
    guardTimings = {},
    stats = {};
  let retryFitMs = 0;
  progress("Kontrola bezpieczeństwa konturów i numerów");
  t = performance.now();
  const result = G.applyCandidates(graph, candidates, {
    timings: guardTimings,
    onProgress: (done, total) =>
      progress(`Kontrola konturów i numerów: ${done} / ${total} granic`),
    onPhase: () => progress("Końcowa kontrola konturów i numerów"),
    stats,
    retryCandidate: (original, attempt, failure) => {
      const start = performance.now();
      const fitted = retry(original, attempt, failure);
      retryFitMs += performance.now() - start;
      return fitted;
    },
  });
  timings.guardMs = performance.now() - t - retryFitMs;
  timings.retryFitMs = retryFitMs;
  const review = O.review(
    graph,
    result.graph,
    { brushMm: snapshot.brushMm ?? 1 },
    progress,
  );
  timings.vectorBrushOpeningMs = review.report.totalMs;
  progress("Przygotowanie wspólnych ścieżek podglądu i eksportu");
  t = performance.now();
  const geometry = renderGeometry(snapshot, graph, review.graph);
  timings.renderGeometryMs = performance.now() - t;
  progress("Kontrola miejsca na pędzel w finalnych krzywych");
  t = performance.now();
  const brushCores = B.graphCores(review.graph, {
    brushMm: snapshot.brushMm ?? 1,
    validatedLabelBoxes: true,
  });
  timings.vectorBrushCoreMs = performance.now() - t;
  timings.totalMs = performance.now() - began;
  const reverted = new Set(review.report.fallbackEdges);
  const accepted = result.decisions.filter(
    (d) => d.ok && !reverted.has(d.id),
  ).length;
  return {
    geometry,
    savedCurves: savedCurves(graph, review.graph),
    report: {
      selected: selected.length,
      candidates: candidates.length,
      accepted,
      fallback: selected.length - accepted,
      manualEdges: graph.edges.filter((e) => e.manual).length,
      frozenLabels: graph.faces.reduce((n, f) => n + f.labels.length, 0),
      brushCores,
      brushOpening: review.report,
      timings,
      guardTimings,
      counts: stats,
    },
  };
}
function restore(snapshot, cache, options = {}, progress = () => {}) {
  const {
    graph: baseline,
    timings,
    began,
    selected,
  } = prepare(snapshot, { ...options, restoring: true }, progress);
  if (
    cache?.version !== 1 ||
    !Array.isArray(cache.edges) ||
    !Array.isArray(cache.nodes) ||
    cache.edges.length > baseline.edges.length ||
    cache.nodes.length > baseline.nodes.length
  )
    throw Error("Invalid saved contour schema");
  const graph = structuredClone(baseline),
    seen = new Set(),
    nodes = new Set();
  const extent =
    baseline.edges.reduce(
      (m, e) => e.raw.reduce((n, p) => Math.max(n, ...p.map(Math.abs)), m),
      1,
    ) *
      16 +
    options.toleranceMm +
    1;
  const point = (p) =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every((v) => Number.isFinite(v) && Math.abs(v) <= extent);
  const byEdge = new Map(graph.edges.map((e) => [e.id, e])),
    byNode = new Map(graph.nodes.map((n) => [n.id, n]));
  let segmentCount = 0;
  const maxSegments = Math.min(
    1000000,
    baseline.edges.reduce((n, e) => n + e.raw.length * 4 + 32, 0),
  );
  for (const entry of cache.edges) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      !byEdge.has(entry[0]) ||
      seen.has(entry[0]) ||
      !Array.isArray(entry[1]) ||
      !entry[1].length ||
      (segmentCount += entry[1].length) > maxSegments
    )
      throw Error("Invalid saved contour edge");
    seen.add(entry[0]);
    const edge = byEdge.get(entry[0]);
    if (edge.manual || edge.outer)
      throw Error("Saved contour changes a locked boundary");
    edge.segments = entry[1].map((s) => {
      if (
        !Array.isArray(s) ||
        ![0, 1].includes(s[0]) ||
        s.length !== (s[0] === 0 ? 5 : 9)
      )
        throw Error("Invalid saved contour segment");
      const points = [];
      for (let i = 1; i < s.length; i += 2) {
        const p = s.slice(i, i + 2);
        if (!point(p)) throw Error("Invalid saved contour coordinate");
        points.push(p);
      }
      // Preserve the renderer's changed-vs-exact-baseline decision, without
      // importing or trusting any serialized numerical error certificate.
      return { type: s[0] === 0 ? "L" : "C", points, cached: true };
    });
  }
  for (const n of cache.nodes) {
    if (
      !Array.isArray(n) ||
      n.length !== 3 ||
      !byNode.has(n[0]) ||
      nodes.has(n[0]) ||
      !point(n.slice(1))
    )
      throw Error("Invalid saved contour node");
    nodes.add(n[0]);
    byNode.get(n[0]).point = n.slice(1);
  }
  let t = performance.now();
  progress("Sprawdzanie zapisanych krzywych");
  const initial = G.validate(baseline, baseline);
  if (!initial.ok) throw Error("Invalid baseline: " + initial.reason);
  const checked = G.validate(graph, baseline);
  if (!checked.ok) throw Error("Invalid saved contours: " + checked.reason);
  timings.guardMs = performance.now() - t;
  t = performance.now();
  // Recompute the two-sided physical bound; file-provided error values or
  // hashes are not proof that a curve stays within the requested tolerance.
  const baselineEdges = new Map(baseline.edges.map((e) => [e.id, e]));
  for (const id of seen) {
    const edge = byEdge.get(id),
      old = baselineEdges.get(id);
    const coords = (e) => e.segments.map((s) => [s.type, s.points]);
    if (JSON.stringify(coords(edge)) === JSON.stringify(coords(old))) continue;
    const extra = edge.segments.some((s) => s.type === "C") ? 0.005 : 0,
      flat = F.flattenChain(edge, 0.005);
    let bound = Infinity;
    // Whole-chain resampling has a different phase from the certified fitting
    // spans. Refine a marginal upper bound rather than relaxing tolerance or
    // rejecting a valid curve due only to the coarse sampling allowance.
    for (const step of [0.05, 0.01, 0.002]) {
      bound = M.boundaryDistance(old.raw, flat, step, {
        rejectAboveMm: options.toleranceMm,
        extraErrorMm: extra,
      }).upperBoundMm + extra;
      if (bound <= options.toleranceMm) break;
    }
    if (bound > options.toleranceMm)
      throw Error("Saved contour exceeds physical tolerance");
  }
  timings.savedBoundsMs = performance.now() - t;
  timings.fitMs = 0;
  timings.retryFitMs = 0;
  const review = O.review(
    baseline,
    graph,
    { brushMm: snapshot.brushMm ?? 1 },
    progress,
  );
  if (review.report.fallbackEdges.length)
    throw Error("Saved contour fails brush review");
  timings.vectorBrushOpeningMs = review.report.totalMs;
  t = performance.now();
  const geometry = renderGeometry(snapshot, baseline, review.graph);
  timings.renderGeometryMs = performance.now() - t;
  t = performance.now();
  const brushCores = B.graphCores(review.graph, {
    brushMm: snapshot.brushMm ?? 1,
    validatedLabelBoxes: true,
  });
  timings.vectorBrushCoreMs = performance.now() - t;
  timings.totalMs = performance.now() - began;
  return {
    geometry,
    savedCurves: savedCurves(baseline, review.graph),
    report: {
      selected: selected.length,
      candidates: seen.size,
      accepted: seen.size,
      fallback: selected.length - seen.size,
      manualEdges: baseline.edges.filter((e) => e.manual).length,
      frozenLabels: baseline.faces.reduce((n, f) => n + f.labels.length, 0),
      brushCores,
      brushOpening: review.report,
      timings,
      cacheRestored: true,
    },
  };
}
function run(snapshot, options = {}, progress = () => {}) {
  const prepared = prepare(snapshot, options, progress),
    began = performance.now(),
    candidates = A.fitCandidates(
      { ...prepared.graph, edges: prepared.selected },
      prepared.fitOptions,
    );
  prepared.timings.fitMs = performance.now() - began;
  return finish(snapshot, progress, prepared, candidates);
}
async function runParallel(
  snapshot,
  options = {},
  progress = () => {},
  source,
) {
  const prepared = prepare(snapshot, options, progress),
    began = performance.now(),
    fitted = await P.fit(
      { ...prepared.graph, edges: prepared.selected },
      prepared.fitOptions,
      source,
      options.parallel,
    );
  prepared.timings.fitMs = performance.now() - began;
  const result = finish(snapshot, progress, prepared, fitted.candidates);
  result.report.parallelFit = fitted.report;
  return result;
}
function brushCoreFields(labels, px, brushMm) {
  return A.brushCoreFields(labels, px, brushMm, G.DEFAULT_FLAT_MM);
}
module.exports = {
  run,
  runParallel,
  restore,
  fitBatch: A.fitCandidates,
  renderGeometry,
  brushCoreFields,
};
