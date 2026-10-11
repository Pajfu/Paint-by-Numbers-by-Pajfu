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
module.exports = { length, turning, boundaryDistance, toLine, validateLine };
