const P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const W = 1024,
  H = 1024,
  cm = new Uint8Array(W * H),
  r = { W, H, cm, px: 20, brushMm: 1 };
for (let y = 120; y < 180; y++)
  for (let x = 100; x < 250; x++)
    if (x < 150 || x >= 200 || y === 150) cm[y * W + x] = 1;
for (let x = 80; x < 100; x++) cm[140 * W + x] = 1;
r.a = P.facets(cm, W, H);
const id = r.a.fields.find((f) => f.color === 1).id;
const hash = (v) =>
  crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex");
let expected;
function run(full) {
  const t = performance.now();
  const a = Q.neckPath(r, id, { fullGrid: full }),
    b = Q.terminalTails(r, id, { fullScan: full }),
    digest = hash([a, [...b], b.seeds]);
  if (expected && expected !== digest)
    throw Error("Topology result differs from full reference");
  expected = digest;
  return { fullGrid: full, ms: performance.now() - t, hash: digest };
}
run(false);
run(true);
const samples = [];
for (const full of [true, false, false, true]) {
  let total = 0;
  for (let i = 0; i < 20; i++) total += run(full).ms;
  samples.push({ fullGrid: full, meanMs: total / 20 });
}
const mean = (full) =>
  samples.filter((s) => s.fullGrid === full).reduce((s, v) => s + v.meanMs, 0) /
  2;
const result = {
  scope:
    "Synthetic 1024-square map; translated two-lobe neck and terminal tail. Exact same path/seed diagnostics. Two alternating 20-run pairs after warmup. Local topology queries only, not whole generation or repair ranking.",
  identicalResults: true,
  hash: expected,
  samples,
  meanMs: { fullGrid: mean(true), local: mean(false) },
  sourceHashes: Object.fromEntries(
    [
      "src/engine/paintability.js",
      "src/engine/core.js",
      "benchmark/local-topology-probe.cjs",
    ].map((f) => [
      f,
      crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"),
    ]),
  ),
};
fs.writeFileSync(
  "benchmark/local-topology-results.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result.meanMs));
