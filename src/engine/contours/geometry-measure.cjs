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
function squaredDistance(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    ),
    x = p[0] - a[0] - t * dx,
    y = p[1] - a[1] - t * dy;
  return x * x + y * y;
}
// A fresh, owned segment tree per measurement; no cache of caller-owned arrays.
// Boxes only reject impossible nearest segments. Leaves use the original
// projection/hypot arithmetic, so sampling and the certified bound are unchanged.
function nearest(
  line,
  spatial = true,
  squared = false,
  prepared = false,
  shortSpatial = true,
  preparedTraversal = true,
) {
  // Only the opt-in prepared kernel owns a point snapshot. Public nearest keeps
  // its original API; boundary measurements opt in on their private references.
  prepared =
    prepared &&
    !squared &&
    line.every(
      (p) =>
        p.length === 2 &&
        p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6),
    );
  if (prepared) line = line.map((p) => p.slice());
  const coefficients = prepared
    ? line.slice(1).map((b, i) => {
        const a = line[i],
          dx = b[0] - a[0],
          dy = b[1] - a[1];
        return { x: a[0], y: a[1], dx, dy, den: dx * dx + dy * dy || 1 };
      })
    : null;
  const exact = prepared
    ? (p, i) => {
        const s = coefficients[i],
          t = Math.max(
            0,
            Math.min(1, ((p[0] - s.x) * s.dx + (p[1] - s.y) * s.dy) / s.den),
          );
        return Math.hypot(p[0] - s.x - t * s.dx, p[1] - s.y - t * s.dy);
      }
    : (p, i) => distance(p, line[i], line[i + 1]);
  if (
    squared &&
    line.some(
      (p) =>
        p.length !== 2 ||
        p.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e6),
    )
  )
    return (p) => linearDistance(p, line);
  if (!spatial || line.length < (prepared && shortSpatial ? 17 : 49))
    return squared
      ? (p) => {
          if (
            !p.every(Number.isFinite) ||
            Math.max(Math.abs(p[0]), Math.abs(p[1])) > 1e6
          )
            return linearDistance(p, line);
          let d = Infinity;
          for (let i = 1; i < line.length; i++)
            d = Math.min(d, squaredDistance(p, line[i - 1], line[i]));
          return Math.sqrt(d);
        }
      : prepared
        ? (p) => {
            let d = Infinity;
            for (let i = 0; i < coefficients.length; i++)
              d = Math.min(d, exact(p, i));
            return d;
          }
        : (p) => linearDistance(p, line);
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
  // Brush-measurement kernel only. Fitting and graph guards keep the original
  // hypot arithmetic below. Brush bounds include a numerical allowance and
  // compare the complete diagnostics against the executable hypot reference.
  if (squared)
    return (p) => {
      if (
        !p.every(Number.isFinite) ||
        Math.max(Math.abs(p[0]), Math.abs(p[1])) > 1e6
      )
        return linearDistance(p, line);
      const pad =
        64 *
        Number.EPSILON *
        Math.max(magnitude, Math.abs(p[0]), Math.abs(p[1]), 1);
      let d = squaredDistance(p, line[hint], line[hint + 1]),
        radius = Math.sqrt(d);
      const stack = [root];
      while (stack.length) {
        const node = stack.pop();
        if (apart(p, node) > radius + pad) continue;
        if (node.items)
          for (const s of node.items) {
            if (apart(p, s) > radius + pad) continue;
            const v = squaredDistance(p, line[s.i], line[s.i + 1]);
            if (v < d) {
              d = v;
              radius = Math.sqrt(d);
              hint = s.i;
            }
          }
        else {
          const a = node.left,
            b = node.right;
          if (apart(p, a) <= apart(p, b)) stack.push(b, a);
          else stack.push(a, b);
        }
      }
      return radius;
    };
  if (prepared && preparedTraversal) {
    // Private prepared coordinates; reusable stack holds a computed box bound
    // with each node. Keep exact projection/hypot arithmetic in every leaf.
    // Only certainly farther boxes are omitted; no sampling/certificate changes.
    const stack = [],
      bounds = [],
      lower2 = (p, box) => {
        const x = Math.max(0, box.x0 - p[0], p[0] - box.x1),
          y = Math.max(0, box.y0 - p[1], p[1] - box.y1);
        return x * x + y * y;
      };
    return (p) => {
      if (
        !p.every(Number.isFinite) ||
        Math.max(Math.abs(p[0]), Math.abs(p[1])) > 1e6
      )
        return linearDistance(p, line);
      const pad =
        128 *
        Number.EPSILON *
        Math.max(magnitude, Math.abs(p[0]), Math.abs(p[1]), 1);
      let d = exact(p, hint),
        cutoff = (d + pad) * (d + pad),
        size = 1;
      stack[0] = root;
      bounds[0] = lower2(p, root);
      while (size) {
        const i = --size,
          node = stack[i];
        if (bounds[i] > cutoff) continue;
        if (node.items) {
          for (const s of node.items) {
            if (lower2(p, s) > cutoff) continue;
            const v = exact(p, s.i);
            if (v < d) {
              d = v;
              cutoff = (d + pad) * (d + pad);
              hint = s.i;
            }
          }
        } else {
          const a = node.left,
            b = node.right,
            da = lower2(p, a),
            db = lower2(p, b);
          // Preserve deterministic child order. Bounds are revisited against
          // the current best distance after the nearer subtree finishes.
          if (da <= db) {
            if (db <= cutoff) {
              stack[size] = b;
              bounds[size++] = db;
            }
            if (da <= cutoff) {
              stack[size] = a;
              bounds[size++] = da;
            }
          } else {
            if (da <= cutoff) {
              stack[size] = a;
              bounds[size++] = da;
            }
            if (db <= cutoff) {
              stack[size] = b;
              bounds[size++] = db;
            }
          }
        }
      }
      return d;
    };
  }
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
    let d = exact(p, hint);
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (apart(p, node) > d + pad) continue;
      if (node.items) {
        for (const s of node.items) {
          if (apart(p, s) > d + pad) continue;
          const v = exact(p, s.i);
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
    const query = nearest(
      to,
      options.spatial !== false,
      false,
      options.prepared !== false,
      options.shortSpatial !== false,
      options.preparedTraversal !== false,
    );
    for (const p of samples(from, step)) {
      max = Math.max(max, query(p));
      if (rejectBound(max, step, options))
        return {
          sampledMaxMm: max,
          upperBoundMm: Infinity,
          rejectedEarly: true,
        };
    }
  }
  // Distance to a closed set is 1-Lipschitz. Every point on either
  // polyline is at most step/2 from a sample along its segment.
  return {
    sampledMaxMm: max,
    upperBoundMm: max + step / 2,
    uncertaintyMm: step / 2,
  };
}
// Rejection only: the running maximum cannot decrease. Use exactly the same
// addition order as the full fitting certificate, including flattening error.
// Successful candidates still evaluate BOTH complete directed sample sets.
function rejectBound(max, step, options) {
  return (
    max + step / 2 + (options.extraErrorMm || 0) >
    (options.rejectAboveMm ?? Infinity)
  );
}
// Session-local reference samples/query. Detect source edits on every call;
// never retain mutable caller points in the index. All arithmetic/order and
// both directed sample sets stay identical to boundaryDistance's reference.
function boundarySession(source, step = 0.1, options = {}) {
  if (!(Number.isFinite(step) && step > 0)) throw Error("Invalid sample step");
  let owned = null,
    points = null,
    query = null;
  return (candidate, rejection = {}) => {
    validateLine(candidate);
    if (
      !owned ||
      source.length !== owned.length ||
      source.some(
        (p, i) =>
          p.length !== 2 || p[0] !== owned[i][0] || p[1] !== owned[i][1],
      )
    ) {
      validateLine(source);
      owned = source.map((p) => p.slice());
      points = samples(owned, step);
      query = nearest(
        owned,
        options.spatial !== false,
        false,
        options.prepared !== false,
        options.shortSpatial !== false,
        options.preparedTraversal !== false,
      );
    }
    let max = 0;
    const toCandidate = nearest(
      candidate,
      options.spatial !== false,
      false,
      options.prepared !== false,
      options.shortSpatial !== false,
      options.preparedTraversal !== false,
    );
    for (const p of points) {
      max = Math.max(max, toCandidate(p));
      if (rejectBound(max, step, rejection))
        return {
          sampledMaxMm: max,
          upperBoundMm: Infinity,
          rejectedEarly: true,
        };
    }
    for (const p of samples(candidate, step)) {
      max = Math.max(max, query(p));
      if (rejectBound(max, step, rejection))
        return {
          sampledMaxMm: max,
          upperBoundMm: Infinity,
          rejectedEarly: true,
        };
    }
    return {
      sampledMaxMm: max,
      upperBoundMm: max + step / 2,
      uncertaintyMm: step / 2,
    };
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
  boundarySession,
};
