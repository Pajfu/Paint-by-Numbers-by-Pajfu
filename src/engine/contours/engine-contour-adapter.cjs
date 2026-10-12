// Adapter for an actual geometry/label snapshot from rf().
const F = require("./adaptive-contour.cjs");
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
function fitCandidates(graph, options = {}) {
  return graph.edges
    .filter((e) => !e.manual && !e.outer && (e.from !== e.to || e.seamMovable))
    .flatMap((e) => {
      const fit =
        e.from === e.to
          ? fitClosed(e.raw, options)
          : F.fitSharedChain(e.raw, options);
      // Keep the accepted engine snapshot, not raw stairs, on a closed fallback.
      if (
        e.from === e.to &&
        !["periodicCandidateOnly", "cornerSpansCandidateOnly"].includes(
          fit.reason,
        )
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
function facePath(graph, face) {
  return face.rings
    .map((refs) => {
      let d = "";
      for (const ref of refs) {
        let e = {
          ...graph.edges.find((e) => e.id === ref.id),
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
  const tolerance = options.toleranceMm ?? 0.4;
  return (original, attempt, failure) => {
    if (
      !["labelOutside", "labelBoundary", "labelContainsBoundary"].includes(
        failure.reason,
      )
    )
      return null;
    if (attempt !== 1 && attempt !== 2) return null;
    const edge = graph.edges.find((e) => e.id === original.id);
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
