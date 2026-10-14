// Adaptive fitting. All coordinates are millimetres. Graph QA remains mandatory.
// Fits one shared OPEN chain; contour-graph validates topology and label geometry.
const {
  boundaryDistance,
  boundarySession,
  turning,
} = require("./geometry-measure.cjs");
const guide = require("./continuous-guide.cjs");
const sub = (a, b) => a.map((v, i) => v - b[i]);
const norm = (v) => Math.hypot(...v);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function pointDistance(p, a, b) {
  const v = sub(b, a),
    d = v[0] ** 2 + v[1] ** 2,
    t = Math.max(
      0,
      Math.min(1, (sub(p, a)[0] * v[0] + sub(p, a)[1] * v[1]) / (d || 1)),
    );
  return norm(sub(p, lerp(a, b, t)));
}
function cubic(p, t) {
  return lerp(
    lerp(lerp(p[0], p[1], t), lerp(p[1], p[2], t), t),
    lerp(lerp(p[1], p[2], t), lerp(p[2], p[3], t), t),
    t,
  );
}
function flatten(segment, epsilon = 0.005) {
  if (segment.type === "L") return segment.points.map((p) => p.slice());
  const out = [segment.points[0]];
  function visit(p, depth) {
    const error = Math.max(
      pointDistance(p[1], p[0], p[3]),
      pointDistance(p[2], p[0], p[3]),
    );
    if (error <= epsilon) {
      out.push(p[3]);
      return;
    }
    if (depth >= 20) throw Error("Flattening did not converge");
    const a = lerp(p[0], p[1], 0.5),
      b = lerp(p[1], p[2], 0.5),
      c = lerp(p[2], p[3], 0.5),
      d = lerp(a, b, 0.5),
      e = lerp(b, c, 0.5),
      m = lerp(d, e, 0.5);
    visit([p[0], a, d, m], depth + 1);
    visit([m, e, c, p[3]], depth + 1);
  }
  visit(segment.points, 0);
  return out;
}
function cumulative(ps) {
  const s = [0];
  for (let i = 1; i < ps.length; i++)
    s.push(s.at(-1) + norm(sub(ps[i], ps[i - 1])));
  return s;
}
// Compare endpoint directions over physical support, not the last raster step.
// This is a soft ranking cost; it does not move junctions or force adjacent
// branches of a junction to be tangent to one another.
function endpointTurn(raw, result) {
  const arc = cumulative(raw),
    total = arc.at(-1);
  if (!total) return 0;
  const at = (d) => {
    let i = 1;
    while (i < arc.length - 1 && arc[i] < d) i++;
    return lerp(
      raw[i - 1],
      raw[i],
      (d - arc[i - 1]) / (arc[i] - arc[i - 1] || 1),
    );
  };
  const support = Math.min(1.5, total / 2);
  const expected = [
    sub(at(support), raw[0]),
    sub(raw.at(-1), at(total - support)),
  ];
  const first = result.segments[0].points,
    last = result.segments.at(-1).points;
  const actual = [
    first
      .slice(1)
      .map((p) => sub(p, first[0]))
      .find((v) => norm(v) > 1e-12) || [0, 0],
    last
      .slice(0, -1)
      .reverse()
      .map((p) => sub(last.at(-1), p))
      .find((v) => norm(v) > 1e-12) || [0, 0],
  ];
  return expected.reduce((sum, a, i) => {
    const b = actual[i];
    return (
      sum +
      (Math.abs(
        Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]),
      ) *
        180) /
        Math.PI
    );
  }, 0);
}
// Physical-scale corner hint, not a semantic classifier. Explicit anchors take precedence.
function corners(ps, windowMm = 3, angleDeg = 75) {
  const s = cumulative(ps),
    at = (d) => {
      let i = 1;
      while (i < s.length - 1 && s[i] < d) i++;
      return lerp(ps[i - 1], ps[i], (d - s[i - 1]) / (s[i] - s[i - 1] || 1));
    },
    candidates = [];
  for (let i = 1; i < ps.length - 1; i++) {
    if (s[i] < windowMm || s.at(-1) - s[i] < windowMm) continue;
    const angleAt = (window) => {
      const a = sub(ps[i], at(s[i] - window)),
        b = sub(at(s[i] + window), ps[i]);
      return (
        (Math.acos(
          Math.max(
            -1,
            Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (norm(a) * norm(b) || 1)),
          ),
        ) *
          180) /
        Math.PI
      );
    };
    const angle = angleAt(windowMm);
    // A constant-curvature arc accumulates half the turning at half support;
    // an actual corner keeps it concentrated. Experimental 0.75 discriminator,
    // not semantic protection: explicit/manual anchors remain unconditional.
    if (angle >= angleDeg && angleAt(windowMm / 2) >= angle * 0.75)
      candidates.push({ i, angle });
  }
  const selected = [];
  for (const c of candidates.sort((a, b) => b.angle - a.angle || a.i - b.i))
    if (selected.every((i) => Math.abs(s[i] - s[c.i]) >= windowMm))
      selected.push(c.i);
  return selected.sort((a, b) => a - b);
}
function controls(ps) {
  const s = cumulative(ps),
    total = s.at(-1),
    ts = s.map((v) => v / (total || 1)),
    a = ps[0],
    b = ps.at(-1);
  let aa = 0,
    ab = 0,
    bb = 0,
    ra = [0, 0],
    rb = [0, 0];
  for (let i = 1; i < ps.length - 1; i++) {
    const t = ts[i],
      u = 1 - t,
      x = 3 * u * u * t,
      y = 3 * u * t * t;
    aa += x * x;
    ab += x * y;
    bb += y * y;
    for (let k = 0; k < 2; k++) {
      const r = ps[i][k] - u ** 3 * a[k] - t ** 3 * b[k];
      ra[k] += x * r;
      rb[k] += y * r;
    }
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-12)
    return { points: [a, lerp(a, b, 1 / 3), lerp(a, b, 2 / 3), b], ts };
  const points = [
    a,
    ra.map((v, k) => (v * bb - rb[k] * ab) / det),
    rb.map((v, k) => (v * aa - ra[k] * ab) / det),
    b,
  ];
  // Preserve each monotone coordinate of the input. Ordered Bezier controls
  // have a derivative with that sign; this prevents local backward loops.
  // It is not a graph-wide collision check for general chains.
  for (let k = 0; k < 2; k++) {
    const sign = Math.sign(b[k] - a[k]) || 1;
    if (!ps.every((p, i) => !i || sign * (p[k] - ps[i - 1][k]) >= 0)) continue;
    const extent = sign * (b[k] - a[k]);
    let u = Math.max(0, Math.min(extent, sign * (points[1][k] - a[k])));
    let v = Math.max(0, Math.min(extent, sign * (points[2][k] - a[k])));
    if (u > v) u = v = (u + v) / 2;
    points[1][k] = a[k] + sign * u;
    points[2][k] = a[k] + sign * v;
  }
  return { points, ts };
}
function fitSharedChain(input, options = {}) {
  const {
    toleranceMm = 0.4,
    flattenMm = 0.005,
    sampleMm = 0.05,
    manual = false,
    anchorIndices = [],
    autoCorners = true,
    maxSegments = 10000,
    continuous = true,
    endpointWeight = 2,
    cornerWindowMm = 6,
    candidateAllowed = null,
    referenceCache = true,
  } = options;
  if (
    input.length < 2 ||
    input.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)))
  )
    throw Error("Invalid chain");
  if (
    ![toleranceMm, flattenMm, sampleMm, cornerWindowMm].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    !Number.isInteger(maxSegments) ||
    maxSegments < 1 ||
    !Number.isFinite(endpointWeight) ||
    endpointWeight < 0
  )
    throw Error("Invalid fitting budget");
  if (
    anchorIndices.some(
      (i) => !Number.isInteger(i) || i < 0 || i >= input.length,
    )
  )
    throw Error("Invalid anchor");
  if (candidateAllowed !== null && typeof candidateAllowed !== "function")
    throw Error("Invalid candidate constraint");
  const raw = input.map((p) => p.slice()),
    segments = [];
  const anchors = [
    ...new Set([
      0,
      raw.length - 1,
      ...anchorIndices,
      ...(!manual && autoCorners
        ? corners(raw, Math.min(cornerWindowMm, cumulative(raw).at(-1) / 4))
        : []),
    ]),
  ].sort((a, b) => a - b);
  let trials = 0,
    fallbackSegments = 0;
  const sessions = new WeakMap(),
    measure = (ps, flat, extraErrorMm = 0) => {
      const rejection =
        options.earlyDistanceReject === false
          ? {}
          : { rejectAboveMm: toleranceMm, extraErrorMm };
      if (!referenceCache)
        return boundaryDistance(ps, flat, sampleMm, {
          prepared: options.preparedDistances !== false,
          shortSpatial: options.shortSpatial !== false,
          preparedTraversal: options.preparedTraversal !== false,
          ...rejection,
        });
      if (!sessions.has(ps))
        sessions.set(
          ps,
          boundarySession(ps, sampleMm, {
            prepared: options.preparedDistances !== false,
            shortSpatial: options.shortSpatial !== false,
            preparedTraversal: options.preparedTraversal !== false,
          }),
        );
      return sessions.get(ps)(flat, rejection);
    };
  const rawSegments = (ps) =>
    ps.slice(1).map((p, i) => ({
      type: "L",
      points: [ps[i], p],
      rawFallback: true,
      errorUpperMm: 0,
    }));
  // Closed chains need cyclic fitting and a graph-level check; preserve exactly for now.
  if (manual || norm(sub(raw[0], raw.at(-1))) === 0)
    return {
      segments: rawSegments(raw),
      anchors: [0, raw.length - 1],
      trials: 0,
      fallbackSegments: raw.length - 1,
      reason: manual ? "manualSnapshot" : "closedChainNotSupported",
    };
  function accepted(ps, segment) {
    trials++;
    if (candidateAllowed && !candidateAllowed({ segments: [segment] }))
      return false;
    const flat = flatten(segment, flattenMm),
      d = measure(ps, flat, segment.type === "C" ? flattenMm : 0);
    const upper = d.upperBoundMm + (segment.type === "C" ? flattenMm : 0);
    if (upper > toleranceMm) return false;
    segment.errorUpperMm = upper;
    return true;
  }
  function fit(ps, depth) {
    if (ps.length <= 2) {
      segments.push(...rawSegments(ps));
      fallbackSegments++;
      return;
    }
    if (depth >= 24 || segments.length >= maxSegments) {
      segments.push(...rawSegments(ps));
      fallbackSegments += ps.length - 1;
      return;
    }
    const line = { type: "L", points: [ps[0], ps.at(-1)] };
    if (accepted(ps, line)) {
      segments.push(line);
      return;
    }
    const candidate = controls(ps),
      curve = { type: "C", points: candidate.points };
    if (accepted(ps, curve)) {
      segments.push(curve);
      return;
    }
    let split = Math.floor(ps.length / 2),
      worst = -1;
    for (let i = 1; i < ps.length - 1; i++) {
      const error = norm(sub(ps[i], cubic(candidate.points, candidate.ts[i])));
      if (error > worst) {
        worst = error;
        split = i;
      }
    }
    fit(ps.slice(0, split + 1), depth + 1);
    fit(ps.slice(split), depth + 1);
  }
  for (let i = 1; i < anchors.length; i++) {
    const span = raw.slice(anchors[i - 1], anchors[i] + 1);
    if (!continuous) {
      fit(span, 0);
      continue;
    }
    const line = { type: "L", points: [span[0], span.at(-1)] };
    if (endpointWeight === 0 && accepted(span, line)) {
      segments.push(line);
      continue;
    }
    let best = null;
    const single = { segments: [{ type: "C", points: controls(span).points }] };
    for (const candidate of [
      { segments: [line] },
      single,
      ...guide.candidates(span),
    ]) {
      trials++;
      if (candidateAllowed && !candidateAllowed(candidate)) continue;
      const flat = flattenChain(candidate, flattenMm);
      const bound =
        measure(
          span,
          flat,
          candidate.segments.some((s) => s.type === "C") ? flattenMm : 0,
        ).upperBoundMm +
        (candidate.segments.some((s) => s.type === "C") ? flattenMm : 0);
      if (bound > toleranceMm) continue;
      const score =
        turning(flat) + endpointWeight * endpointTurn(span, candidate);
      if (
        !best ||
        score < best.score - 1e-6 ||
        (Math.abs(score - best.score) < 1e-6 &&
          candidate.segments.length < best.segments.length)
      ) {
        best = { ...candidate, score };
        for (const segment of best.segments) {
          segment.errorUpperMm = bound; // certified for entire anchor span
          segment.continuousSpan = i;
        }
      }
    }
    if (best) segments.push(...best.segments);
    else {
      // An unfit span stays exact. Do not introduce recursive raw-grid cusps
      // disguised as a successful smooth fit.
      segments.push(...rawSegments(span));
      fallbackSegments += span.length - 1;
    }
  }
  return {
    segments,
    anchors,
    trials,
    fallbackSegments,
    reason: "candidateOnly",
  };
}
function flattenChain(result, epsilon = 0.005) {
  return result.segments.flatMap((s, i) => {
    const p = flatten(s, epsilon);
    return i ? p.slice(1) : p;
  });
}
function reverseChain(result) {
  return {
    ...result,
    anchors: result.anchors.map((i) => result.anchors.at(-1) - i).reverse(),
    segments: [...result.segments]
      .reverse()
      .map((s) => ({ ...s, points: [...s.points].reverse() })),
  };
}
function pathData(result) {
  const pair = (p) => p.join(" ");
  return (
    "M" +
    pair(result.segments[0].points[0]) +
    result.segments
      .map((s) => s.type + s.points.slice(1).map(pair).join(" "))
      .join("")
  );
}
module.exports = {
  fitSharedChain,
  flatten,
  flattenChain,
  reverseChain,
  pathData,
  corners,
  cubic,
  endpointTurn,
};
