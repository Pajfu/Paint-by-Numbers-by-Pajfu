// Frozen CPU/wall diagnosis. Private snapshots/profiles never enter Git.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  inspector = require("node:inspector"),
  C = require("../src/engine/contours/controller.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  args = process.argv.slice(2),
  input =
    args.find((a) => !a.startsWith("--")) ||
    "benchmark/outputs/vector-brush/45x65-private.json",
  bytes = fs.readFileSync(input),
  snapshot = JSON.parse(bytes).snapshot,
  session = new inspector.Session(),
  post = (name) =>
    new Promise((resolve, reject) =>
      session.post(name, (e, r) => (e ? reject(e) : resolve(r))),
    );
(async () => {
  if (args.includes("--profile")) {
    session.connect();
    await post("Profiler.enable");
    await post("Profiler.start");
  }
  const checkpoints = [],
    start = performance.now(),
    beganCpu = process.cpuUsage();
  let previousTime = start,
    previousCpu = beganCpu;
  const result = C.run(snapshot, { toleranceMm: 1.2 }, (stage) => {
    const now = performance.now(),
      cpu = process.cpuUsage(),
      record = {
        stage,
        wallMs: now - previousTime,
        cpuMs:
          (cpu.user + cpu.system - previousCpu.user - previousCpu.system) /
          1000,
      };
    checkpoints.push(record);
    previousTime = now;
    previousCpu = cpu;
    console.log(JSON.stringify(record));
  });
  const wallMs = performance.now() - start,
    cpu = process.cpuUsage(beganCpu);
  let profileEvidence = null;
  if (args.includes("--profile")) {
    const { profile } = await post("Profiler.stop");
    session.disconnect();
    fs.mkdirSync("benchmark/outputs/runtime", { recursive: true });
    fs.writeFileSync(
      "benchmark/outputs/runtime/current.cpuprofile",
      JSON.stringify(profile),
    );
    const frames = new Map(profile.nodes.map((n) => [n.id, n.callFrame])),
      weights = new Map();
    profile.samples.forEach((id, i) =>
      weights.set(
        id,
        (weights.get(id) || 0) + Math.max(0, profile.timeDeltas[i]),
      ),
    );
    profileEvidence = {
      maxSampleGapMs:
        profile.timeDeltas.reduce((a, b) => Math.max(a, b), 0) / 1000,
      negativeSampleDeltas: profile.timeDeltas.filter((v) => v < 0).length,
      topExclusive: [...weights]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([id, v]) => ({
          function: frames.get(id).functionName || "anonymous",
          module: frames.get(id).url.split("/").at(-1),
          line: frames.get(id).lineNumber + 1,
          sampledMs: v / 1000,
        })),
    };
  }
  const report = {
    scope:
      "One frozen controller run, no re-detection or whole app timing. CPU can exceed wall because of background GC/compiler work. Checkpoints attribute the preceding interval. A successful run does not explain a historical non-reproduced outlier. Profiles stay private.",
    inputHash: hash(bytes),
    wallMs,
    cpuMs: (cpu.user + cpu.system) / 1000,
    geometryHash: hash(JSON.stringify(result.geometry)),
    timings: result.report.timings,
    checkpoints,
    profileEvidence,
    sourceHashes: Object.fromEntries(
      names.map((n) => [
        n,
        hash(fs.readFileSync(path.join("src/engine/contours", n + ".cjs"))),
      ]),
    ),
  };
  fs.writeFileSync(
    "benchmark/contour-runtime-results.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify({ wallMs, cpuMs: report.cpuMs }));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
  try {
    session.disconnect();
  } catch {}
});
