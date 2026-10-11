// No photographs or gallery. Pure geometry, not a full generation benchmark.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const P = require("../src/engine/core.js"),
  C = require("../tests/fixtures/contour-contract.cjs");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const started = performance.now(),
  results = [],
  protectionProbes = [];
for (const px of C.resolutions)
  for (const name of Object.keys(C.shapes)) {
    const { W, H, cm, mm } = C.fixture(name, px),
      a = P.facets(cm, W, H),
      before = cm.slice();
    const raw = P.geometry(a, W, H, 0),
      chain = raw.chains.find((c) => c.left >= 0 && c.right >= 0);
    const physical = (ps) => ps.map((p) => p.map((v) => v * mm));
    for (const mode of C.modes) {
      const t = performance.now(),
        g = P.geometry(a, W, H, 0.4 / mm, { smoothing: mode }),
        geometryMs = performance.now() - t;
      const c = g.chains.find((c) => c.left >= 0 && c.right >= 0),
        mt = performance.now();
      const metrics = C.measure(physical(chain.raw), physical(c.points));
      results.push({
        name,
        px,
        mode,
        ...metrics,
        geometryMs,
        measurementMs: performance.now() - mt,
      });
    }
    if (!Buffer.from(cm).equals(Buffer.from(before)))
      throw Error("Raster mutated");
    if (name === "corner") {
      const protect = new Uint8Array(cm.length);
      protect[0] = 1;
      const g = P.geometry(a, W, H, 0.4 / mm, { smoothing: "long", protect });
      const c = g.chains.find((c) => c.left >= 0 && c.right >= 0);
      protectionProbes.push({
        px,
        rawError: C.boundaryDistance(physical(chain.raw), physical(c.points)),
        note: "Known limitation: manual lock excludes named smoothing, not baseline RDP/chamfer",
      });
    }
  }
const report = {
  schema: 1,
  revision: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim(),
  sourceSha256: crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(root, "src/engine/core.js")))
    .digest("hex"),
  scope:
    "Synthetic geometry only; no labels/export fallback/brush validation. No new algorithm implemented.",
  toleranceMm: 0.4,
  distanceSampleStepMm: 0.1,
  method:
    "Bidirectional polyline samples; Hausdorff upper bound = sampled max + 0.05 mm. Exact symmetric difference for y-monotone fixtures only. Turning is diagnostic, not a perceptual score. Timings single-run, not performance claims.",
  results,
  protectionProbes,
  totalMs: performance.now() - started,
};
const output = path.resolve(
  process.argv[2] || path.join(__dirname, "outputs/contour-baseline.json"),
);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
console.log(
  JSON.stringify({ cases: results.length, output, totalMs: report.totalMs }),
);
