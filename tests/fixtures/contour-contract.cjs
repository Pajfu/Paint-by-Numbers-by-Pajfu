// Measurement utilities only. Not a production geometry validator.
const shapes = {
  diagonal: (y) => 12 + 0.55 * y,
  arc: (y) => 18 + 12 * Math.sin((Math.PI * y) / 60),
  wave: (y) => 30 + 4 * Math.sin((2 * Math.PI * y) / 15),
  noise: (y) => 30 + 0.12 * y + 0.55 * Math.sin((2 * Math.PI * y) / 1.7),
  corner: (y) => (y < 30 ? 20 : 40),
  sCurve: (y) => 30 + 10 * Math.sin(2 * Math.PI * (y / 60 - 0.25)),
  detail: (y) => 25 + 0.1 * y + 3 * Math.max(0, 1 - Math.abs(y - 30) / 1.5),
};
const resolutions = [10, 16, 20, 40];
const modes = ["off", "gentle", "medium", "strong", "long"];
function fixture(name, px) {
  const fn = typeof name === "function" ? name : shapes[name];
  if (!fn || !Number.isFinite(px) || px <= 0) throw Error("Invalid fixture");
  const mm = 10 / px,
    W = Math.round(60 / mm),
    H = W;
  const cm = Uint8Array.from({ length: W * H }, (_, p) =>
    ((p % W) + 0.5) * mm < fn((Math.floor(p / W) + 0.5) * mm) ? 0 : 1,
  );
  return { W, H, cm, mm };
}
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
function toLine(p, line) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++)
    d = Math.min(d, distance(p, line[i - 1], line[i]));
  return d;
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
function boundaryDistance(a, b, step = 0.1) {
  validateLine(a);
  validateLine(b);
  if (!(step > 0) || !Number.isFinite(step)) throw Error("Invalid sample step");
  let max = 0;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ])
    for (const p of samples(from, step)) max = Math.max(max, toLine(p, to));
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
// Exact integration for two y-monotone polylines x(y), including steps.
// Deliberately reject general polygons rather than report a false zero.
function areaDifference(a, b) {
  function segments(line) {
    validateLine(line);
    if (line[0][1] > line.at(-1)[1]) line = [...line].reverse();
    if (line.some((p, i) => i && p[1] < line[i - 1][1]))
      throw Error("Non-monotone boundary");
    return line
      .slice(1)
      .map((p, i) => [line[i], p])
      .filter(([p, q]) => q[1] > p[1]);
  }
  const aa = segments(a),
    bb = segments(b);
  if (
    !aa.length ||
    !bb.length ||
    aa[0][0][1] !== bb[0][0][1] ||
    aa.at(-1)[1][1] !== bb.at(-1)[1][1]
  )
    throw Error("Different boundary domains");
  const ys = [...new Set([...a, ...b].map((p) => p[1]))].sort((x, y) => x - y);
  const at = ([p, q], y) => p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]);
  let signed = 0,
    xor = 0;
  for (let i = 1; i < ys.length; i++) {
    const lo = ys[i - 1],
      hi = ys[i],
      mid = (lo + hi) / 2;
    const sa = aa.find(([p, q]) => p[1] <= mid && mid < q[1]),
      sb = bb.find(([p, q]) => p[1] <= mid && mid < q[1]);
    const d0 = at(sb, lo) - at(sa, lo),
      d1 = at(sb, hi) - at(sa, hi),
      h = hi - lo;
    signed += ((d0 + d1) * h) / 2;
    xor +=
      d0 * d1 < 0
        ? (h * (d0 * d0 + d1 * d1)) / (2 * (Math.abs(d0) + Math.abs(d1)))
        : (h * (Math.abs(d0) + Math.abs(d1))) / 2;
  }
  return {
    signedAreaDriftMm2: [signed, -signed],
    symmetricDifferencePerFieldMm2: xor,
  };
}
function measure(raw, candidate) {
  const d = boundaryDistance(raw, candidate);
  return {
    rawPoints: raw.length,
    points: candidate.length,
    ...d,
    meanRawVertexDistanceMm:
      raw.reduce((s, p) => s + toLine(p, candidate), 0) / raw.length,
    lengthMm: length(candidate),
    absoluteTurningDeg: turning(candidate),
    endpointMaxMm: Math.max(
      ...[0, 1].map((i) => {
        const p = i ? raw.at(-1) : raw[0],
          q = i ? candidate.at(-1) : candidate[0];
        return Math.hypot(p[0] - q[0], p[1] - q[1]);
      }),
    ),
    ...areaDifference(raw, candidate),
  };
}
// Only tests the physical boundary-error budget; does not certify topology,
// shared boundaries, semantics, manual locks or labels.
function errorBudget(a, b, budgetMm, step = 0.1) {
  if (!(budgetMm >= 0) || !Number.isFinite(budgetMm))
    throw Error("Invalid error budget");
  const d = boundaryDistance(a, b, step);
  return {
    ...d,
    status:
      d.sampledMaxMm > budgetMm
        ? "reject"
        : d.upperBoundMm <= budgetMm
          ? "pass"
          : "uncertain",
  };
}
module.exports = {
  shapes,
  resolutions,
  modes,
  fixture,
  length,
  turning,
  boundaryDistance,
  areaDifference,
  measure,
  errorBudget,
};
