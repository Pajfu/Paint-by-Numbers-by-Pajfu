// Controlled complete fitting queue on a private frozen snapshot. No generation
// or image export; only hashes and timings may be committed.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const { names } = require("../scripts/contour-bundle.cjs");
const dir = path.resolve(__dirname, "../src/engine/contours"),
  M = require(dir + "/geometry-measure.cjs"),
  native = M.boundaryDistance;
const digest = (v) =>
  crypto
    .createHash("sha256")
    .update(typeof v === "string" ? v : JSON.stringify(v))
    .digest("hex");
const input = fs.readFileSync(process.argv[2] || ""),
  { snapshot } = JSON.parse(input);
const baseline = require(dir + "/engine-contour-adapter.cjs").adapt(snapshot);
const selected = baseline.edges
  .filter((e) => !e.manual && !e.outer)
  .sort(
    (a, b) =>
      Number(b.from === b.to) - Number(a.from === a.to) ||
      M.length(b.raw) - M.length(a.raw) ||
      a.id - b.id,
  );
let referenceHash,
  calls = 0;
function adapter(spatial) {
  M.boundaryDistance = (a, b, s, o) => {
    calls++;
    return native(a, b, s, { ...o, spatial });
  };
  for (const name of names.filter((n) => n !== "geometry-measure"))
    delete require.cache[require.resolve(dir + "/" + name + ".cjs")];
  return require(dir + "/engine-contour-adapter.cjs");
}
function run(spatial, edges) {
  const A = adapter(spatial);
  calls = 0;
  const cpu = process.cpuUsage(),
    t = performance.now();
  const candidates = A.fitCandidates(
    { ...baseline, edges },
    { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 },
  );
  const wallMs = performance.now() - t,
    used = process.cpuUsage(cpu);
  return {
    method: spatial ? "indexed" : "linear",
    wallMs,
    cpuMs: (used.user + used.system) / 1000,
    measurementCalls: calls,
    candidates: candidates.length,
    hash: digest(candidates),
  };
}
try {
  console.log("Warmup of both measurement paths");
  for (const mode of [false, true]) run(mode, selected.slice(0, 100));
  const runs = [];
  for (const mode of [false, true, true, false]) {
    const r = run(mode, selected);
    if (!referenceHash) referenceHash = r.hash;
    assert.equal(
      r.hash,
      referenceHash,
      "Full candidate geometry/bounds/anchors/metadata must be byte identical",
    );
    runs.push(r);
    console.log(JSON.stringify(r));
  }
  const mean = (method, key) =>
    runs.filter((r) => r.method === method).reduce((s, r) => s + r[key], 0) / 2;
  const report = {
    scope:
      "Same full frozen fitting queue, two alternating pairs after both warmups. Exact original linear projection arithmetic vs conservative nearest-segment search. Same samples, physical bounds, curve selection, metadata and candidate order. Fit only; not whole generator or geometry guard speed.",
    inputHash: digest(input.toString()),
    selected: selected.length,
    identicalCandidates: true,
    runs,
    meanWallMs: {
      linear: mean("linear", "wallMs"),
      indexed: mean("indexed", "wallMs"),
    },
    meanCpuMs: {
      linear: mean("linear", "cpuMs"),
      indexed: mean("indexed", "cpuMs"),
    },
    sourceHashes: Object.fromEntries(
      names.map((n) => [
        n,
        digest(fs.readFileSync(dir + "/" + n + ".cjs", "utf8")),
      ]),
    ),
  };
  fs.writeFileSync(
    path.resolve(__dirname, "contour-fit-results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report.meanWallMs));
} finally {
  M.boundaryDistance = native;
}
