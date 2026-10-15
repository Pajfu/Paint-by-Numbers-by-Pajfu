// Statistical profile of the optimized guard only; frozen geometry stays local.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { Session } = require("node:inspector");
const A = require("./lib/engine-contour-adapter.cjs"),
  G = require("./lib/contour-graph.cjs");
const hash = (data) => crypto.createHash("sha256").update(data).digest("hex");
(async () => {
  const input = process.argv[2];
  const structureMode = process.argv.includes("--structure");
  const count = Number(
    process.argv.find((arg) => arg.startsWith("--count="))?.slice(8) || 128,
  );
  if (![128, 512].includes(count))
    throw Error("Profile count must be 128 or 512");
  if (!input) throw Error("Provide the private frozen full snapshot");
  const referenceReport = `${structureMode ? "contour-structure" : "contour-transaction-index"}-results-${count}.json`;
  const reference = require(`./${referenceReport}`),
    captured = fs.readFileSync(input),
    graph = A.adapt(JSON.parse(captured)),
    fitOptions = { toleranceMm: 0.6, endpointWeight: 2, cornerWindowMm: 6 };
  assert.equal(hash(captured), reference.capturedHash);
  const candidates = A.fitCandidates(
    {
      ...graph,
      edges: reference.selectedChains.map((id) =>
        graph.edges.find((e) => e.id === id),
      ),
    },
    fitOptions,
  );
  const session = new Session();
  session.connect();
  const post = (method) =>
    new Promise((resolve, reject) =>
      session.post(method, (err, result) =>
        err ? reject(err) : resolve(result),
      ),
    );
  await post("Profiler.enable");
  await post("Profiler.start");
  const timings = {},
    stats = {};
  const result = G.applyCandidates(graph, candidates, {
    transactionIndex: true,
    stats,
    timings,
    retryCandidate: A.retryFactory(graph, fitOptions),
  });
  const { profile } = await post("Profiler.stop");
  session.disconnect();
  assert.deepEqual(result.decisions, reference.decisions);
  assert.deepEqual(result.graph.faces, graph.faces);
  const raw = path.join(
    __dirname,
    `outputs/adaptive-contour/${structureMode ? "structure" : "transaction"}-${count}.cpuprofile`,
  );
  fs.writeFileSync(raw, JSON.stringify(profile));
  const nodes = new Map(profile.nodes.map((n) => [n.id, n])),
    parents = new Map();
  for (const n of profile.nodes)
    for (const id of n.children || []) parents.set(id, n.id);
  const source = (frame) => {
    const url = frame.url.replace(/\\/g, "/");
    for (const dir of ["benchmark", "tests"]) {
      const index = url.lastIndexOf(`/${dir}/`);
      if (index >= 0) return url.slice(index + 1);
    }
    return null;
  };
  const rows = new Map(),
    stageSampledMs = { candidate: 0, full: 0, other: 0 };
  for (let i = 0; i < profile.samples.length; i++) {
    const stack = [];
    for (let id = profile.samples[i]; id !== undefined; id = parents.get(id))
      stack.push(nodes.get(id));
    const functions = stack.map((n) => n.callFrame.functionName);
    const stage = functions.includes("validateInternal")
      ? functions.includes("validate")
        ? "full"
        : "candidate"
      : "other";
    const ms = profile.timeDeltas[i] / 1000;
    stageSampledMs[stage] += ms;
    if (stage !== "candidate") continue;
    const seen = new Set();
    for (const [j, n] of stack.entries()) {
      const file = source(n.callFrame);
      if (!file) continue;
      const label = {
        function: n.callFrame.functionName || "<anonymous>",
        source: file,
        line: n.callFrame.lineNumber + 1,
      };
      const key = JSON.stringify(label);
      if (!rows.has(key))
        rows.set(key, { ...label, exclusiveMs: 0, inclusiveMs: 0 });
      const row = rows.get(key);
      if (!j) row.exclusiveMs += ms;
      if (!seen.has(key)) row.inclusiveMs += ms;
      seen.add(key);
    }
  }
  const report = {
    scope: `One statistical profile of optimized validation of the same ${count} selected boundaries (${candidates.length} candidates), including full baseline/final and uncached retries. Fitting before profiling. Not a controlled timing comparison. Full vs candidate samples classified by validateInternal/validate stack; exclusive rows omit non-project/native/GC samples and inclusive totals overlap. Raw profile stays ignored/private.`,
    capturedHash: hash(captured),
    mode: structureMode
      ? "After private structure optimization"
      : "Current guard",
    sourceHashes: Object.fromEntries(
      [
        "contour-local-profile.cjs",
        ...Object.keys(reference.hashes).filter(
          (f) => f.startsWith("lib/") || f.endsWith("contour-contract.cjs"),
        ),
      ].map((f) => [f, hash(fs.readFileSync(path.join(__dirname, f)))]),
    ),
    referenceReport,
    outputGraphHash: hash(JSON.stringify(result.graph)),
    timings,
    stats,
    stageSampledMs,
    candidateExclusive: [...rows.values()]
      .sort((a, b) => b.exclusiveMs - a.exclusiveMs)
      .slice(0, 20),
    candidateInclusive: [...rows.values()]
      .sort((a, b) => b.inclusiveMs - a.inclusiveMs)
      .slice(0, 20),
    identicalDecisions: true,
    unchangedFacesAndLabels: true,
  };
  fs.writeFileSync(
    path.join(
      __dirname,
      `contour-${structureMode ? "structure" : "transaction"}-profile-summary${count === 128 ? "" : `-${count}`}.json`,
    ),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    JSON.stringify(
      { stageSampledMs, topExclusive: report.candidateExclusive.slice(0, 5) },
      null,
      2,
    ),
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
