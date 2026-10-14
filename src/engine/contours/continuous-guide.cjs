// Experimental physical-scale guide. No dependency on production code.
// Each anchor-to-anchor span is fitted as a unit: internal knots may move,
// but adjacent cubics use the same derivative. No graph-wide safety claim.
function candidates(
  raw,
  closed = false,
  { fixedStart = false, cornerAtStart = false } = {},
) {
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const arc = [0];
  for (let i = 1; i < raw.length; i++)
    arc.push(arc.at(-1) + distance(raw[i], raw[i - 1]));
  const total = arc.at(-1);
  if (!total) return [];
  const at = (t) => {
    if (closed) t = ((t % total) + total) % total;
    // Lower bound preserves the first equal knot, including zero-length spans.
    // Use the original comparison direction also for non-finite queries.
    let i = 1;
    // Native A/B: a short linear scan is cheaper than binary-search overhead.
    // This is a lookup-cost crossover, not a geometry or tolerance threshold.
    if (arc.length < 128) {
      while (i < arc.length - 1 && arc[i] < t) i++;
    } else {
      let end = arc.length - 1;
      while (i < end) {
        const mid = Math.floor((i + end) / 2);
        if (arc[mid] < t) i = mid + 1;
        else end = mid;
      }
    }
    const u = (t - arc[i - 1]) / (arc[i] - arc[i - 1] || 1);
    return raw[i].map((v, k) => raw[i - 1][k] + u * (v - raw[i - 1][k]));
  };
  // All support widths and knot spacings are mm of raw arclength.
  const result = [];
  for (const window of [0.75, 1.5, 3, 6])
    for (const spacing of [1, 2, 4]) {
      const count = Math.max(closed ? 4 : 2, Math.ceil(total / spacing)),
        h = total / count;
      const knots = Array.from(
        { length: closed ? count : count + 1 },
        (_, i) => {
          if ((!closed || fixedStart) && !i) return raw[0].slice();
          if (!closed && i === count) return raw.at(-1).slice();
          const t = i * h,
            radius = closed
              ? Math.min(window, total / 4)
              : Math.min(window, t, total - t);
          const p = [0, 0];
          let weight = 0;
          const samples = Math.max(8, Math.ceil(radius / 0.1));
          for (let j = -samples; j <= samples; j++) {
            const w = samples + 1 - Math.abs(j),
              q = at(t + (radius * j) / samples);
            weight += w;
            for (let k = 0; k < 2; k++) p[k] += q[k] * w;
          }
          return p.map((v) => v / weight);
        },
      );
      if (closed) knots.push(knots[0]);
      const slopes = knots
        .slice(1)
        .map((p, i) => p.map((v, k) => (v - knots[i][k]) / h));
      const derivatives = knots.map((p, i) =>
        [0, 1].map((k) => {
          if (!closed && !i) return slopes[0][k];
          if (!closed && i === count) return slopes.at(-1)[k];
          const a = slopes[(i - 1 + count) % count][k],
            b = slopes[i % count][k];
          if (closed) return (a + b) / 2;
          if (a * b <= 0) return 0;
          // Harmonic derivative and monotonicity limiter shared by both cubics.
          return (
            Math.sign(a) *
            Math.min(
              Math.abs((2 * a * b) / (a + b)),
              1.5 * Math.abs(a),
              1.5 * Math.abs(b),
            )
          );
        }),
      );
      if (closed && cornerAtStart) {
        derivatives[0] = slopes[0].slice();
        derivatives[count] = slopes.at(-1).slice();
      }
      // With each control offset <= half a chord per coordinate, controls stay ordered.
      const segments = slopes.map((s, i) => ({
        type: "C",
        points: [
          knots[i],
          knots[i].map((v, k) => v + (h * derivatives[i][k]) / 3),
          knots[i + 1].map((v, k) => v - (h * derivatives[i + 1][k]) / 3),
          knots[i + 1],
        ],
      }));
      result.push({ segments, windowMm: window, knotSpacingMm: h });
    }
  return result;
}
module.exports = { candidates };
