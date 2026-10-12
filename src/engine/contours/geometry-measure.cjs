// Physical polyline measurement bounds; graph QA is a separate responsibility.
const length = (ps) =>
  ps
    .slice(1)
    .reduce((s, p, i) => s + Math.hypot(p[0] - ps[i][0], p[1] - ps[i][1]), 0);
function distance(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function linearDistance(p, line) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++)
    d = Math.min(d, distance(p, line[i - 1], line[i]));
  return d;
}
// A fresh, owned segment tree per measurement; no cache of caller-owned arrays.
// Boxes only reject impossible nearest segments. Leaves use the original
// projection/hypot arithmetic, so sampling and the certified bound are unchanged.
function nearest(line, spatial = true) {
  if (!spatial || line.length < 49) return (p) => linearDistance(p, line);
  let magnitude = 1;
  for (const p of line) {
    if (p.length !== 2 || p.some((v) => !Number.isFinite(v)))
      return (p) => linearDistance(p, line);
    magnitude = Math.max(magnitude, Math.abs(p[0]), Math.abs(p[1]));
  }
  // Outside the physical-coordinate fast domain keep the executable reference,
  // including its overflow/NaN behaviour. This is not a contour tolerance.
  if (magnitude > 1e6) return (p) => linearDistance(p, line);
  const segments = line.slice(1).map((b, i) => {
    const a = line[i];
    return {
      i,
      x0: Math.min(a[0], b[0]),
      x1: Math.max(a[0], b[0]),
      y0: Math.min(a[1], b[1]),
      y1: Math.max(a[1], b[1]),
    };
  });
  function build(items) {
    const node = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const s of items) {
      node.x0 = Math.min(node.x0, s.x0);
      node.x1 = Math.max(node.x1, s.x1);
      node.y0 = Math.min(node.y0, s.y0);
      node.y1 = Math.max(node.y1, s.y1);
    }
    if (items.length <= 8) node.items = items;
    else {
      const axis = node.x1 - node.x0 >= node.y1 - node.y0 ? "x" : "y";
      items.sort(
        (a, b) =>
          a[axis + "0"] + a[axis + "1"] - (b[axis + "0"] + b[axis + "1"]) ||
          a.i - b.i,
      );
      const mid = Math.floor(items.length / 2);
      node.left = build(items.slice(0, mid));
      node.right = build(items.slice(mid));
    }
    return node;
  }
  const root = build(segments);
  let hint = 0;
  const apart = (p, box) =>
    Math.max(0, box.x0 - p[0], p[0] - box.x1, box.y0 - p[1], p[1] - box.y1);
  return (p) => {
    if (
      !p.every(Number.isFinite) ||
      Math.max(Math.abs(p[0]), Math.abs(p[1])) > 1e6
    )
      return linearDistance(p, line);
    // t is clamped to [0,1]. A projected point is in the segment box;
    // pad covers rounding in subtraction/projection and the box lower bound.
    // The deliberately loose L-infinity bound never replaces an exact distance.
    const pad =
      64 *
      Number.EPSILON *
      Math.max(magnitude, Math.abs(p[0]), Math.abs(p[1]), 1);
    let d = distance(p, line[hint], line[hint + 1]);
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (apart(p, node) > d + pad) continue;
      if (node.items) {
        for (const s of node.items) {
          if (apart(p, s) > d + pad) continue;
          const v = distance(p, line[s.i], line[s.i + 1]);
          if (v < d) {
            d = v;
            hint = s.i;
          }
        }
      } else {
        const a = node.left,
          b = node.right;
        if (apart(p, a) <= apart(p, b)) stack.push(b, a);
        else stack.push(a, b);
      }
    }
    return d;
  };
}
function toLine(p, line, options = {}) {
  return nearest(line, options.spatial !== false)(p);
}
function validateLine(line) {
  if (
    line.length < 2 ||
    line.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v)))
  )
    throw Error("Invalid polyline");
}
function samples(line, step) {
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i];
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step),
    );
    for (let k = 1; k <= n; k++)
      out.push(a.map((v, j) => v + ((b[j] - v) * k) / n));
  }
  return out;
}
function boundaryDistance(a, b, step = 0.1, options = {}) {
  validateLine(a);
  validateLine(b);
  if (!(step > 0) || !Number.isFinite(step)) throw Error("Invalid sample step");
  let max = 0;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const query = nearest(to, options.spatial !== false);
    for (const p of samples(from, step)) max = Math.max(max, query(p));
  }
  // Distance to a closed set is 1-Lipschitz. Every point on either
  // polyline is at most step/2 from a sample along its segment.
  return {
    sampledMaxMm: max,
    upperBoundMm: max + step / 2,
    uncertaintyMm: step / 2,
  };
}
function turning(line) {
  let degrees = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const a = Math.atan2(
      line[i][1] - line[i - 1][1],
      line[i][0] - line[i - 1][0],
    );
    const b = Math.atan2(
      line[i + 1][1] - line[i][1],
      line[i + 1][0] - line[i][0],
    );
    degrees +=
      (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) * 180) / Math.PI;
  }
  return degrees;
}
module.exports = {
  length,
  turning,
  boundaryDistance,
  toLine,
  validateLine,
  nearest,
};
