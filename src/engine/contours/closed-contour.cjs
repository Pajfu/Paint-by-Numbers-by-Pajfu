// Isolated closed chains: periodic smooth loops or separately fitted spans
// between fixed automatic corners. Explicit/manual protection remains hard.
const F = require("./adaptive-contour.cjs"),
  guide = require("./continuous-guide.cjs");
const C = require("./geometry-measure.cjs");
function bending(flat) {
  const ring = flat.slice(0, -1);
  let energy = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[(i - 1 + ring.length) % ring.length],
      b = ring[i],
      c = ring[(i + 1) % ring.length];
    const u = [b[0] - a[0], b[1] - a[1]],
      v = [c[0] - b[0], c[1] - b[1]];
    const length = (Math.hypot(...u) + Math.hypot(...v)) / 2;
    const angle = Math.atan2(
      u[0] * v[1] - u[1] * v[0],
      u[0] * v[0] + u[1] * v[1],
    );
    if (length > 1e-12) energy += (angle * angle) / length;
  }
  return energy;
}
function fitClosed(
  input,
  {
    toleranceMm = 0.6,
    flattenMm = 0.005,
    sampleMm = 0.05,
    manual = false,
    anchorIndices = [],
    autoCorners = true,
    candidateAllowed = null,
    fixedSeam = false,
    referenceCache = true,
    preparedTraversal = true,
  } = {},
) {
  if (
    ![toleranceMm, flattenMm, sampleMm].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    input.length < 4 ||
    input.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)))
  )
    throw Error("Invalid closed fitting input");
  if (candidateAllowed !== null && typeof candidateAllowed !== "function")
    throw Error("Invalid candidate constraint");
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  if (!same(input[0], input.at(-1))) throw Error("Expected closed chain");
  if (
    anchorIndices.some(
      (i) => !Number.isInteger(i) || i < 0 || i >= input.length,
    )
  )
    throw Error("Invalid anchor");
  const fallback = (reason) => ({
    ...F.fitSharedChain(input, { manual: true }),
    reason,
  });
  if (manual || anchorIndices.length) return fallback("protectedLoop");
  const ring = input
    .slice(0, -1)
    .filter((p, i) => !i || !same(p, input[i - 1]));
  if (ring.length < 3) return fallback("degenerateLoop");
  // Canonical physical start makes cyclic shifts of the same grid identical.
  const start = ring.reduce(
    (best, p, i) =>
      p[0] < ring[best][0] || (p[0] === ring[best][0] && p[1] < ring[best][1])
        ? i
        : best,
    0,
  );
  const first = fixedSeam ? 0 : start;
  let cornerAtStart = false,
    pinStart = fixedSeam;
  const raw = [...ring.slice(first), ...ring.slice(0, first)].map((p) =>
    p.slice(),
  );
  if (autoCorners) {
    const n = raw.length,
      periodic = [...raw, ...raw, ...raw, raw[0]];
    // Never let corner support span most of a small island (or wrap it).
    // 1/8 perimeter gives a circle 45 degrees of distributed turning while
    // a square vertex still retains its 90-degree discontinuity.
    const windowMm = Math.min(3, C.length([...raw, raw[0]]) / 8);
    let corners = F.corners(periodic, windowMm)
      .filter((i) => i >= n && i < 2 * n)
      .map((i) => i - n);
    if (fixedSeam && corners.length)
      corners = [...new Set([0, ...corners])].sort((a, b) => a - b);
    if (corners.length === 1) {
      // One genuine corner uses a pinned periodic knot with separate incoming
      // and outgoing derivatives, never an invented second corner.
      const i = corners[0];
      const head = raw.splice(0, i);
      for (const p of head) raw.push(p);
      pinStart = true;
      cornerAtStart = true;
      corners = [];
    }
    if (corners.length) {
      const segments = [],
        anchors = [0];
      let trials = 0,
        fallbackSegments = 0,
        offset = 0;
      for (let i = 0; i < corners.length; i++) {
        const a = corners[i],
          b = corners[(i + 1) % corners.length];
        const span =
          b > a
            ? raw.slice(a, b + 1)
            : [...raw.slice(a), ...raw.slice(0, b + 1)];
        const fit = F.fitSharedChain(span, {
          toleranceMm,
          flattenMm,
          sampleMm,
          autoCorners: false,
          candidateAllowed,
          referenceCache,
          preparedTraversal,
        });
        // Each corner separates spans intentionally. Never claim continuity
        // across them or let span-local identifiers alias across the ring.
        segments.push(
          ...fit.segments.map((s) => ({ ...s, continuousSpan: i + 1 })),
        );
        trials += fit.trials;
        fallbackSegments += fit.fallbackSegments;
        offset += span.length - 1;
        anchors.push(offset);
      }
      if (!segments.some((s) => s.type === "C")) return fallback("cornerLoop");
      return {
        segments,
        anchors,
        trials,
        fallbackSegments,
        reason: "cornerSpansCandidateOnly",
      };
    }
  }
  raw.push(raw[0]);
  const measure = referenceCache
    ? C.boundarySession(raw, sampleMm, { preparedTraversal })
    : (flat) => C.boundaryDistance(raw, flat, sampleMm, { preparedTraversal });
  let best = null,
    trials = 0;
  for (const candidate of guide.candidates(raw, true, {
    fixedStart: pinStart,
    cornerAtStart,
  })) {
    trials++;
    if (candidateAllowed && !candidateAllowed(candidate)) continue;
    const flat = F.flattenChain(candidate, flattenMm),
      upper = measure(flat).upperBoundMm + flattenMm;
    if (upper > toleranceMm) continue;
    const turn = C.turning([...flat, flat[1]]),
      energy = bending(flat);
    // Convex loops all turn 360 degrees: prefer smooth curvature, not the
    // fewest segments (which can turn a circle into a rounded polygon).
    if (
      !best ||
      turn < best.turn - 1e-6 ||
      (Math.abs(turn - best.turn) < 1e-6 && energy < best.energy - 1e-9)
    ) {
      best = { ...candidate, turn, energy };
      for (const s of best.segments) {
        s.errorUpperMm = upper;
        s.continuousSpan = 1;
      }
    }
  }
  if (!best) return fallback("closedBudgetFallback");
  return {
    ...best,
    anchors: [0, input.length - 1],
    trials,
    fallbackSegments: 0,
    reason: "periodicCandidateOnly",
  };
}
module.exports = { fitClosed };
