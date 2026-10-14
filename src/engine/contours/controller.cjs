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
function prepare(snapshot, options, progress) {
  const toleranceMm = options.toleranceMm;
  if (!(Number.isFinite(toleranceMm) && toleranceMm > 0 && toleranceMm <= 1.2))
    throw Error("Adaptive tolerance must be in (0, 1.2] mm");
  const timings = {},
    began = performance.now();
  let t = performance.now();
  const graph = A.adapt(snapshot);
  timings.adapterMs = performance.now() - t;
  progress("Dopasowanie wspólnych krzywych");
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
  fitBatch: A.fitCandidates,
  renderGeometry,
  brushCoreFields,
};
