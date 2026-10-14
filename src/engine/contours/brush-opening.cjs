// Bounded physical-grid enclosures of an already validated vector region.
// Inner cells are wholly inside; outer cells contain every possible curve point.
// Disk opening uses lower/upper center sets. Bounds include lattice phase and
// curve flattening error; these are reference-disk warnings, not pointed-brush
// production blockers. No region/color/label mutation occurs in this module.
const G = require("./contour-graph.cjs"),
  M = require("./geometry-measure.cjs"),
  Y = require("./contour-ring-index.cjs");

// Exact squared Euclidean distance to a seed on a finite regular lattice.
// Infinite entries are skipped, rather than subtracting two invented huge costs.
function distances(seeds, W, H, options = {}, scratch = {}) {
  // Scratch belongs to this synchronous measurement, never to returned values.
  const buffer = (key, Type, length) => {
    if (!scratch[key] || scratch[key].length < length)
      scratch[key] = new Type(length);
    return scratch[key];
  };
  const out = new Float64Array(W * H),
    temp = buffer("temp", Float64Array, W * H),
    size = Math.max(W, H),
    f = buffer("f", Float64Array, size),
    d = buffer("d", Float64Array, size),
    v = buffer("v", Int32Array, size),
    z = buffer("z", Float64Array, size + 1),
    chosen = options.nearest ? buffer("chosen", Int32Array, size) : null,
    horizontal = options.nearest
      ? buffer("horizontal", Int32Array, W * H)
      : null,
    ids = options.nearest ? new Int32Array(W * H).fill(-1) : null;
  function line(n) {
    let k = -1;
    for (let q = 0; q < n; q++) {
      if (!Number.isFinite(f[q])) continue;
      let s = -Infinity;
      while (k >= 0) {
        const p = v[k];
        s = (f[q] + q * q - (f[p] + p * p)) / (2 * (q - p));
        if (s > z[k]) break;
        k--;
      }
      k++;
      v[k] = q;
      z[k] = k ? s : -Infinity;
      z[k + 1] = Infinity;
    }
    if (k < 0) {
      d.fill(Infinity, 0, n);
      if (chosen) chosen.fill(-1, 0, n);
      return;
    }
    let p = 0;
    for (let q = 0; q < n; q++) {
      while (z[p + 1] < q) p++;
      d[q] = (q - v[p]) ** 2 + f[v[p]];
      if (chosen) chosen[q] = v[p];
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++)
      f[x] = options.costs ? seeds[y * W + x] : seeds[y * W + x] ? 0 : Infinity;
    line(W);
    temp.set(d.subarray(0, W), y * W);
    if (horizontal) horizontal.set(chosen.subarray(0, W), y * W);
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = temp[y * W + x];
    line(H);
    for (let y = 0; y < H; y++) {
      out[y * W + x] = d[y];
      if (ids && chosen[y] >= 0)
        ids[y * W + x] = chosen[y] * W + horizontal[chosen[y] * W + x];
    }
  }
  return ids ? { values: out, ids } : out;
}

function enclose(rings, stepMm, flattenErrorMm = 0, maxCells = 2000000) {
  if (
    !(Number.isFinite(stepMm) && stepMm > 0) ||
    !(Number.isFinite(flattenErrorMm) && flattenErrorMm >= 0) ||
    !Number.isInteger(maxCells) ||
    maxCells < 1 ||
    !rings.length
  )
    throw Error("Invalid physical grid precision");
  let loX = Infinity,
    loY = Infinity,
    hiX = -Infinity,
    hiY = -Infinity;
  for (const ring of rings) {
    M.validateLine(ring);
    if (ring.length < 4 || ring[0].some((x, k) => x !== ring.at(-1)[k]))
      throw Error("Closed validated rings required");
    for (const [x, y] of ring) {
      loX = Math.min(loX, x);
      loY = Math.min(loY, y);
      hiX = Math.max(hiX, x);
      hiY = Math.max(hiY, y);
    }
  }
  const h = stepMm,
    extent = (Math.SQRT2 * h) / 2,
    pad =
      1e-9 +
      128 *
        Number.EPSILON *
        Math.max(1, Math.abs(loX), Math.abs(loY), Math.abs(hiX), Math.abs(hiY)),
    tube = extent + flattenErrorMm + pad,
    sx = Math.floor((loX - tube) / h) - 1,
    sy = Math.floor((loY - tube) / h) - 1,
    W = Math.ceil((hiX + tube) / h) - sx + 1,
    H = Math.ceil((hiY + tube) / h) - sy + 1,
    cells = W * H;
  if (!Number.isSafeInteger(cells) || cells > maxCells)
    return { limited: true, cells, stepMm: h };
  const inside = new Uint8Array(cells),
    boundary = new Uint8Array(cells),
    queries = rings.map((r) => ({ r, q: Y.create(r) }));
  for (let y = 0; y < H; y++) {
    const cy = (sy + y + 0.5) * h,
      xs = [];
    for (const { r, q } of queries)
      for (const i of q(cy, 0)) {
        const a = r[i - 1],
          b = r[i];
        if (a[1] > cy !== b[1] > cy)
          xs.push(a[0] + ((b[0] - a[0]) * (cy - a[1])) / (b[1] - a[1]));
      }
    xs.sort((a, b) => a - b);
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const from = Math.max(0, Math.ceil(xs[j] / h - 0.5) - sx),
        to = Math.min(W, Math.ceil(xs[j + 1] / h - 0.5) - sx);
      if (to > from) inside.fill(1, y * W + from, y * W + to);
    }
  }
  // Visit only the narrow segment tube, even for very long diagonal segments.
  // Center-distance <= half diagonal + flatten error marks a conservative
  // supercover of every cell touched by the true vector boundary.
  for (const r of rings)
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1],
        b = r[i],
        dy = b[1] - a[1],
        query = M.nearest([a, b], false),
        fromY = Math.max(
          0,
          Math.ceil((Math.min(a[1], b[1]) - tube) / h - 0.5) - sy,
        ),
        toY = Math.min(
          H - 1,
          Math.floor((Math.max(a[1], b[1]) + tube) / h - 0.5) - sy,
        );
      for (let y = fromY; y <= toY; y++) {
        const cy = (sy + y + 0.5) * h;
        let t0 = 0,
          t1 = 1;
        if (dy) {
          const u = (cy - tube - a[1]) / dy,
            v = (cy + tube - a[1]) / dy;
          t0 = Math.max(0, Math.min(u, v));
          t1 = Math.min(1, Math.max(u, v));
          if (t0 > t1) continue;
        }
        const xa = a[0] + t0 * (b[0] - a[0]),
          xb = a[0] + t1 * (b[0] - a[0]),
          fromX = Math.max(
            0,
            Math.ceil((Math.min(xa, xb) - tube) / h - 0.5) - sx,
          ),
          toX = Math.min(
            W - 1,
            Math.floor((Math.max(xa, xb) + tube) / h - 0.5) - sx,
          );
        for (let x = fromX; x <= toX; x++)
          if (query([(sx + x + 0.5) * h, cy]) <= tube) boundary[y * W + x] = 1;
      }
    }
  const inner = new Uint8Array(cells),
    outer = new Uint8Array(cells);
  let innerCount = 0,
    outerCount = 0;
  for (let i = 0; i < cells; i++) {
    inner[i] = inside[i] && !boundary[i];
    outer[i] = inside[i] || boundary[i];
    innerCount += inner[i];
    outerCount += outer[i];
  }
  return {
    W,
    H,
    sx,
    sy,
    stepMm: h,
    extentMm: extent,
    inner,
    outer,
    cells,
    innerCount,
    outerCount,
    inside,
    padMm: pad,
  };
}

function componentsFlood(
  mask,
  W,
  H,
  weights = null,
  minArea = 0,
  cellArea = 1,
) {
  const visited = new Uint8Array(mask.length),
    queue = new Int32Array(mask.length),
    groups = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue;
    let head = 0,
      tail = 1,
      weight = 0,
      x0 = W,
      y0 = H,
      x1 = 0,
      y1 = 0;
    queue[0] = start;
    visited[start] = 1;
    while (head < tail) {
      const i = queue[head++],
        x = i % W,
        y = Math.floor(i / W);
      weight += weights ? weights[i] : 1;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (
            (!dx && !dy) ||
            x + dx < 0 ||
            x + dx >= W ||
            y + dy < 0 ||
            y + dy >= H
          )
            continue;
          const j = i + dy * W + dx;
          if (mask[j] && !visited[j]) {
            visited[j] = 1;
            queue[tail++] = j;
          }
        }
    }
    if (weight * cellArea >= minArea)
      groups.push({
        areaMm2: weight * cellArea,
        cells: tail,
        bbox: [x0, y0, x1, y1],
      });
  }
  return groups;
}
// Exact 8-neighbour components using horizontal runs instead of visiting
// eight neighbours of every interior pixel. Flood reference stays executable.
function components(mask, W, H, weights = null, minArea = 0, cellArea = 1) {
  const parent = [],
    mass = [],
    size = [],
    bounds = [];
  let previous = [];
  const root = (id) => {
      let r = id;
      while (parent[r] !== r) r = parent[r];
      while (parent[id] !== id) {
        const next = parent[id];
        parent[id] = r;
        id = next;
      }
      return r;
    },
    join = (a, b) => {
      a = root(a);
      b = root(b);
      if (a === b) return;
      if (a > b) [a, b] = [b, a];
      parent[b] = a;
      mass[a] += mass[b];
      size[a] += size[b];
      for (let k = 0; k < 2; k++) {
        bounds[a][k] = Math.min(bounds[a][k], bounds[b][k]);
        bounds[a][k + 2] = Math.max(bounds[a][k + 2], bounds[b][k + 2]);
      }
    };
  for (let y = 0; y < H; y++) {
    const current = [];
    let p = 0;
    for (let x = 0; x < W;) {
      if (!mask[y * W + x]) {
        x++;
        continue;
      }
      const from = x;
      let sum = 0;
      while (x < W && mask[y * W + x]) {
        sum += weights ? weights[y * W + x] : 1;
        x++;
      }
      const to = x - 1,
        id = parent.length;
      if (id >= 250000)
        return componentsFlood(mask, W, H, weights, minArea, cellArea);
      parent.push(id);
      mass.push(sum);
      size.push(to - from + 1);
      bounds.push([from, y, to, y]);
      const run = { from, to, id };
      current.push(run);
      while (p < previous.length && previous[p].to < from - 1) p++;
      for (let j = p; j < previous.length && previous[j].from <= to + 1; j++)
        join(id, previous[j].id);
    }
    previous = current;
  }
  const groups = [];
  for (let id = 0; id < parent.length; id++)
    if (parent[id] === id && mass[id] * cellArea >= minArea)
      groups.push({
        areaMm2: mass[id] * cellArea,
        cells: size[id],
        bbox: bounds[id],
      });
  return groups;
}

function measureFace(rings, options = {}, scratch = {}) {
  const brush = options.brushMm ?? 1,
    h = options.stepMm ?? brush / 4,
    error = options.flattenErrorMm ?? 0,
    radius = brush / 2;
  if (!(Number.isFinite(brush) && brush > 0))
    throw Error("Invalid reference brush");
  if (
    !(Number.isFinite(h) && h > 0) ||
    !(Number.isFinite(error) && error >= 0) ||
    !rings.length
  )
    throw Error("Invalid vector opening precision");
  const convex =
    options.convexShortcut === false
      ? null
      : convexOpening(rings, radius, error);
  if (convex && convex.inaccessibleFraction.upper <= 0.15) return convex;
  const grid = enclose(rings, h, error, options.maxCells ?? 2000000);
  if (grid.limited)
    return {
      status: "unknown",
      reason: "cellBudget",
      stepMm: h,
      cells: grid.cells,
    };
  const {
      W,
      H,
      inner,
      outer,
      inside,
      cells,
      extentMm: extent,
      padMm: pad,
    } = grid,
    safe = new Uint8Array(cells),
    possible = new Uint8Array(cells),
    outside = Uint8Array.from(inner, (v) => !v),
    innerDistance = distances(outside, W, H, {}, scratch);
  // Outside inner-union cells contain the true complement. Removing half a
  // diagonal from nearest outside-center distance guarantees a disk witness.
  const safeThreshold = ((radius + extent + pad) / h) ** 2;
  for (let i = 0; i < cells; i++)
    safe[i] = inner[i] && innerDistance[i] >= safeThreshold;
  const nearest = ringDistance(rings, options),
    radii = new Float64Array(cells),
    costs = new Float64Array(cells).fill(Infinity),
    clearance = (i) => {
      const p = [
        (grid.sx + (i % W) + 0.5) * h,
        (grid.sy + Math.floor(i / W) + 0.5) * h,
      ];
      const d = nearest(p);
      return inside[i] ? d : -d;
    };
  for (let i = 0; i < cells; i++) {
    let knownClearance;
    if (safe[i]) possible[i] = 1;
    else if (
      outer[i] &&
      (inner[i] || 2 * extent + 2 * error + 2 * pad >= radius)
    ) {
      const d = clearance(i);
      knownClearance = d;
      safe[i] = d - error - pad >= radius;
      possible[i] = d + error + pad >= radius - extent;
    }
    if (!inner[i]) continue;
    // Directional ridges propose larger INSCRIBED disks. Exact vector distance
    // certifies each disk; the proposal never changes upper opening bounds.
    const x = i % W,
      y = Math.floor(i / W),
      d = innerDistance[i];
    const ridge = (a, b) =>
      d >= innerDistance[a] &&
      d >= innerDistance[b] &&
      (d > innerDistance[a] || d > innerDistance[b]);
    if (
      x &&
      x < W - 1 &&
      y &&
      y < H - 1 &&
      (ridge(i - 1, i + 1) ||
        ridge(i - W, i + W) ||
        ridge(i - W - 1, i + W + 1) ||
        ridge(i - W + 1, i + W - 1))
    ) {
      const r =
        (options.reuseClearance === false || knownClearance === undefined
          ? clearance(i)
          : knownClearance) -
        error -
        pad;
      if (r >= radius) {
        radii[i] = r / h;
        costs[i] = -(radii[i] ** 2);
      }
    }
  }
  const reachSafe = distances(safe, W, H, {}, scratch),
    reachPossible = distances(possible, W, H, {}, scratch),
    power = distances(costs, W, H, { costs: true, nearest: true }, scratch),
    lowerThreshold = (Math.max(0, radius - extent - pad) / h) ** 2,
    upperThreshold = ((radius + 2 * extent + pad) / h) ** 2,
    difficult = new Uint8Array(cells);
  let accessibleLower = 0,
    accessibleUpper = 0;
  function diskSquare(dx, dy, half, r, depth = 0) {
    if ((Math.abs(dx) + half) ** 2 + (Math.abs(dy) + half) ** 2 <= r * r)
      return 1;
    if (
      Math.max(0, Math.abs(dx) - half) ** 2 +
        Math.max(0, Math.abs(dy) - half) ** 2 >=
        r * r ||
      depth >= 3
    )
      return 0;
    let sum = 0;
    for (const x of [-half / 2, half / 2])
      for (const y of [-half / 2, half / 2])
        sum += diskSquare(dx + x, dy + y, half / 2, r, depth + 1);
    return sum / 4;
  }
  for (let i = 0; i < cells; i++) {
    // Fully covered cells lower-bound actual opening area. Possible coverage
    // upper-bounds every cell intersecting it (two lattice half-diagonals).
    if (inner[i] && reachSafe[i] <= lowerThreshold) accessibleLower++;
    else if (outer[i] && power.ids[i] >= 0) {
      const id = power.ids[i];
      accessibleLower += diskSquare(
        (i % W) - (id % W),
        Math.floor(i / W) - Math.floor(id / W),
        0.5,
        radii[id] - pad / h,
      );
    }
    if (outer[i] && reachPossible[i] <= upperThreshold) accessibleUpper++;
    difficult[i] = inner[i] && reachPossible[i] > upperThreshold;
  }
  // Tighten region area with its validated closed-ring shoelace integral. Every
  // changed-area point lies in a flattened-segment error capsule; summing all
  // capsules deliberately overestimates overlaps. Linear rings have no invented
  // curve error. Grid enclosures still independently bound the same area.
  const ringAreas = rings.map((r) =>
      Math.abs(
        r
          .slice(1)
          .reduce(
            (n, p, i) =>
              n +
              (r[i][0] - r[0][0]) * (p[1] - r[0][1]) -
              (p[0] - r[0][0]) * (r[i][1] - r[0][1]),
            0,
          ) / 2,
      ),
    ),
    flatArea =
      2 * Math.max(...ringAreas) - ringAreas.reduce((n, a) => n + a, 0);
  let areaError = 0;
  for (const r of rings) {
    let products = 0;
    for (let i = 1; i < r.length; i++) {
      areaError +=
        2 * error * Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) +
        Math.PI * error * error;
      products +=
        Math.abs((r[i - 1][0] - r[0][0]) * (r[i][1] - r[0][1])) +
        Math.abs((r[i][0] - r[0][0]) * (r[i - 1][1] - r[0][1]));
    }
    const gamma = (r.length + 5) * Number.EPSILON;
    areaError += (gamma / (1 - gamma)) * products;
  }
  areaError += pad * Math.max(1, ...rings.map((r) => M.length(r)));
  const areaLower = Math.max(grid.innerCount * h * h, flatArea - areaError, 0),
    areaUpper = Math.min(grid.outerCount * h * h, flatArea + areaError),
    openingLower = Math.min(accessibleLower * h * h, areaUpper),
    openingUpper = Math.min(accessibleUpper * h * h, areaUpper),
    minCoreArea = Math.max(6.45, 4 * brush * brush),
    group = options.runComponents === false ? componentsFlood : components,
    possibleCoreGroups = group(possible, W, H, safe, 0, h * h),
    coreGroups = possibleCoreGroups.filter((c) => c.areaMm2 >= minCoreArea),
    fragments = group(difficult, W, H, null, 0.5 * brush * brush, h * h).filter(
      (c) =>
        Math.max(c.bbox[2] - c.bbox[0] + 1, c.bbox[3] - c.bbox[1] + 1) * h >=
        2 * brush,
    ),
    lower = areaLower ? Math.max(0, 1 - openingUpper / areaLower) : 0,
    upper = areaUpper
      ? Math.min(1, Math.max(0, 1 - openingLower / areaUpper))
      : 1;
  return {
    status: "measured",
    method: "physical vector inner/outer disk opening",
    stepMm: h,
    cells,
    areaMm2: { lower: areaLower, upper: areaUpper },
    openingAreaMm2: { lower: openingLower, upper: openingUpper },
    inaccessibleFraction: { lower, upper },
    substantialCoreComponentsLowerBound: coreGroups.length,
    // A possible component may contain several true components. This is NOT
    // an upper bound on true core count and cannot certify absence of a neck.
    possibleCenterGroups: possibleCoreGroups.length,
    narrowNeckWarning: coreGroups.length >= 2,
    thinFragmentCount: fragments.length,
    thinFragmentAreaLowerMm2: fragments.reduce((s, c) => s + c.areaMm2, 0),
    // Includes small rounded corners; do not call every inaccessible cell a tail.
    warning: lower > 0.15,
    uncertainWarning: lower <= 0.15 && upper > 0.15,
  };
}

// One read-only measurement owns the ring queries. A field can contain hundreds
// of holes: scanning every hole at every brush sample is quadratic in practice.
// Boxes only discard rings that cannot beat the current exact distance. Every
// surviving ring uses the original projection kernel and numerical allowance.
function ringDistance(rings, options = {}) {
  const items = rings.map((r) => {
    const q = M.nearest(r, true, options.squaredDistances !== false);
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return { q, x0, y0, x1, y1 };
  });
  const linear = (p) => {
    let d = Infinity;
    for (const item of items) d = Math.min(d, item.q(p));
    return d;
  };
  const magnitude = Math.max(
    1,
    ...items.flatMap((b) => [
      Math.abs(b.x0),
      Math.abs(b.x1),
      Math.abs(b.y0),
      Math.abs(b.y1),
    ]),
  );
  if (
    options.ringDistanceIndex === false ||
    items.length < 8 ||
    !Number.isFinite(magnitude) ||
    magnitude > 1e6
  )
    return linear;
  function build(items) {
    const node = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const b of items) {
      node.x0 = Math.min(node.x0, b.x0);
      node.x1 = Math.max(node.x1, b.x1);
      node.y0 = Math.min(node.y0, b.y0);
      node.y1 = Math.max(node.y1, b.y1);
    }
    if (items.length <= 4) node.items = items;
    else {
      const axis = node.x1 - node.x0 >= node.y1 - node.y0 ? "x" : "y";
      items.sort(
        (a, b) => a[axis + "0"] + a[axis + "1"] - b[axis + "0"] - b[axis + "1"],
      );
      const mid = items.length >> 1;
      node.left = build(items.slice(0, mid));
      node.right = build(items.slice(mid));
    }
    return node;
  }
  const root = build(items),
    pad = 256 * Number.EPSILON * magnitude;
  const apart = (p, b) =>
    Math.max(0, b.x0 - p[0], p[0] - b.x1, b.y0 - p[1], p[1] - b.y1);
  return (p) => {
    let best = Infinity;
    function visit(node) {
      if (apart(p, node) > best + pad) return;
      if (node.items) {
        for (const b of node.items)
          if (apart(p, b) <= best + pad) best = Math.min(best, b.q(p));
        return;
      }
      const left = apart(p, node.left),
        right = apart(p, node.right);
      if (left <= right) {
        visit(node.left);
        visit(node.right);
      } else {
        visit(node.right);
        visit(node.left);
      }
    }
    visit(root);
    return best;
  };
}

function convexOpening(rings, radius, error) {
  if (rings.length !== 1 || rings[0].length > 257 || error >= radius)
    return null;
  const ps = rings[0].slice(0, -1);
  M.validateLine(rings[0]);
  if (ps.length < 3 || rings[0][0].some((v, k) => v !== rings[0].at(-1)[k]))
    throw Error("Closed validated rings required");
  let sign = 0;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i],
      b = ps[(i + 1) % ps.length],
      c = ps[(i + 2) % ps.length],
      cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (!cross) continue;
    if (sign && Math.sign(cross) !== sign) return null;
    sign = Math.sign(cross);
  }
  if (!sign) return null;
  const magnitude = Math.max(1, ...ps.flat().map(Math.abs));
  if (magnitude > 1000000) return null;
  const pad = 1e-9 + 512 * Number.EPSILON * magnitude * ps.length,
    signed = (poly) =>
      poly.reduce((n, p, i) => {
        const q = poly[(i + 1) % poly.length];
        const origin = poly[0];
        return (
          n +
          (p[0] - origin[0]) * (q[1] - origin[1]) -
          (q[0] - origin[0]) * (p[1] - origin[1])
        );
      }, 0) / 2,
    perimeter = (poly) =>
      poly.reduce(
        (n, p, i) =>
          n +
          Math.hypot(
            p[0] - poly[(i + 1) % poly.length][0],
            p[1] - poly[(i + 1) % poly.length][1],
          ),
        0,
      ),
    offset = (amount) => {
      let poly = ps.map((p) => p.slice());
      for (let i = 0; i < ps.length && poly.length; i++) {
        const a = ps[i],
          b = ps[(i + 1) % ps.length],
          length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!length) continue;
        const nx = (-sign * (b[1] - a[1])) / length,
          ny = (sign * (b[0] - a[0])) / length,
          distance = (p) => nx * (p[0] - a[0]) + ny * (p[1] - a[1]) - amount,
          next = [];
        let from = poly.at(-1),
          d0 = distance(from);
        for (const to of poly) {
          const d1 = distance(to);
          if (d0 >= 0 !== d1 >= 0)
            next.push(from.map((v, k) => v + ((to[k] - v) * d0) / (d0 - d1)));
          if (d1 >= 0) next.push(to.slice());
          from = to;
          d0 = d1;
        }
        poly = next;
      }
      return poly;
    },
    area = Math.abs(signed(ps)),
    per = perimeter(ps),
    areaError =
      2 * error * per +
      Math.PI * error * error * ps.length +
      pad * Math.max(1, per),
    inner = offset(radius + error + pad),
    outer = offset(Math.max(0, radius - error - pad)),
    opening = (poly) =>
      poly.length
        ? Math.abs(signed(poly)) +
          radius * perimeter(poly) +
          Math.PI * radius * radius
        : 0,
    areaLower = Math.max(0, area - areaError),
    areaUpper = area + areaError,
    openingLower = Math.max(0, opening(inner) - pad * Math.max(1, per)),
    openingUpper = Math.min(areaUpper, opening(outer) + pad * Math.max(1, per)),
    lower = areaLower ? Math.max(0, 1 - openingUpper / areaLower) : 0,
    upper = areaUpper
      ? Math.min(1, Math.max(0, 1 - openingLower / areaUpper))
      : 1;
  return {
    status: "measured",
    method: "convex vector disk-opening bounds",
    stepMm: null,
    cells: 0,
    areaMm2: { lower: areaLower, upper: areaUpper },
    openingAreaMm2: { lower: openingLower, upper: openingUpper },
    inaccessibleFraction: { lower, upper },
    substantialCoreComponentsLowerBound:
      Math.abs(signed(inner)) >= 6.45 ? 1 : 0,
    possibleCenterGroups: null,
    narrowNeckWarning: false,
    thinFragmentCount: 0,
    thinFragmentAreaLowerMm2: 0,
    warning: lower > 0.15,
    uncertainWarning: lower <= 0.15 && upper > 0.15,
  };
}

function graphOpening(graph, options = {}) {
  return graphOpeningSession(graph, options, openingSession());
}
function openingSession() {
  const scratch = {},
    cache = new Map();
  let retained = 0;
  return (rings, options) => {
    // Include every measureFace option. No cache survives the read-only review;
    // geometry is compared by value, not a caller's mutable identity or hash.
    const key = JSON.stringify(
      [
        rings,
        ...[
          "brushMm",
          "stepMm",
          "flattenErrorMm",
          "maxCells",
          "convexShortcut",
          "runComponents",
          "ringDistanceIndex",
          "squaredDistances",
          "reuseClearance",
        ].map((k) => options[k]),
      ],
      (_, v) =>
        Object.is(v, -0)
          ? "-0"
          : typeof v === "number" && !Number.isFinite(v)
            ? String(v)
            : v,
    );
    if (cache.has(key)) return cache.get(key);
    const value = measureFace(rings, options, scratch);
    // Bound retained key storage (UTF-16). Large one-off faces still get QA.
    if (retained + key.length * 2 <= 8 * 1024 * 1024) {
      cache.set(key, value);
      retained += key.length * 2;
    }
    return value;
  };
}
function graphOpeningSession(graph, options, measure) {
  const edges = new Map(graph.edges.map((e) => [e.id, e])),
    brush = options.brushMm ?? 1,
    flatMm = options.flattenMm ?? G.DEFAULT_FLAT_MM,
    maxWork = options.maxWorkCells ?? 64000000,
    chosen = options.fieldIds ? new Set(options.fieldIds) : null;
  if (
    !(Number.isFinite(brush) && brush > 0) ||
    !(Number.isFinite(flatMm) && flatMm > 0) ||
    !Number.isInteger(maxWork) ||
    maxWork < 1
  )
    throw Error("Invalid vector opening parameters");
  let work = 0;
  const plans = [],
    faces = graph.faces.filter((f) => !chosen || chosen.has(f.id));
  const fields = faces.map((face, index) => {
    if (work >= maxWork)
      return { id: face.id, status: "unknown", reason: "totalCellBudget" };
    const rings = G.rings(graph, face, flatMm, edges),
      curved = face.rings
        .flat()
        .some((r) => edges.get(r.id).segments.some((s) => s.type === "C")),
      base = {
        ...options,
        brushMm: brush,
        flattenErrorMm: curved ? flatMm : 0,
        maxCells: Math.min(options.maxCells ?? 2000000, maxWork - work),
      };
    let q = measure(rings, base);
    if (q.status !== "measured")
      q = measure(rings, { ...base, stepMm: brush / 2 });
    work += q.status === "measured" ? q.cells : 0;
    plans.push({ index, rings, base, q });
    if (
      typeof options.onProgress === "function" &&
      ((index + 1) % 100 === 0 || index + 1 === faces.length)
    )
      options.onProgress("Ocena pędzla", index + 1, faces.length);
    // Small shapes and threshold-crossing results benefit from a finer lattice.
    // Refinement is in mm, never tied to the input photo resolution.
    return { id: face.id, ...q };
  });
  // Finish coarse coverage BEFORE spending refinement budget, so an early
  // large background cannot prevent later eye/detail fields from being seen.
  const refinePlans = plans.filter(
    (p) =>
      p.q.status === "measured" &&
      p.q.cells > 0 &&
      (p.q.cells <= 4096 || p.q.uncertainWarning),
  );
  if (options.refine !== false)
    for (const [refineIndex, plan] of refinePlans
      .sort((a, b) => a.q.cells - b.q.cells)
      .entries()) {
      if (maxWork - work < 1) break;
      const next = measure(plan.rings, {
        ...plan.base,
        stepMm: brush / 8,
        maxCells: Math.min(plan.base.maxCells, maxWork - work),
      });
      if (next.status === "measured") {
        fields[plan.index] = { id: fields[plan.index].id, ...next };
        work += next.cells;
      }
      if (
        typeof options.onProgress === "function" &&
        ((refineIndex + 1) % 100 === 0 ||
          refineIndex + 1 === refinePlans.length)
      )
        options.onProgress(
          "Dokładniejsza ocena pędzla",
          refineIndex + 1,
          refinePlans.length,
        );
    }
  return {
    method: "physical vector disk-opening bounds",
    brushMm: brush,
    flattenMm: flatMm,
    scope:
      "reference disk; local warnings do not block export; not a pointed-brush prediction",
    fields,
    workCells: work,
    counts: counts(fields),
  };
}
function counts(fields) {
  return {
    measured: fields.filter((f) => f.status === "measured").length,
    unknown: fields.filter((f) => f.status !== "measured").length,
    inaccessibleWarnings: fields.filter((f) => f.warning).length,
    uncertainWarnings: fields.filter((f) => f.uncertainWarning).length,
    narrowNecks: fields.filter((f) => f.narrowNeckWarning).length,
    thinFragments: fields.reduce((n, f) => n + (f.thinFragmentCount || 0), 0),
  };
}
function aggregate(fields) {
  if (fields.some((f) => f.status !== "measured")) return null;
  let areaLower = 0,
    areaUpper = 0,
    unreachableLower = 0,
    unreachableUpper = 0;
  for (const f of fields) {
    areaLower += f.areaMm2.lower;
    areaUpper += f.areaMm2.upper;
    unreachableLower += Math.max(0, f.areaMm2.lower - f.openingAreaMm2.upper);
    unreachableUpper += Math.max(0, f.areaMm2.upper - f.openingAreaMm2.lower);
  }
  return {
    lower: areaUpper ? unreachableLower / areaUpper : 0,
    upper: areaLower ? Math.min(1, unreachableUpper / areaLower) : 1,
  };
}
// A disk-opening warning is advisory. Only a proven NEW worsening relative to
// the accepted baseline triggers contour fallback, never a map/label repair.
// Manual edges have already been locked by the mandatory graph validator.
function review(baseline, final, options = {}, progress = () => {}) {
  const measure = openingSession(),
    openingFor = (graph, opts) => graphOpeningSession(graph, opts, measure);
  progress("Ocena trudnych fragmentów finalnych konturów");
  const began = performance.now(),
    opening = openingFor(final, {
      ...options,
      onProgress: (stage, done, total) =>
        progress(`${stage}: ${done} / ${total} pól`),
    }),
    targets = opening.fields.filter(
      (f) => f.warning || f.narrowNeckWarning || f.thinFragmentCount,
    ),
    previous = openingFor(baseline, {
      ...options,
      fieldIds: targets.map((f) => f.id),
    }),
    old = new Map(previous.fields.map((f) => [f.id, f])),
    worse = targets.filter(
      (f) =>
        f.warning &&
        old.get(f.id)?.status === "measured" &&
        f.inaccessibleFraction.lower >
          old.get(f.id).inaccessibleFraction.upper + 0.02,
    ),
    report = {
      opening,
      comparisonFields: targets.length,
      baselineWorkCells: previous.workCells,
      provenWorseFields: worse.map((f) => f.id),
      fallbackEdges: [],
      finalValidation: null,
    };
  let graph = final;
  if (worse.length) {
    const ids = new Set(worse.map((f) => f.id)),
      edgeIds = new Set(
        final.faces
          .filter((f) => ids.has(f.id))
          .flatMap((f) => f.rings.flat().map((r) => r.id)),
      ),
      baseEdges = new Map(baseline.edges.map((e) => [e.id, e])),
      baseNodes = new Map(baseline.nodes.map((n) => [n.id, n.point]));
    graph = structuredClone(final);
    for (const e of graph.edges)
      if (edgeIds.has(e.id)) {
        e.segments = structuredClone(baseEdges.get(e.id).segments);
        if (e.from === e.to)
          graph.nodes.find((n) => n.id === e.from).point = baseNodes
            .get(e.from)
            .slice();
      }
    progress("Końcowa kontrola po zachowaniu bazowych konturów");
    let checked = G.validate(graph, baseline);
    if (!checked.ok) {
      graph = baseline;
      report.fallbackEdges = final.edges
        .filter(
          (e, i) =>
            JSON.stringify(e.segments) !==
            JSON.stringify(baseline.edges[i].segments),
        )
        .map((e) => e.id);
      report.rollbackReason = checked.reason;
      checked = G.validate(graph, baseline);
      if (!checked.ok) throw Error("Invalid vector brush fallback baseline");
      report.opening = openingFor(graph, options);
    } else {
      report.fallbackEdges = [...edgeIds];
      const changedFaces = final.faces
          .filter((f) => f.rings.flat().some((r) => edgeIds.has(r.id)))
          .map((f) => f.id),
        refreshed = openingFor(graph, { ...options, fieldIds: changedFaces }),
        byId = new Map(refreshed.fields.map((f) => [f.id, f]));
      report.opening.fields = opening.fields.map((f) => byId.get(f.id) || f);
      report.opening.counts = counts(report.opening.fields);
      report.opening.workCells += refreshed.workCells;
    }
    report.finalValidation = checked;
  }
  report.opening.inaccessibleFraction = aggregate(report.opening.fields);
  report.totalMs = performance.now() - began;
  return { graph, report };
}
module.exports = { distances, enclose, measureFace, graphOpening, review };
