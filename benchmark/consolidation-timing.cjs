const fs = require("node:fs"),
  path = require("node:path"),
  cp = require("node:child_process"),
  assert = require("node:assert/strict"),
  { createRequire } = require("node:module");
const root = path.resolve(__dirname, ".."),
  engineRequire = createRequire(path.join(root, "src/engine/paintability.js"));
function load(source) {
  const m = { exports: {} };
  new Function("require", "module", source)(engineRequire, m);
  return m.exports;
}
const before = load(
    cp.execFileSync("git", ["show", "8c143ee:src/engine/paintability.js"], {
      cwd: root,
      encoding: "utf8",
    }),
  ),
  after = load(
    fs.readFileSync(path.join(root, "src/engine/paintability.js"), "utf8"),
  );
const tests = fs.readFileSync(
  path.join(root, "tests/consolidation.test.cjs"),
  "utf8",
);
const { fixture, refresh, measure } = new Function(
  "require",
  tests.slice(0, tests.indexOf("test(")) + ";return {fixture,refresh,measure};",
)(createRequire(path.join(root, "tests/consolidation.test.cjs")));
const runs = [];
for (let i = 0; i < 9; i++) {
  const pair = {};
  for (const [name, Q] of i % 2
    ? [
        ["after", after],
        ["before", before],
      ]
    : [
        ["before", before],
        ["after", after],
      ]) {
    const r = fixture(),
      start = performance.now(),
      result = Q.consolidateRegions(r, measure, refresh);
    pair[name] = { ms: performance.now() - start, r, result };
  }
  assert.deepEqual(pair.before.r.cm, pair.after.r.cm);
  assert.deepEqual(pair.before.r.labels, pair.after.r.labels);
  assert.equal(pair.before.result.passes, pair.after.result.passes);
  assert.equal(
    pair.before.result.finalBlockers,
    pair.after.result.finalBlockers,
  );
  if (i >= 2)
    runs.push({
      beforeMs: pair.before.ms,
      afterMs: pair.after.ms,
      afterStages: pair.after.result.timings,
    });
}
const median = (a) => a.slice().sort((a, b) => a - b)[Math.floor(a.length / 2)];
const report = {
  baseline: "8c143ee",
  scope: "Synthetic multi-pass consolidation only, not whole photo generation",
  warmups: 2,
  runs,
  medianBeforeMs: median(runs.map((r) => r.beforeMs)),
  medianAfterMs: median(runs.map((r) => r.afterMs)),
  pixelsAndLabelsIdentical: true,
};
fs.writeFileSync(
  path.join(__dirname, "consolidation-timing-summary.json"),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify({ ...report, runs: undefined }));
