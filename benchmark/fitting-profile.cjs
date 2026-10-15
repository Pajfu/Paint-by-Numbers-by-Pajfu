// Fit phase only, on an existing private snapshot. No generation or gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto"),
  inspector = require("node:inspector"),
  A = require("../src/engine/contours/engine-contour-adapter.cjs"),
  M = require("../src/engine/contours/geometry-measure.cjs"),
  { names } = require("../scripts/contour-bundle.cjs");
const [input, key] = process.argv.slice(2);
if (!input || !/^[a-z0-9-]+$/.test(key || ""))
  throw Error("Usage: PRIVATE_SNAPSHOT OUTPUT_KEY");
const bytes = fs.readFileSync(input),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  graph = A.adapt(JSON.parse(bytes).snapshot),
  selected = graph.edges
    .filter((e) => !e.manual && !e.outer)
    .sort(
      (a, b) =>
        Number(b.from === b.to) - Number(a.from === a.to) ||
        M.length(b.raw) - M.length(a.raw) ||
        a.id - b.id,
    ),
  session = new inspector.Session(),
  post = (name) =>
    new Promise((resolve, reject) =>
      session.post(name, (e, r) => (e ? reject(e) : resolve(r))),
    );
(async () => {
  session.connect();
  await post("Profiler.enable");
  await post("Profiler.start");
  const freeBefore = os.freemem(),
    cpu = process.cpuUsage(),
    started = performance.now(),
    candidates = A.fitCandidates(
      { ...graph, edges: selected },
      {
        toleranceMm: 1.2,
        endpointWeight: 2,
        cornerWindowMm: 6,
        referenceCache: true,
      },
    ),
    ms = performance.now() - started,
    used = process.cpuUsage(cpu),
    freeAfter = os.freemem(),
    { profile } = await post("Profiler.stop");
  session.disconnect();
  const weights = new Map();
  profile.samples.forEach((id, i) =>
    weights.set(
      id,
      (weights.get(id) || 0) + Math.max(0, profile.timeDeltas[i]),
    ),
  );
  const frames = new Map(profile.nodes.map((n) => [n.id, n.callFrame]));
  const out = path.join(__dirname, "outputs", key);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "fit.cpuprofile"), JSON.stringify(profile));
  const report = {
    scope:
      "One profiled complete frozen fitting queue at 1.2 mm; CPU samples locate work, not a speed comparison. Profiles and candidate coordinates stay private.",
    inputHash: hash(bytes),
    selected: selected.length,
    candidateHash: hash(JSON.stringify(candidates)),
    ms,
    cpuMs: (used.user + used.system) / 1000,
    hostFreeMemory: { before: freeBefore, after: freeAfter },
    topExclusive: [...weights]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([id, w]) => ({
        function: frames.get(id).functionName || "anonymous",
        module: frames.get(id).url.split("/").at(-1),
        line: frames.get(id).lineNumber + 1,
        sampledMs: w / 1000,
      })),
    sourceHashes: Object.fromEntries(
      names.map((n) => [
        n,
        hash(
          fs.readFileSync(
            path.join(__dirname, "../src/engine/contours", n + ".cjs"),
          ),
        ),
      ]),
    ),
  };
  fs.writeFileSync(
    path.join(__dirname, key + "-results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
})().catch((e) => {
  console.error(e);
  try {
    session.disconnect();
  } catch {}
  process.exitCode = 1;
});
