// Controlled complete vector opening, not another image-generation/gallery run.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { finalGraph } = require("./vector-brush-probe.cjs"),
  B = require("../src/engine/contours/brush-opening.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const bytes = fs.readFileSync(
    process.argv[2] ||
      path.join(__dirname, "outputs/vector-brush-stage/55x75-private.json"),
  ),
  d = JSON.parse(bytes),
  g = finalGraph(d.snapshot, d.geometry),
  hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
let reference;
function run(reuseClearance, fieldIds = null) {
  const cpu = process.cpuUsage(),
    t = performance.now(),
    q = B.graphOpening(g, { reuseClearance, fieldIds }),
    ms = performance.now() - t,
    c = process.cpuUsage(cpu),
    digest = hash(JSON.stringify(q));
  if (!fieldIds) {
    if (!reference) reference = digest;
    assert.equal(
      digest,
      reference,
      "All fields, bounds, warnings, refinement, cells and ordering must be identical",
    );
  }
  return {
    reuseClearance,
    ms,
    cpuMs: (c.user + c.system) / 1000,
    hash: digest,
    counts: q.counts,
  };
}
run(
  false,
  g.faces.slice(0, 20).map((f) => f.id),
);
run(
  true,
  g.faces.slice(0, 20).map((f) => f.id),
);
const samples = [];
for (const mode of [false, true, true, false]) {
  const s = run(mode);
  samples.push(s);
  console.log(JSON.stringify(s));
}
const avg = (mode, k) =>
    samples
      .filter((s) => s.reuseClearance === mode)
      .reduce((n, s) => n + s[k], 0) / 2,
  report = {
    scope:
      "Same complete frozen final vector graph with unchanged grid, distances, numerical allowances and refinement budget. Reuse only the already computed clearance for the SAME cell in the SAME loop. Two alternating pairs after warmup. Identical complete diagnostics; opening-stage CPU/wall only.",
    inputHash: hash(bytes),
    identicalDiagnostics: true,
    samples,
    meanMs: { reference: avg(false, "ms"), reused: avg(true, "ms") },
    meanCpuMs: { reference: avg(false, "cpuMs"), reused: avg(true, "cpuMs") },
    sourceHashes: Object.fromEntries(
      [
        "benchmark/clearance-reuse-probe.cjs",
        ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
      ].map((f) => [
        f,
        hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
      ]),
    ),
  };
fs.writeFileSync(
  path.join(__dirname, "clearance-reuse-results.json"),
  JSON.stringify(report, null, 2) + "\n",
);
