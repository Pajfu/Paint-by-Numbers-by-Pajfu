// Exploratory comparison only: production keeps the bounded RDP method.
const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js");
const tolerance = 0.45;
function distance(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function bounded(original, candidate) {
  return original.every((p) =>
    candidate
      .slice(1)
      .some((b, i) => distance(p, candidate[i], b) <= tolerance + 1e-8),
  );
}
function vw(points) {
  const indices = points.map((_, i) => i);
  while (indices.length > 2) {
    let best = -1,
      area = Infinity;
    for (let k = 1; k < indices.length - 1; k++) {
      const a = points[indices[k - 1]],
        b = points[indices[k]],
        c = points[indices[k + 1]],
        v = Math.abs(
          (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
        );
      if (v >= area) continue;
      let valid = true;
      for (let j = indices[k - 1] + 1; j < indices[k + 1]; j++)
        if (distance(points[j], a, c) > tolerance) {
          valid = false;
          break;
        }
      if (valid) {
        area = v;
        best = k;
      }
    }
    if (best < 0) break;
    indices.splice(best, 1);
  }
  return indices.map((i) => points[i]);
}
function haar(points) {
  const candidate = [points[0]];
  for (let i = 1; i < points.length - 1; i += 2) {
    const a = points[i],
      b = points[Math.min(i + 1, points.length - 2)];
    candidate.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  candidate.push(points.at(-1));
  return bounded(points, candidate) ? candidate : points;
}
(async () => {
  const manifest = JSON.parse(
      fs
        .readFileSync(path.join(__dirname, "manifest.json"), "utf8")
        .replace(/^\uFEFF/, ""),
    ),
    records = [];
  for (const item of manifest) {
    const data = await sharp(path.join(__dirname, item.file))
      .rotate()
      .resize(128, 128)
      .flatten({ background: "#fff" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const r = P.process(data, 128, 128, {
        colors: 20,
        seed: 42,
        detail: 3,
        px: 128 / 45,
        brushMm: 1,
        maxFacets: 1500,
      }),
      a = P.facets(r.cm, 128, 128),
      g = P.geometry(a, 128, 128, 0);
    const chains = g.chains
      .map((c) => c.points)
      .filter((p) => p.length > 2 && p.length <= 1000);
    for (const [name, fn] of [
      ["RDP", (p) => P.rdp(p, tolerance)],
      ["Visvalingam-bounded", vw],
      ["Haar-pair-average-bounded", haar],
    ]) {
      const start = performance.now();
      let output = 0,
        rejected = 0;
      for (const chain of chains) {
        let result = fn(chain);
        if (!bounded(chain, result)) {
          rejected++;
          result = chain;
        }
        output += result.length;
      }
      records.push({
        id: item.id,
        method: name,
        chains: chains.length,
        inputPoints: chains.reduce((s, p) => s + p.length, 0),
        outputPoints: output,
        rejected,
        ms: performance.now() - start,
      });
    }
    console.log(item.id);
  }
  const report = {
    tolerancePixels: tolerance,
    size: 128,
    note: "Exploratory core-only comparison. Endpoints fixed; maximum original-vertex deviation bounded. This is not a full topology/self-intersection or aesthetic guarantee. Chains over 1000 vertices excluded. Haar is a single pair-average pass, not an exhaustive wavelet optimizer.",
    records,
  };
  fs.writeFileSync(
    path.join(__dirname, "simplification-results.json"),
    JSON.stringify(report, null, 2),
  );
  for (const method of [...new Set(records.map((r) => r.method))]) {
    const rs = records.filter((r) => r.method === method),
      sum = (k) => rs.reduce((s, r) => s + r[k], 0);
    console.log(
      method,
      JSON.stringify({
        input: sum("inputPoints"),
        output: sum("outputPoints"),
        ms: sum("ms"),
      }),
    );
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
