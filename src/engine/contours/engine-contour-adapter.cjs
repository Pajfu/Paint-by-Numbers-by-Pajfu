// Adapter for an actual geometry/label snapshot from rf().
const F = require("./adaptive-contour.cjs"),
  G = require("./contour-graph.cjs"),
  M = require("./geometry-measure.cjs");
const { fitClosed } = require("./closed-contour.cjs");
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const signed = (ps) =>
  ps.reduce((sum, p, i) => {
    const q = ps[(i + 1) % ps.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0) / 2;
// The same padded rectangle is used both by label QA and brush-core policy.
// A disk fits a rotated rectangle iff its diameter fits both local dimensions.
const LABEL_MARGIN_MM = 0.15;
function labelHalfBox(label, mm) {
  return [
    (label.metrics.width * mm) / 2 + LABEL_MARGIN_MM,
    (label.metrics.height * mm) / 2 + LABEL_MARGIN_MM,
  ];
}
function brushCoreFields(labels, px, brushMm, flatMm) {
  if (![px, brushMm, flatMm].every((v) => Number.isFinite(v) && v > 0))
    throw Error("Invalid brush-core measurement");
  return [
    ...new Set(
      labels
        .filter((l) => {
          if (
            l.unresolved ||
            !l.metrics ||
            ![l.metrics.width, l.metrics.height].every(
              (v) => Number.isFinite(v) && v > 0,
            )
          )
            return false;
          // Keep a flattening allowance on both sides. This is a candidate policy:
          // mandatory full entry/trial/final QA must still contain the entire box.
          return labelHalfBox(l, 10 / px).every(
            (half) => half >= brushMm / 2 + flatMm,
          );
        })
        .map((l) => l.r),
    ),
  ];
}
function adapt(snapshot) {
  const { geometry: g, px, labels, lockedFields = [] } = snapshot;
  if (!(Number.isFinite(px) && px > 0)) throw Error("Invalid physical scale");
  const mm = 10 / px,
    physical = (p) => p.map((v) => v * mm),
    locked = new Set(lockedFields);
  const nodes = new Map();
  const edges = g.chains.map((c, i) => {
    for (const [id, p] of [
      [c.start, c.points[0]],
      [c.end, c.points.at(-1)],
    ]) {
      if (nodes.has(id) && !same(nodes.get(id), physical(p)))
        throw Error("Inconsistent junction");
      nodes.set(id, physical(p));
    }
    return {
      id: i,
      from: c.start,
      to: c.end,
      manual: locked.has(c.left) || locked.has(c.right),
      outer: c.left < 0 || c.right < 0,
      raw: c.raw.map(physical),
      segments: c.points.slice(1).map((p, j) => ({
        type: "L",
        points: [physical(c.points[j]), physical(p)],
      })),
    };
  });
  for (const e of edges)
    e.seamMovable =
      e.from === e.to &&
      !e.manual &&
      !e.outer &&
      edges.filter((other) => other.from === e.from || other.to === e.from)
        .length === 1;
  const faces = g.paths.map((loops, r) => {
    const available = g.chains.flatMap((c, i) => [
      ...(c.right === r ? [{ id: i, reverse: false, points: c.points }] : []),
      ...(c.left === r
        ? [{ id: i, reverse: true, points: [...c.points].reverse() }]
        : []),
    ]);
    const refs = loops
      .map((ring) => {
        const result = [];
        let used = 0;
        while (used < ring.length) {
          const match = available.find(
            (c) =>
              c.points.length - 1 <= ring.length - used &&
              c.points.every((p, j) => same(p, ring[(used + j) % ring.length])),
          );
          if (!match) throw Error("Cannot map engine ring to shared chains");
          result.push({ id: match.id, reverse: match.reverse });
          available.splice(available.indexOf(match), 1);
          used += match.points.length - 1;
        }
        return { refs: result, area: signed(ring) };
      })
      .sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
    if (available.length || !refs.length)
      throw Error("Unused chains or empty face");
    if (refs.slice(1).some((v) => v.area * refs[0].area > 0))
      throw Error("Multiple outer rings unsupported");
    return {
      id: r,
      rings: refs.map((v) => v.refs),
      labels: labels
        .filter((l) => l.r === r && !l.unresolved)
        .map((l) => {
          if (!l.metrics || !(l.metrics.width > 0 && l.metrics.height > 0))
            throw Error("Real measured metrics required");
          const [w, h] = labelHalfBox(l, mm);
          const angle = ((l.angle || 0) * Math.PI) / 180,
            c = Math.cos(angle),
            s = Math.sin(angle);
          return {
            text: l.text,
            fontPt: (l.font * mm * 72) / 25.4,
            angle: l.angle || 0,
            marginMm: LABEL_MARGIN_MM,
            polygon: [
              [-w, -h],
              [w, -h],
              [w, h],
              [-w, h],
            ].map(([x, y]) => [
              l.x * mm + c * x - s * y,
              l.y * mm + s * x + c * y,
            ]),
          };
        }),
    };
  });
  return {
    nodes: [...nodes].map(([id, point]) => ({ id, point })),
    edges,
    faces,
  };
}
// Prefer feasible curves DURING fitting instead of discovering a glyph conflict
// only after expensive full local topology QA. This is only a rejection filter;
// every published candidate still needs the mandatory graph guard.
function labelConstraints(graph) {
  const map = new Map(),
    selected = new Set(graph.edges.map((e) => e.id));
  for (const face of graph.faces || []) {
    const ids = new Set(
      face.rings
        .flat()
        .map((r) => r.id)
        .filter((id) => selected.has(id)),
    );
    if (!ids.size) continue;
    const boxes = (face.labels || []).map((l) => ({
      polygon: l.polygon,
      sides: l.polygon.map((p, i) => ({
        type: "L",
        points: [p, l.polygon[(i + 1) % l.polygon.length]],
      })),
    }));
    if (!boxes.length) continue;
    for (const id of ids) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(...boxes);
    }
  }
  return map;
}
function contains(p, ring) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      yes = !yes;
  }
  return yes;
}
function avoidLabels(boxes, useBounds = true) {
  if (!boxes?.length) return null;
  return (candidate) =>
    candidate.segments.every((s) =>
      boxes.every(
        (box) =>
          (useBounds && G.boundsApart(s, { points: box.polygon })) ||
          (!contains(s.points[0], box.polygon) &&
            !contains(s.points.at(-1), box.polygon) &&
            box.sides.every((side) => G.disjoint(s, side))),
      ),
    );
}
// Keep only the short neighbourhood of a frozen label exact; fit the rest of
// a previously accepted boundary rather than falling back its whole chain.
function fitLabelAnchored(points, boxes, options, closed) {
  if (!boxes?.length) return null;
  const source = closed ? points.slice(0, -1) : points,
    radius = (options.toleranceMm ?? 0.4) + 0.005,
    anchors = source.flatMap((p, i) =>
      boxes.some((b) => M.toLine(p, [...b.polygon, b.polygon[0]]) <= radius)
        ? [i]
        : [],
    );
  if (closed && options.fixedSeam) anchors.push(0);
  if (!anchors.length) return null;
  if (closed && anchors.length < 2)
    anchors.push((anchors[0] + 1) % source.length);
  if (!closed) anchors.push(0, source.length - 1);
  const indices = [...new Set(anchors)].sort((a, b) => a - b),
    segments = [];
  for (let i = 0; i < (closed ? indices.length : indices.length - 1); i++) {
    const a = indices[i],
      b = indices[(i + 1) % indices.length],
      span =
        b > a
          ? source.slice(a, b + 1)
          : [...source.slice(a), ...source.slice(0, b + 1)],
      fit = F.fitSharedChain(span, { ...options, anchorIndices: [] });
    if (fit.segments.some((s) => s.rawFallback)) return null;
    segments.push(
      ...fit.segments.map((s) => ({ ...s, continuousSpan: i + 1 })),
    );
  }
  return {
    segments,
    anchors: indices,
    reason: closed ? "labelSpansCandidateOnly" : "candidateOnly",
  };
}
// Last local fallback: turn already accepted bevels into tangent curves while
// keeping glyph-adjacent corners exact. Junctions never move. Whole raw-error
// certification and the graph guard are still required, as for broad guides.
function roundedBaseline(points, allowed, radius, closed) {
  const segments = [],
    line = (a, b) => {
      if (!same(a, b)) segments.push({ type: "L", points: [a, b] });
    };
  let previous = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      v = points[i],
      b = points[i + 1],
      la = Math.hypot(v[0] - a[0], v[1] - a[1]),
      lb = Math.hypot(b[0] - v[0], b[1] - v[1]),
      cut = Math.min(radius, 0.4 * la, 0.4 * lb);
    if (
      (v[0] - a[0]) * (b[1] - v[1]) === (v[1] - a[1]) * (b[0] - v[0]) &&
      (v[0] - a[0]) * (b[0] - v[0]) + (v[1] - a[1]) * (b[1] - v[1]) > 0
    )
      continue;
    if (cut < 1e-10) {
      line(previous, v);
      previous = v;
      continue;
    }
    const before = v.map((x, k) => x + ((a[k] - x) * cut) / la),
      after = v.map((x, k) => x + ((b[k] - x) * cut) / lb),
      corner = {
        type: "C",
        points: [
          before,
          before.map((x, k) => x + (2 * (v[k] - x)) / 3),
          after.map((x, k) => x + (2 * (v[k] - x)) / 3),
          after,
        ],
      };
    if (allowed && !allowed({ segments: [corner] })) {
      line(previous, v);
      previous = v;
      continue;
    }
    line(previous, before);
    segments.push(corner);
    previous = after;
  }
  line(previous, points.at(-1));
  return {
    segments,
    anchors: [0, points.length - 1],
    reason: closed ? "labelSpansCandidateOnly" : "candidateOnly",
    fitSource: "localBaselineRounding",
  };
}
function fitCandidates(graph, options = {}) {
  const constraints =
    options.respectLabels === false ? new Map() : labelConstraints(graph);
  return graph.edges
    .filter((e) => !e.manual && !e.outer)
    .flatMap((e, index, all) => {
      if (index % 100 === 0) options.onFitProgress?.(index, all.length);
      const fitOptions = {
        ...options,
        fixedSeam: e.from === e.to && !e.seamMovable,
        // Kept only as a reproducible experiment; full-queue timing did not
        // establish a gain. Production retains the original label-side filter.
        candidateAllowed: avoidLabels(
          constraints.get(e.id),
          options.labelBounds === true,
        ),
      };
      const fitSource = (source) =>
        e.from === e.to
          ? fitClosed(source, fitOptions)
          : F.fitSharedChain(source, fitOptions);
      let fit = fitSource(e.raw);
      const usable = (fit) =>
        !fit.segments.some((s) => s.rawFallback) &&
        (e.from !== e.to ||
          [
            "periodicCandidateOnly",
            "cornerSpansCandidateOnly",
            "labelSpansCandidateOnly",
          ].includes(fit.reason));
      if (
        !usable(fit) &&
        options.baselineFit !== false &&
        !options.anchorIndices?.length
      ) {
        // Glyphs were placed in the accepted rounded engine geometry, which can
        // have more clearance than raw grid steps. Use it only as another guide:
        // independently certify the complete candidate against ORIGINAL raw.
        const flattenMm = options.flattenMm || 0.005,
          sampleMm = options.sampleMm || 0.05;
        const basePoints = F.flattenChain(e, flattenMm),
          budget = options.toleranceMm ?? 0.4;
        const certify = (guided) => {
          if (!guided || !usable(guided)) return false;
          const flat = F.flattenChain(guided, flattenMm),
            bound =
              M.boundaryDistance(e.raw, flat, sampleMm, {
                prepared: options.preparedDistances !== false,
                shortSpatial: options.shortSpatial !== false,
                preparedTraversal: options.preparedTraversal !== false,
                ...(options.earlyDistanceReject === false
                  ? {}
                  : {
                      rejectAboveMm: budget,
                      extraErrorMm: guided.segments.some((s) => s.type === "C")
                        ? flattenMm
                        : 0,
                    }),
              }).upperBoundMm +
              (guided.segments.some((s) => s.type === "C") ? flattenMm : 0);
          if (bound > budget) return false;
          fit = {
            ...guided,
            fitSource: guided.fitSource || "acceptedBaseline",
          };
          for (const s of fit.segments) s.errorUpperMm = bound;
          return true;
        };
        if (
          !certify(fitSource(basePoints)) &&
          !certify(
            fitLabelAnchored(
              basePoints,
              constraints.get(e.id),
              fitOptions,
              e.from === e.to,
            ),
          )
        ) {
          const allowance =
            budget -
            M.boundaryDistance(e.raw, basePoints, sampleMm, {
              prepared: options.preparedDistances !== false,
              shortSpatial: options.shortSpatial !== false,
              preparedTraversal: options.preparedTraversal !== false,
            }).upperBoundMm -
            flattenMm;
          const smaller =
            allowance > sampleMm / 2 + flattenMm
              ? { ...fitOptions, toleranceMm: allowance }
              : null;
          if (
            !smaller ||
            (!certify(
              e.from === e.to
                ? fitClosed(basePoints, smaller)
                : F.fitSharedChain(basePoints, smaller),
            ) &&
              !certify(
                fitLabelAnchored(
                  basePoints,
                  constraints.get(e.id),
                  smaller,
                  e.from === e.to,
                ),
              ))
          ) {
            for (const fraction of [1 / 3, 1 / 6, 1 / 12])
              if (
                certify(
                  roundedBaseline(
                    basePoints,
                    fitOptions.candidateAllowed,
                    budget * fraction,
                    e.from === e.to,
                  ),
                )
              )
                break;
          }
        }
      }

      // Keep the accepted engine snapshot, not raw stairs, on a closed fallback.
      if (
        e.from === e.to &&
        ![
          "periodicCandidateOnly",
          "cornerSpansCandidateOnly",
          "labelSpansCandidateOnly",
        ].includes(fit.reason)
      )
        return [];
      // Failed anchor spans must retain the accepted engine contour. Publishing
      // rawFallback segments would put raster stairs back into a rounded baseline.
      if (fit.segments.some((s) => s.rawFallback)) return [];
      return [
        {
          id: e.id,
          ...fit,
          ...(e.from === e.to ? { seamPoint: fit.segments[0].points[0] } : {}),
        },
      ];
    });
}
function facePath(graph, face, lookup = null) {
  return face.rings
    .map((refs) => {
      let d = "";
      for (const ref of refs) {
        let e = {
          ...(lookup
            ? lookup.get(ref.id)
            : graph.edges.find((e) => e.id === ref.id)),
          anchors: [0, 1],
        };
        if (ref.reverse) e = F.reverseChain(e);
        const path = F.pathData(e);
        d += d ? path.slice(path.search(/[LC]/)) : path;
      }
      return d + "Z";
    })
    .join("");
}
// Lazily refit only a rejected edge, with smaller physical error budgets.
// A smaller budget is not itself a safety proof: the graph guard checks each.
function retryFactory(graph, options = {}) {
  const tolerance = options.toleranceMm ?? 0.4,
    edges = new Map();
  // Own one retry session; retain Array.find's first match even on invalid IDs.
  for (const edge of graph.edges)
    if (!edges.has(edge.id)) edges.set(edge.id, edge);
  return (original, attempt, failure) => {
    if (
      ![
        "labelOutside",
        "labelBoundary",
        "labelContainsBoundary",
        "intersectionOrUncertain",
        "selfIntersectionOrUncertain",
      ].includes(failure.reason)
    )
      return null;
    if (attempt !== 1 && attempt !== 2) return null;
    const edge = edges.get(original.id);
    if (!edge) return null;
    return (
      fitCandidates(
        { ...graph, edges: [edge] },
        {
          ...options,
          toleranceMm: tolerance * (attempt === 1 ? 2 / 3 : 1 / 3),
        },
      )[0] || null
    );
  };
}
module.exports = {
  adapt,
  fitCandidates,
  facePath,
  retryFactory,
  brushCoreFields,
};
