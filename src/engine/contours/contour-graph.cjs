const DEFAULT_FLAT_MM = 0.002;
// Conservative graph guard, coordinates in millimetres.
// Collision certificates use Bezier control hulls, not sampled intersections.
const F = require("./adaptive-contour.cjs");
const spatial = require("./contour-spatial-index.cjs");
const transactionIndex = require("./contour-transaction-index.cjs");
const ringIndex = require("./contour-ring-index.cjs");
const EPS = 1e-9;
// Only approximated curves need a flattening-error buffer. Linear production
// snapshots are exact; an invented flatMm error would reject valid margins.
const ringError = new WeakMap();
const ringSegmentErrors = new WeakMap();
const ringRefinements = new WeakMap();
const ringBounds = new WeakMap();
// Only rings built here are indexed; their points stay private and immutable.
const ringQueries = new WeakMap();
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const norm = (a) => Math.hypot(...a);
const midpoint = (a, b) => a.map((v, k) => (v + b[k]) / 2);
function split(s) {
  const p = s.points;
  if (s.type === "L") {
    const m = midpoint(...p);
    return [
      { type: "L", points: [p[0], m] },
      { type: "L", points: [m, p[1]] },
    ];
  }
  const a = midpoint(p[0], p[1]),
    b = midpoint(p[1], p[2]),
    c = midpoint(p[2], p[3]);
  const d = midpoint(a, b),
    e = midpoint(b, c),
    m = midpoint(d, e);
  return [
    { type: "C", points: [p[0], a, d, m] },
    { type: "C", points: [m, e, c, p[3]] },
  ];
}
function hullAxes(s, cache) {
  let axes = cache?.get(s);
  if (axes) return axes;
  axes = [];
  const ps = s.points;
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++) {
      const v = sub(ps[j], ps[i]),
        n = norm(v);
      if (n > EPS) axes.push([-v[1] / n, v[0] / n]);
    }
  cache?.set(s, axes);
  return axes;
}
function separated(a, b, allowed, cache = null) {
  // Every pair of control points supplies an axis; includes every hull edge.
  const axes = [
    [1, 0],
    [0, 1],
  ];
  if (allowed) {
    const rays = (s) =>
      s.points
        .map((p) => sub(p, allowed))
        .filter((v) => norm(v) > EPS)
        .map((v) => v.map((x) => x / norm(v)));
    for (const u of rays(a))
      for (const v of rays(b)) {
        const axis = sub(u, v),
          n = norm(axis);
        if (n > EPS) axes.push(axis.map((x) => x / n));
      }
  }
  axes.push(...hullAxes(a, cache), ...hullAxes(b, cache));
  for (const axis of axes) {
    const aa = a.points.map((p) => dot(p, axis)),
      bb = b.points.map((p) => dot(p, axis));
    const loA = Math.min(...aa),
      hiA = Math.max(...aa),
      loB = Math.min(...bb),
      hiB = Math.max(...bb);
    if (hiA < loB - EPS || hiB < loA - EPS) return true;
    if (!allowed) continue;
    const v = dot(allowed, axis);
    if (!(
      (hiA <= v + EPS && loB >= v - EPS) ||
      (hiB <= v + EPS && loA >= v - EPS)
    ))
      continue;
    // A shared endpoint is the only permitted contact. Both support faces
    // must collapse to that endpoint, never an overlapping segment.
    if (
      [a.points, b.points].every((ps) =>
        ps
          .filter((p) => Math.abs(dot(p, axis) - v) <= EPS)
          .every((p) => same(p, allowed)),
      )
    )
      return true;
  }
  return false;
}
// Identical strict X/Y separating axes as separated(), before allocating the
// other axes. Control hull containment makes this exact for lines and cubics.
function strictBoxApart(a, b) {
  for (let k = 0; k < 2; k++) {
    let loA = Infinity,
      hiA = -Infinity,
      loB = Infinity,
      hiB = -Infinity;
    for (const p of a.points) {
      loA = Math.min(loA, p[k]);
      hiA = Math.max(hiA, p[k]);
    }
    for (const p of b.points) {
      loB = Math.min(loB, p[k]);
      hiB = Math.max(hiB, p[k]);
    }
    if (hiA < loB - EPS || hiB < loA - EPS) return true;
  }
  return false;
}
function disjoint(
  a,
  b,
  allowed = null,
  depth = 0,
  collisionBounds = true,
  cache = null,
) {
  if (collisionBounds && strictBoxApart(a, b)) return true;
  if (separated(a, b, allowed, cache)) return true;
  if (depth >= 16) return false; // uncertain => reject, never claim safe
  const extent = (s) =>
    s.points.slice(1).reduce((n, p, i) => n + norm(sub(p, s.points[i])), 0);
  if (extent(a) >= extent(b))
    return split(a).every((s) =>
      disjoint(s, b, allowed, depth + 1, collisionBounds, cache),
    );
  return split(b).every((s) =>
    disjoint(a, s, allowed, depth + 1, collisionBounds, cache),
  );
}
function simple(s, depth = 0, collisionBounds = true, cache = null) {
  if (same(s.points[0], s.points.at(-1))) return false;
  if (s.type === "L") return true;
  if (
    [0, 1].some((k) => {
      const sign = Math.sign(s.points.at(-1)[k] - s.points[0][k]);
      return (
        sign &&
        s.points.every((p, i) => !i || sign * (p[k] - s.points[i - 1][k]) >= 0)
      );
    })
  )
    return true;
  if (depth >= 12) return false;
  const [a, b] = split(s);
  return (
    simple(a, depth + 1, collisionBounds, cache) &&
    simple(b, depth + 1, collisionBounds, cache) &&
    disjoint(a, b, a.points.at(-1), 0, collisionBounds, cache)
  );
}
function inside(p, ring, ids = null) {
  let yes = false;
  for (let k = 0; k < (ids ? ids.length : ring.length); k++) {
    const i = ids ? ids[k] : k;
    const a = ring[i],
      b = ring[i ? i - 1 : ring.length - 1];
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      yes = !yes;
  }
  return yes;
}
function stableInside(
  p,
  ring,
  epsilon,
  distanceSearch,
  stats,
  segmentUncertainty = true,
) {
  const errors = segmentUncertainty ? ringSegmentErrors.get(ring) : null;
  const limit = epsilon + EPS;
  const box = ringBounds.get(ring);
  if (
    distanceSearch !== "linear" &&
    box &&
    (p[0] < box.lo[0] - limit ||
      p[0] > box.hi[0] + limit ||
      p[1] < box.lo[1] - limit ||
      p[1] > box.hi[1] + limit)
  )
    return false;
  let ids = null;
  if (distanceSearch === "indexed" && ring.length >= 64) {
    let query = ringQueries.get(ring);
    if (!query) {
      query = ringIndex.create(ring);
      ringQueries.set(ring, query);
      stats.ringIndexBuilds = (stats.ringIndexBuilds || 0) + 1;
    }
    ids = query(p[1], limit);
    stats.ringIndexQueries = (stats.ringIndexQueries || 0) + 1;
  }
  stats.ringSegmentsVisited =
    (stats.ringSegmentsVisited || 0) + (ids ? ids.length : ring.length - 1);
  for (let k = 0; k < (ids ? ids.length : ring.length - 1); k++) {
    const i = ids ? ids[k] : k + 1;
    const a = ring[i - 1],
      b = ring[i];
    // A segment cannot be within limit of p outside its expanded coordinate
    // box. Keep the original distance calculation for every possible contact,
    // including equality at the box boundary; this is only a broad phase.
    if (
      distanceSearch !== "linear" &&
      (p[0] < Math.min(a[0], b[0]) - limit ||
        p[0] > Math.max(a[0], b[0]) + limit ||
        p[1] < Math.min(a[1], b[1]) - limit ||
        p[1] > Math.max(a[1], b[1]) + limit)
    )
      continue;
    const v = sub(b, a),
      d = dot(v, v);
    const t = Math.max(0, Math.min(1, dot(sub(p, a), v) / (d || 1)));
    if (
      norm(
        sub(
          p,
          a.map((x, k) => x + t * v[k]),
        ),
      ) <=
      (errors ? errors[i - 1] : epsilon) + EPS
    )
      return null;
  }
  return inside(p, ring, ids);
}
function exactArea(graph, refs, lookup = null) {
  let sum = 0;
  for (const ref of refs)
    for (const s of (lookup
      ? lookup.get(ref.id)
      : graph.edges.find((e) => e.id === ref.id)
    ).segments) {
      const coefficients = [0, 1].map((k) => {
        const p = s.points.map((p) => p[k]);
        return s.type === "L"
          ? [p[0], p[1] - p[0]]
          : [
              p[0],
              3 * (p[1] - p[0]),
              3 * (p[2] - 2 * p[1] + p[0]),
              p[3] - 3 * p[2] + 3 * p[1] - p[0],
            ];
      });
      const [x, y] = coefficients;
      for (let i = 0; i < x.length; i++)
        for (let j = 1; j < x.length; j++)
          sum +=
            ((ref.reverse ? -1 : 1) * j * (x[i] * y[j] - y[i] * x[j])) /
            (i + j) /
            2;
    }
  return sum;
}
function rings(graph, face, flatMm, lookup = null) {
  return buildRings(graph, face, flatMm, lookup, null);
}
// Only synchronous read-only QA and owned apply transactions can share this
// cache. Public rings/validate never accept a caller-provided cache. Precision
// is part of the key; finer membership certificates remain fully evaluated.
function buildRings(graph, face, flatMm, lookup, cache) {
  return face.rings.map((refs) => {
    const points = [],
      errors = [],
      sources = [];
    let curved = false;
    for (const ref of refs) {
      const edge = lookup
        ? lookup.get(ref.id)
        : graph.edges.find((e) => e.id === ref.id);
      if (!edge) throw Error("Unknown face edge");
      sources.push(edge);
      curved ||= edge.segments.some((s) => s.type === "C");
      let ps = [],
        localErrors = [];
      for (const segment of edge.segments) {
        let byPrecision = cache?.get(segment),
          flat = byPrecision?.get(flatMm);
        if (!flat) {
          flat = F.flatten(segment, flatMm);
          if (cache) {
            if (!byPrecision) {
              byPrecision = new Map();
              cache.set(segment, byPrecision);
            }
            byPrecision.set(flatMm, flat);
          }
        }
        for (let i = ps.length ? 1 : 0; i < flat.length; i++) ps.push(flat[i]);
        for (let i = 1; i < flat.length; i++)
          localErrors.push(segment.type === "C" ? flatMm : 0);
      }
      if (ref.reverse) {
        ps = ps.reverse();
        localErrors.reverse();
      }
      errors.push(...localErrors);
      if (points.length && !same(points.at(-1), ps[0]))
        throw Error("Open face ring");
      for (let i = points.length ? 1 : 0; i < ps.length; i++)
        points.push(ps[i]);
    }
    if (!points.length || !same(points[0], points.at(-1)))
      throw Error("Open face ring");
    ringError.set(points, curved ? flatMm : 0);
    ringSegmentErrors.set(points, errors);
    if (curved)
      ringRefinements.set(points, {
        graph: { edges: sources },
        refs,
        flatMm,
        finer: [],
      });
    const box = { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] };
    for (const p of points)
      for (let k = 0; k < 2; k++) {
        box.lo[k] = Math.min(box.lo[k], p[k]);
        box.hi[k] = Math.max(box.hi[k], p[k]);
      }
    ringBounds.set(points, box);
    return points;
  });
}
// Owned by one applyCandidates call AFTER full baseline validation. Every
// trial replaces one edge and optionally its start node; no other owned object
// is exposed or mutated. Commit these lookup maps only after ALL QA passes.
function firstById(items) {
  const result = new Map();
  for (const item of items) if (!result.has(item.id)) result.set(item.id, item);
  return result; // Same first-match semantics as Array.find for public baselines.
}
function createStructure(graph, stats = {}) {
  const edges = new Map(graph.edges.map((e) => [e.id, e])),
    nodes = new Map(graph.nodes.map((n) => [n.id, n.point])),
    incidence = new Map();
  for (const edge of graph.edges)
    for (const id of new Set([edge.from, edge.to])) {
      if (!incidence.has(id)) incidence.set(id, []);
      incidence.get(id).push(edge);
    }
  const movable = new Set(
    [...incidence]
      .filter(
        ([, es]) =>
          es.length === 1 &&
          es[0].from === es[0].to &&
          es[0].seamMovable &&
          !es[0].manual,
      )
      .map(([id]) => id),
  );
  stats.structureBuilds = (stats.structureBuilds || 0) + 1;
  return {
    edges,
    nodes,
    originalEdges: new Map(edges),
    originalNodes: new Map(nodes),
    originalFaces: firstById(graph.faces),
    movable,
  };
}
function validateInternal(
  graph,
  baseline = graph,
  {
    flatMm = DEFAULT_FLAT_MM,
    pairSearch = "indexed",
    focusPairs = true,
    distanceSearch = "indexed",
    stats = {},
    diagnostics,
    localStructure = true,
    geometryLookup = true,
    baselineGeometry = true,
    collisionBounds = true,
    nodeBounds = true,
    segmentUncertainty = true,
    refineMembership = true,
    collisionAxes = true,
    segmentFlattenCache = true,
  } = {},
  changed = null,
) {
  if (!["indexed", "all"].includes(pairSearch))
    throw Error("Invalid pair search");
  if (!["indexed", "boxed", "linear"].includes(distanceSearch))
    throw Error("Invalid distance search");
  if (!(Number.isFinite(flatMm) && flatMm > 0))
    throw Error("Invalid flatten tolerance");
  let context = { stage: "graph" };
  // Session-owned segments are read-only; replacements have new identity.
  // Public validation starts a fresh cache so edits cannot reuse old axes.
  const axesCache = collisionAxes ? changed?.axesCache || new WeakMap() : null;
  const flattenCache = segmentFlattenCache
    ? changed?.flattenCache || new WeakMap()
    : null;
  const fail = (reason, detail = {}) => {
    // Diagnostic coordinates may come from flattened cubic endpoints. Never
    // expose an owned curve/node reference to a caller or retry callback.
    if (diagnostics)
      Object.assign(
        diagnostics,
        structuredClone({ ...context, ...detail, reason }),
      );
    return { ok: false, reason };
  };
  const stable = (p, ring) => {
    const evaluate = (r) =>
      stableInside(
        p,
        r,
        ringError.get(r) ?? flatMm,
        distanceSearch,
        stats,
        segmentUncertainty,
      );
    let result = evaluate(ring);
    const source =
      refineMembership && result === null ? ringRefinements.get(ring) : null;
    // Resolve uncertainty by a tighter certified curve flattening, never by
    // relaxing EPS/margin or treating an unknown membership as safe.
    if (source)
      for (let level = 0; level < 3; level++) {
        if (!source.finer[level]) {
          source.finer[level] = buildRings(
            source.graph,
            { rings: [source.refs] },
            source.flatMm / 4 ** (level + 1),
            null,
            flattenCache,
          )[0];
          stats.membershipRefinements = (stats.membershipRefinements || 0) + 1;
        }
        result = evaluate(source.finer[level]);
        if (result !== null) break;
      }
    return result;
  };
  const member = (p, rs) => {
    const values = rs.map((r) => stable(p, r));
    return values.includes(null)
      ? null
      : values[0] && !values.slice(1).some(Boolean);
  };
  // Reference modes may be selected between retry attempts. They need a full
  // piece array; the trusted structure shortcut is valid only for focused QA.
  const structure =
    pairSearch === "indexed" && focusPairs && localStructure
      ? changed?.structure
      : null;
  if (!structure)
    for (const collection of [graph.nodes, graph.edges, graph.faces])
      if (new Set(collection.map((x) => x.id)).size !== collection.length)
        return fail("duplicateId");
  const changedEdge =
    structure && graph.edges.find((e) => e.id === changed.edge);
  const nodes = structure
    ? {
        has: (id) => structure.nodes.has(id),
        get: (id) =>
          changed.movedNodes.find((n) => n.id === id)?.point ||
          structure.nodes.get(id),
      }
    : new Map(graph.nodes.map((n) => [n.id, n.point]));
  const baselineNodes =
    structure?.originalNodes ||
    new Map(baseline.nodes.map((n) => [n.id, n.point]));
  const edgesById = structure
    ? {
        get: (id) =>
          id === changed.edge ? changedEdge : structure.edges.get(id),
      }
    : new Map(graph.edges.map((e) => [e.id, e]));
  const currentLookup = geometryLookup ? edgesById : null;
  const originalLookup = geometryLookup
    ? structure?.originalEdges || firstById(baseline.edges)
    : null;
  const originalFaces = geometryLookup
    ? structure?.originalFaces || firstById(baseline.faces)
    : null;
  const originalFace = (id) =>
    originalFaces
      ? originalFaces.get(id)
      : baseline.faces.find((f) => f.id === id);
  // This cache belongs to a private apply session after full baseline QA.
  // Public validation and the mandatory full final never receive it.
  const originalGeometry = (face) => {
    const cache = baselineGeometry ? changed?.baselineGeometryCache : null;
    let value = cache?.get(face.id);
    if (value?.flatMm === flatMm) {
      stats.baselineGeometryHits = (stats.baselineGeometryHits || 0) + 1;
      return value;
    }
    value = {
      flatMm,
      rings: buildRings(baseline, face, flatMm, originalLookup, flattenCache),
      areas: cache
        ? face.rings.map((refs) => exactArea(baseline, refs, originalLookup))
        : null,
    };
    cache?.set(face.id, value);
    stats.baselineGeometryBuilds = (stats.baselineGeometryBuilds || 0) + 1;
    return value;
  };
  const ringNodes = (refs) =>
    new Set(
      refs.flatMap((ref) => {
        const edge = edgesById.get(ref.id);
        return edge ? [edge.from, edge.to] : [];
      }),
    );
  const ringRelation = (a, b, aRefs, bRefs) => {
    const aa = ringNodes(aRefs),
      bb = ringNodes(bRefs);
    const contacts = [...aa]
      .filter((id) => bb.has(id))
      .map((id) => nodes.get(id));
    if (!contacts.length) return stable(a[0], b);
    // Curve collision checks already certify that rings can meet only at
    // their shared graph junctions. Such a contact is not a containment
    // witness. Require every other sampled vertex to agree, so arcs passing
    // through several shared junctions cannot switch from inside to outside.
    let relation = null;
    for (const p of a.slice(0, -1)) {
      const value = stable(p, b);
      if (value === null && contacts.some((q) => q && same(p, q))) continue;
      if (value === null || (relation !== null && value !== relation))
        return null;
      relation = value;
    }
    return relation; // all-contact / unresolved => reject
  };
  const movableSeam = (id) => {
    if (structure) return structure.movable.has(id);
    const incident = baseline.edges.filter((e) => e.from === id || e.to === id);
    return (
      incident.length === 1 &&
      incident[0].from === incident[0].to &&
      incident[0].seamMovable &&
      !incident[0].manual
    );
  };
  const pieces = [];
  if (structure) stats.structureTrials = (stats.structureTrials || 0) + 1;
  for (const edge of structure ? [changedEdge] : graph.edges) {
    if (diagnostics) context = { stage: "edge", edge: edge.id };
    stats.structuralEdgesChecked = (stats.structuralEdgesChecked || 0) + 1;
    const old = structure
      ? structure.originalEdges.get(edge.id)
      : baseline.edges.find((e) => e.id === edge.id);
    if (!old || edge.from !== old.from || edge.to !== old.to)
      return fail("incidence");
    if (
      old.manual &&
      JSON.stringify(edge.segments) !== JSON.stringify(old.segments)
    )
      return fail("manual");
    if (!edge.segments.length) return fail("empty");
    for (let i = 0; i < edge.segments.length; i++) {
      stats.structuralSegmentsChecked =
        (stats.structuralSegmentsChecked || 0) + 1;
      const s = edge.segments[i];
      if (
        !["L", "C"].includes(s.type) ||
        s.points.length !== (s.type === "L" ? 2 : 4) ||
        s.points.some(
          (p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)),
        )
      )
        return fail("invalidSegment");
      if (
        (!changed || changed.edge === edge.id) &&
        !simple(s, 0, collisionBounds, axesCache)
      )
        return fail("selfIntersectionOrUncertain");
      if (i && !same(edge.segments[i - 1].points.at(-1), s.points[0]))
        return fail("openChain");
      if (!structure) pieces.push({ s, edge, index: i });
    }
    if (
      !nodes.has(edge.from) ||
      !nodes.has(edge.to) ||
      !same(edge.segments[0].points[0], nodes.get(edge.from)) ||
      !same(edge.segments.at(-1).points.at(-1), nodes.get(edge.to))
    )
      return fail("junction");
  }
  if (
    graph.edges.length !== baseline.edges.length ||
    graph.nodes.length !== baseline.nodes.length ||
    (structure ? changed.movedNodes : graph.nodes).some((n) => {
      stats.structuralNodesChecked = (stats.structuralNodesChecked || 0) + 1;
      if (structure)
        return (
          !baselineNodes.has(n.id) ||
          (!same(baselineNodes.get(n.id), n.point) && !movableSeam(n.id))
        );
      return !baseline.nodes.some(
        (b) => b.id === n.id && (same(b.point, n.point) || movableSeam(n.id)),
      );
    })
  )
    return fail("graphChanged");
  function* allPairs() {
    for (let i = 0; i < pieces.length; i++)
      for (let j = i + 1; j < pieces.length; j++) yield [i, j];
  }
  // The private session index is only available after full baseline QA and
  // one-edge transactional validation. Public/full validation remains fresh.
  if (changed?.index)
    changed.indexTrial = changed.index.trial(
      edgesById.get(changed.edge),
      stats,
    );
  const pieceCount = structure ? changed.indexTrial.length : pieces.length;
  stats.possiblePairs =
    (stats.possiblePairs || 0) + (pieceCount * (pieceCount - 1)) / 2;
  const piece = (i) => (structure ? changed.indexTrial.piece(i) : pieces[i]);
  for (const [i, j] of pairSearch === "all"
    ? allPairs()
    : changed?.indexTrial && focusPairs
      ? changed.indexTrial.pairs(stats)
      : spatial.pairs(
          pieces,
          stats,
          changed && focusPairs
            ? new Set(
                pieces.flatMap((p, i) =>
                  p.edge.id === changed.edge ? [i] : [],
                ),
              )
            : null,
        )) {
    const a = piece(i),
      b = piece(j);
    if (changed && a.edge.id !== changed.edge && b.edge.id !== changed.edge)
      continue;
    stats.exactPairChecks = (stats.exactPairChecks || 0) + 1;
    if (diagnostics)
      context = {
        stage: "collision",
        edges: [a.edge.id, b.edge.id],
        segments: [a.index, b.index],
      };
    let allowed = null;
    if (a.edge.id === b.edge.id && b.index === a.index + 1)
      allowed = a.s.points.at(-1);
    else {
      const ends = (p) => [
        ...(p.index === 0 ? [[p.edge.from, p.s.points[0]]] : []),
        ...(p.index === p.edge.segments.length - 1
          ? [[p.edge.to, p.s.points.at(-1)]]
          : []),
      ];
      for (const [id, p] of ends(a))
        if (ends(b).some(([bid, q]) => id === bid && same(p, q))) allowed = p;
    }
    if (!disjoint(a.s, b.s, allowed, 0, collisionBounds, axesCache))
      return fail("intersectionOrUncertain");
  }
  for (const face of graph.faces) {
    const incident =
      changed &&
      face.rings.some((refs) => refs.some((ref) => ref.id === changed.edge));
    if (changed && !incident) {
      if (!changed.movedNode) continue;
      if (changed.seamCache) {
        // Only applyCandidates can supply this private cache: the previous
        // graph passed validation and this transaction changes one edge/seam.
        // An unrelated face retains its curves, holes, area and labels. Only
        // membership of the newly moved node can change. Previously accepted
        // seam positions remain valid; compare this one to ORIGINAL baseline.
        stats.seamFaceChecks = (stats.seamFaceChecks || 0) + 1;
        if (diagnostics) context = { stage: "face", face: face.id };
        const edges = face.rings.flatMap((refs) =>
          refs.map((ref) => edgesById.get(ref.id)),
        );
        let cached = changed.seamCache.get(face.id);
        if (
          !cached ||
          cached.flatMm !== flatMm ||
          edges.some((edge, i) => edge !== cached.edges[i])
        ) {
          // Edge identity changes even for an accepted line-only deformation.
          // Rejected trial geometry is never cached for its incident faces.
          const before = originalFace(face.id);
          try {
            cached = {
              flatMm,
              edges,
              current: buildRings(
                graph,
                face,
                flatMm,
                currentLookup,
                flattenCache,
              ),
              original: originalGeometry(before).rings,
              boundaryNodes: new Set(edges.flatMap((e) => [e.from, e.to])),
            };
          } catch {
            return fail("openFace");
          }
          changed.seamCache.set(face.id, cached);
          stats.seamGeometryBuilds = (stats.seamGeometryBuilds || 0) + 1;
        } else stats.seamGeometryHits = (stats.seamGeometryHits || 0) + 1;
        for (const node of changed.movedNodes)
          if (!cached.boundaryNodes.has(node.id)) {
            stats.seamNodeChecks = (stats.seamNodeChecks || 0) + 1;
            const a = member(node.point, cached.current),
              b = member(baselineNodes.get(node.id), cached.original);
            if (a === null || b === null || a !== b)
              return fail("nodeEmbedding", { node: node.id });
          }
        continue;
      }
      // Reference path deliberately repeats ALL checks when a seam moves.
    }
    stats.faceChecks = (stats.faceChecks || 0) + 1;
    if (diagnostics) context = { stage: "face", face: face.id };
    const before = originalFace(face.id);
    if (!before || JSON.stringify(face.rings) !== JSON.stringify(before.rings))
      return fail("faceChanged");
    let rr, old, original;
    try {
      rr = buildRings(graph, face, flatMm, currentLookup, flattenCache);
      original = originalGeometry(before);
      old = original.rings;
    } catch {
      return fail("openFace");
    }
    if (
      face.rings.some(
        (refs, i) =>
          exactArea(graph, refs, currentLookup) *
            (original.areas
              ? original.areas[i]
              : exactArea(baseline, refs, originalLookup)) <=
          EPS,
      )
    )
      return fail("orientation");
    const badHole = rr
      .slice(1)
      .findIndex(
        (h, i) =>
          ringRelation(h, rr[0], face.rings[i + 1], face.rings[0]) !== true,
      );
    if (badHole >= 0)
      return fail("holeOutside", {
        hole: badHole + 1,
        point: rr[badHole + 1][0],
      });
    const boundaryNodes = new Set(
      face.rings.flatMap((refs) =>
        refs.flatMap((ref) => {
          const edge = currentLookup
            ? currentLookup.get(ref.id)
            : graph.edges.find((e) => e.id === ref.id);
          return [edge.from, edge.to];
        }),
      ),
    );
    // A point outside EVERY expanded current/original ring box is certainly
    // outside both faces, including the uncertainty buffer and holes. Test
    // both node positions: isolated seams accepted earlier may have moved.
    const embeddingBox = nodeBounds
      ? { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] }
      : null;
    if (embeddingBox)
      for (const ring of [...rr, ...old]) {
        const box = ringBounds.get(ring),
          margin = (ringError.get(ring) ?? flatMm) + EPS;
        for (let k = 0; k < 2; k++) {
          embeddingBox.lo[k] = Math.min(embeddingBox.lo[k], box.lo[k] - margin);
          embeddingBox.hi[k] = Math.max(embeddingBox.hi[k], box.hi[k] + margin);
        }
      }
    const outsideBox = (p) =>
      p[0] < embeddingBox.lo[0] ||
      p[0] > embeddingBox.hi[0] ||
      p[1] < embeddingBox.lo[1] ||
      p[1] > embeddingBox.hi[1];
    for (const node of graph.nodes)
      if (!boundaryNodes.has(node.id)) {
        if (
          embeddingBox &&
          outsideBox(node.point) &&
          outsideBox(baselineNodes.get(node.id))
        ) {
          stats.embeddingNodesSkipped = (stats.embeddingNodesSkipped || 0) + 1;
          continue;
        }
        const a = member(node.point, rr),
          b = member(baselineNodes.get(node.id), old);
        if (a === null || b === null || a !== b)
          return fail("nodeEmbedding", { node: node.id });
      }
    for (let i = 1; i < rr.length; i++)
      for (let j = i + 1; j < rr.length; j++)
        if (
          ringRelation(rr[i], rr[j], face.rings[i], face.rings[j]) !== false ||
          ringRelation(rr[j], rr[i], face.rings[j], face.rings[i]) !== false
        )
          return fail("nestedHoles");
    // Frozen conservative glyph envelopes supplied by caller, already including
    // font margin. This module does not invent font metrics or place numbers.
    for (const label of before.labels || []) {
      const p = label.polygon;
      if (
        p.length < 3 ||
        p.some(
          (v) =>
            stable(v, rr[0]) !== true ||
            rr.slice(1).some((h) => stable(v, h) !== false),
        )
      )
        return fail("labelOutside");
      for (const refs of face.rings)
        for (const ref of refs) {
          const e = currentLookup
            ? currentLookup.get(ref.id)
            : graph.edges.find((e) => e.id === ref.id);
          for (const s of e.segments) {
            if (inside(s.points[0], p)) return fail("labelContainsBoundary");
            for (let k = 0; k < p.length; k++)
              if (
                !disjoint(
                  s,
                  {
                    type: "L",
                    points: [p[k], p[(k + 1) % p.length]],
                  },
                  null,
                  0,
                  collisionBounds,
                  axesCache,
                )
              )
                return fail("labelBoundary");
          }
        }
    }
  }
  if (graph.faces.length !== baseline.faces.length) return fail("faceChanged");
  return { ok: true };
}
function validate(graph, baseline = graph, options) {
  return validateInternal(graph, baseline, options);
}
function applyCandidates(baseline, candidates, options = {}) {
  const candidateCopy = options.candidateCopy || "local";
  if (!["local", "full"].includes(candidateCopy))
    throw Error("Invalid candidate copy mode");
  const timed = (key, run) => {
    if (!options.timings) return run();
    const start = performance.now();
    try {
      return run();
    } finally {
      options.timings[key] =
        (options.timings[key] || 0) + performance.now() - start;
    }
  };
  // Detach every input object once. Following trials share only this privately
  // owned snapshot: validation is read-only and no intermediate graph escapes.
  let graph = timed("initialCopyMs", () => structuredClone(baseline));
  // Keep the original reference owned too: retry callbacks must not be able
  // to alter manual snapshots/labels by mutating the caller's baseline.
  baseline = graph;
  const initial = timed("baselineMs", () =>
    validate(baseline, baseline, options),
  );
  if (!initial.ok) throw Error("Invalid baseline: " + initial.reason);
  // Scoped to one application, never exposed to public validate() or callers.
  // localSeams:false retains the pre-optimization executable reference.
  const seamCache = options.localSeams === false ? null : new Map();
  const baselineGeometryCache = new Map();
  const axesCache = new WeakMap();
  const flattenCache = new WeakMap();
  const index =
    options.transactionIndex !== false &&
    options.pairSearch !== "all" &&
    options.focusPairs !== false &&
    options.incremental !== false &&
    graph.edges.length
      ? timed("initialIndexMs", () =>
          transactionIndex.create(graph.edges, options.stats),
        )
      : null;
  const structure =
    index && candidateCopy === "local" && options.localStructure !== false
      ? timed("initialStructureMs", () => createStructure(graph, options.stats))
      : null;
  const decisions = [];
  for (const original of candidates) {
    let candidate = original;
    const attempts = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const { next, edge } = timed("candidateCopyMs", () => {
        // Full copies remain as an executable reference. The local transaction
        // replaces exactly one edge, and optionally its seam node; rejecting a
        // trial therefore cannot mutate any earlier accepted graph.
        const next =
          candidateCopy === "full"
            ? structuredClone(graph)
            : { ...graph, edges: graph.edges.slice() };
        const index = next.edges.findIndex((e) => e.id === candidate.id);
        if (index < 0) throw Error("Unknown candidate edge");
        const edge =
          candidateCopy === "full"
            ? next.edges[index]
            : { ...next.edges[index] };
        edge.segments = structuredClone(candidate.segments);
        next.edges[index] = edge;
        if (candidate.seamPoint) {
          const index = next.nodes.findIndex((n) => n.id === edge.from);
          if (index >= 0) {
            if (candidateCopy !== "full") next.nodes = graph.nodes.slice();
            if (candidateCopy !== "full")
              next.nodes[index] = { ...next.nodes[index] };
            next.nodes[index].point = [...candidate.seamPoint];
          }
        }
        return { next, edge };
      });
      const movedNodes = next.nodes.filter(
        (n, i) => !same(n.point, graph.nodes[i].point),
      );
      const movedNode = movedNodes.length > 0;
      // Only this function may use partial validation: graph was fully validated
      // initially and each candidate mutates exactly one edge (and its seam).
      const changed =
        options.incremental === false
          ? null
          : {
              edge: edge.id,
              movedNode,
              movedNodes,
              seamCache,
              baselineGeometryCache,
              axesCache,
              flattenCache,
              index,
              structure,
            };
      const result = timed("candidateValidationMs", () =>
        validateInternal(next, baseline, options, changed),
      );
      attempts.push(result);
      if (result.ok) {
        changed?.indexTrial?.commit();
        if (structure) {
          structure.edges.set(edge.id, edge);
          for (const node of movedNodes)
            structure.nodes.set(node.id, node.point);
        }
        graph = next;
      }
      if (result.ok || !options.retryCandidate || attempt === 2) break;
      candidate = options.retryCandidate(original, attempt + 1, result);
      if (!candidate) break;
      if (candidate.id !== original.id)
        throw Error("Retry must target the same edge");
    }
    const result = attempts.at(-1);
    decisions.push({
      id: original.id,
      ...result,
      ...(options.retryCandidate
        ? { attempts, acceptedAttempt: result.ok ? attempts.length - 1 : null }
        : {}),
    });
    if (
      options.onProgress &&
      (decisions.length % 100 === 0 || decisions.length === candidates.length)
    )
      options.onProgress(decisions.length, candidates.length ?? null);
  }
  options.onPhase?.("final");
  const final = timed("finalMs", () => validate(graph, baseline, options));
  if (!final.ok) throw Error("Final graph validation failed: " + final.reason);
  return { graph, decisions };
}
module.exports = {
  boundsApart: strictBoxApart,
  validate,
  applyCandidates,
  rings,
  disjoint,
  DEFAULT_FLAT_MM,
};
