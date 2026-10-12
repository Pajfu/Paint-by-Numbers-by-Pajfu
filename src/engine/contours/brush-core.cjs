// Physical disk-core certificates for ALREADY validated final contours.
// This does not measure the brush opening, tails, necks or real pointed brushes.
// In particular, absence of a disk core alone is not a production blocker.
const M = require("./geometry-measure.cjs"),
  G = require("./contour-graph.cjs"),
  Y = require("./contour-ring-index.cjs");

function measureFace(rings, options = {}) {
  const brushMm = options.brushMm ?? 1,
    error = options.flattenErrorMm ?? 0,
    precision = options.precisionMm ?? 0.01,
    maxCells = options.maxCells ?? 4096;
  if (
    !Number.isFinite(brushMm) ||
    brushMm <= 0 ||
    !Number.isFinite(error) ||
    error < 0 ||
    !Number.isFinite(precision) ||
    precision <= 0 ||
    !Number.isInteger(maxCells) ||
    maxCells < 1 ||
    !rings.length
  )
    throw Error("Invalid vector brush measurement");
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const queries = rings.map((ring) => {
    M.validateLine(ring);
    if (ring.length < 4 || ring[0].some((v, k) => v !== ring.at(-1)[k]))
      throw Error("Closed validated rings required");
    for (const p of ring) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      y0 = Math.min(y0, p[1]);
      y1 = Math.max(y1, p[1]);
    }
    return {
      ring,
      distance: M.nearest(ring, options.spatial !== false),
      crossing: options.spatial === false ? null : Y.create(ring),
    };
  });
  // Ring approximations are within error of the curve. Expand the search box
  // too, so no possible disk center is excluded just by flattening.
  x0 -= error;
  y0 -= error;
  x1 += error;
  y1 += error;
  const pad =
      128 *
      Number.EPSILON *
      Math.max(1, Math.abs(x0), Math.abs(x1), Math.abs(y0), Math.abs(y1)),
    radius = brushMm / 2,
    heap = [];
  let evaluations = 0,
    visited = 0,
    bestLower = 0,
    witness = null,
    uncertainUpper = -Infinity;
  function signed(p) {
    let inside = false,
      d = Infinity;
    for (const q of queries) {
      d = Math.min(d, q.distance(p));
      const ids = q.crossing
        ? q.crossing(p[1], 0)
        : q.ring.slice(1).map((_, i) => i + 1);
      for (const i of ids) {
        const a = q.ring[i - 1],
          b = q.ring[i];
        if (
          a[1] > p[1] !== b[1] > p[1] &&
          p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1])
        )
          inside = !inside;
      }
    }
    evaluations++;
    const value = inside ? d : -d;
    const lower = value - error - pad;
    if (lower > bestLower) bestLower = lower;
    if (lower >= radius)
      witness = { centerMm: p.slice(), clearanceLowerMm: lower };
    return value;
  }
  function push(cell) {
    heap.push(cell);
    let i = heap.length - 1;
    while (i) {
      const parent = (i - 1) >> 1;
      if (heap[parent].upper >= cell.upper) break;
      heap[i] = heap[parent];
      i = parent;
    }
    heap[i] = cell;
  }
  function pop() {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (2 * i + 1 < heap.length) {
        let next = 2 * i + 1;
        if (next + 1 < heap.length && heap[next + 1].upper > heap[next].upper)
          next++;
        if (heap[next].upper <= last.upper) break;
        heap[i] = heap[next];
        i = next;
      }
      heap[i] = last;
    }
    return top;
  }
  function cell(loX, loY, hiX, hiY) {
    const x = (loX + hiX) / 2,
      y = (loY + hiY) / 2,
      reach = Math.hypot((hiX - loX) / 2, (hiY - loY) / 2),
      upper = signed([x, y]) + error + pad + reach;
    // Signed distance is 1-Lipschitz for a validated region. Every center in
    // this cell has clearance <= upper, including near holes and concavities.
    if (upper >= radius) push({ loX, loY, hiX, hiY, reach, upper });
    else uncertainUpper = Math.max(uncertainUpper, upper);
  }
  for (const p of options.seeds || []) {
    if (p.length !== 2 || !p.every(Number.isFinite))
      throw Error("Invalid brush seed");
    signed(p);
    if (witness) break;
  }
  if (!witness) cell(x0, y0, x1, y1);
  while (!witness && heap.length && visited < maxCells) {
    const c = pop();
    visited++;
    if (c.reach <= precision) {
      uncertainUpper = Math.max(uncertainUpper, c.upper);
      continue;
    }
    if (c.hiX - c.loX >= c.hiY - c.loY) {
      const x = (c.loX + c.hiX) / 2;
      cell(c.loX, c.loY, x, c.hiY);
      if (!witness) cell(x, c.loY, c.hiX, c.hiY);
    } else {
      const y = (c.loY + c.hiY) / 2;
      cell(c.loX, c.loY, c.hiX, y);
      if (!witness) cell(c.loX, y, c.hiX, c.hiY);
    }
  }
  const upper = Math.max(
      bestLower,
      uncertainUpper,
      heap[0]?.upper ?? -Infinity,
    ),
    status = witness ? "fits" : upper < radius ? "tooNarrow" : "uncertain";
  return {
    status,
    witness,
    clearanceLowerMm: bestLower,
    // A positive witness is not a maximum-radius estimate.
    clearanceUpperMm: witness ? null : Math.max(0, upper),
    visitedCells: visited,
    distanceEvaluations: evaluations,
    stopReason: witness
      ? "diskWitness"
      : heap.length
        ? "cellBudget"
        : status === "uncertain"
          ? "measurementPrecision"
          : "exhaustiveBound",
  };
}

function graphCores(graph, options = {}) {
  if (
    !(Number.isFinite(options.brushMm ?? 1) && (options.brushMm ?? 1) > 0) ||
    !(
      Number.isFinite(options.precisionMm ?? 0.01) &&
      (options.precisionMm ?? 0.01) > 0
    ) ||
    !(
      Number.isInteger(options.maxCells ?? 4096) &&
      (options.maxCells ?? 4096) > 0
    )
  )
    throw Error("Invalid vector brush measurement");
  const edges = new Map(graph.edges.map((e) => [e.id, e])),
    flatMm = options.flattenMm ?? G.DEFAULT_FLAT_MM;
  if (!(Number.isFinite(flatMm) && flatMm > 0))
    throw Error("Invalid flattening precision");
  const fields = graph.faces.map((face) => {
    // Only after mandatory full graph/label validation may its convex label
    // box be used as a disk certificate. This avoids flattening/indexing most
    // production fields a second time. External diagnostic callers default to
    // actual boundary distance and cannot silently assert validated boxes.
    const witness = options.validatedLabelBoxes
      ? labelWitness(face.labels, options.brushMm ?? 1)
      : null;
    if (witness)
      return {
        id: face.id,
        status: "fits",
        witness,
        clearanceLowerMm: witness.clearanceLowerMm,
        clearanceUpperMm: null,
        visitedCells: 0,
        distanceEvaluations: 0,
        stopReason: "validatedLabelBox",
      };
    const curved = face.rings
      .flat()
      .some((ref) => edges.get(ref.id).segments.some((s) => s.type === "C"));
    const seeds = face.labels.map((l) =>
      [0, 1].map(
        (k) => l.polygon.reduce((sum, p) => sum + p[k], 0) / l.polygon.length,
      ),
    );
    return {
      id: face.id,
      ...measureFace(G.rings(graph, face, flatMm, edges), {
        ...options,
        seeds,
        flattenErrorMm: curved ? flatMm : 0,
      }),
    };
  });
  return {
    method: "validated vector disk-core bounds",
    brushMm: options.brushMm ?? 1,
    precisionMm: options.precisionMm ?? 0.01,
    flattenMm: flatMm,
    scope: "core only; tails, necks and brush opening not certified",
    fields,
    counts: Object.fromEntries(
      ["fits", "tooNarrow", "uncertain"].map((s) => [
        s,
        fields.filter((f) => f.status === s).length,
      ]),
    ),
    distanceEvaluations: fields.reduce((n, f) => n + f.distanceEvaluations, 0),
    labelCertificates: fields.filter(
      (f) => f.stopReason === "validatedLabelBox",
    ).length,
  };
}
function labelWitness(labels, brushMm) {
  for (const label of labels) {
    const ps = label.polygon;
    if (
      !ps ||
      ps.length !== 4 ||
      ps.some((p) => p.length !== 2 || !p.every(Number.isFinite))
    )
      continue;
    const center = [0, 1].map((k) => ps.reduce((n, p) => n + p[k], 0) / 4),
      closed = [...ps, ps[0]],
      turns = ps.map((a, i) => {
        const b = ps[(i + 1) % 4],
          c = ps[(i + 2) % 4];
        return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      });
    if (!(turns.every((v) => v > 0) || turns.every((v) => v < 0))) continue;
    const pad = 128 * Number.EPSILON * Math.max(1, ...ps.flat().map(Math.abs)),
      clearanceLowerMm = M.toLine(center, closed) - pad;
    if (clearanceLowerMm >= brushMm / 2)
      return { centerMm: center, clearanceLowerMm };
  }
  return null;
}
module.exports = { measureFace, graphCores };
