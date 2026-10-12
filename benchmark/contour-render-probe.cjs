// Exact full rendering parity and controlled stage timing. No new photo run.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { finalGraph } = require("./vector-brush-probe.cjs"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  C = require("../src/engine/contours/controller.cjs"),
  G = require("../src/engine/contours/contour-graph.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const bytes = fs.readFileSync(
    process.argv[2] ||
      path.join(__dirname, "outputs/vector-brush/45x65-private.json"),
  ),
  data = JSON.parse(bytes),
  base = A.adapt(data.snapshot),
  final = finalGraph(data.snapshot, data.geometry),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
assert.equal(G.validate(final, base).ok, true);
let reference;
function run(indexed) {
  const cpu = process.cpuUsage(),
    t = performance.now(),
    result = C.renderGeometry(data.snapshot, base, final, { indexed }),
    ms = performance.now() - t,
    c = process.cpuUsage(cpu),
    digest = hash(JSON.stringify(result));
  if (!reference) reference = digest;
  assert.equal(
    digest,
    reference,
    "Every path/point and pixel endpoint must be identical",
  );
  return { indexed, ms, cpuMs: (c.user + c.system) / 1000, hash: digest };
}
run(false);
run(true);
const samples = [false, true, true, false].map(run),
  mean = (indexed, key) =>
    samples
      .filter((s) => s.indexed === indexed)
      .reduce((n, s) => n + s[key], 0) / 2,
  result = {
    scope:
      "Same complete validated 2185-face graph from current group-image trial. Two alternating pairs after warmup, linear lookup vs owned edge map. Rendering stage only; fitting and all QA unchanged. All output properties including exact shared pixel endpoints and cubic strings byte identical.",
    fields: final.faces.length,
    edges: final.edges.length,
    inputHash: hash(bytes),
    identicalGeometry: true,
    samples,
    meanMs: { linear: mean(false, "ms"), indexed: mean(true, "ms") },
    meanCpuMs: { linear: mean(false, "cpuMs"), indexed: mean(true, "cpuMs") },
    sourceHashes: Object.fromEntries(
      [
        "benchmark/contour-render-probe.cjs",
        "benchmark/vector-brush-probe.cjs",
        ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
      ].map((f) => [
        f,
        hash(fs.readFileSync(path.resolve(__dirname, "..", f))),
      ]),
    ),
  };
fs.writeFileSync(
  path.join(__dirname, "contour-render-results.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    meanMs: result.meanMs,
    meanCpuMs: result.meanCpuMs,
    identicalGeometry: true,
  }),
);
