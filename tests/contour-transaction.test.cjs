const test = require("node:test"),
  assert = require("node:assert/strict");
const G = require("../benchmark/lib/contour-graph.cjs"),
  { grid } = require("./fixtures/contour-grid.cjs");

function freeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  for (const v of Object.values(value)) freeze(v, seen);
  return Object.freeze(value);
}
function curve(edge, bulge) {
  const e = structuredClone(edge),
    [a, b] = e.segments[0].points;
  e.segments[0] = {
    type: "C",
    points: [a, [a[0] + 2, a[1] + bulge], [a[0] + 4, a[1] + bulge], b],
  };
  return e;
}
function scenario() {
  const base = grid(3);
  base.edges[0].manual = true;
  base.edges[2].seamMovable = true;
  base.edges[1].raw = [
    [10, 0],
    [16, 0],
  ];
  base.metadata = { notes: ["untouched"] };
  const safe = curve(base.edges[1], -0.2),
    retried = curve(base.edges[1], -0.35);
  const bad = structuredClone(safe);
  bad.segments[0].points[0][0] += 0.01;
  const rotated = structuredClone(base.edges[2]);
  rotated.segments = [
    ...rotated.segments.slice(2),
    ...rotated.segments.slice(0, 2),
  ];
  rotated.seamPoint = rotated.segments[0].points[0];
  const badSeam = { ...structuredClone(rotated), seamPoint: [100, 100] };
  const candidates = [safe, bad, rotated, badSeam, curve(base.edges[0], -0.2)];
  const calls = [];
  const retryCandidate = (original, attempt) => {
    calls.push([original.id, attempt]);
    if (original !== bad) return null;
    return attempt === 1 ? bad : retried;
  };
  return { base, candidates, retryCandidate, calls, retried, rotated };
}

test("Local transactions match full copies across retries, manual rejection and moved seam rollback", () => {
  const s = scenario(),
    original = structuredClone(s.base),
    candidates = structuredClone(s.candidates);
  freeze(s.base);
  freeze(s.candidates);
  freeze(s.retried);
  const timings = {};
  const local = G.applyCandidates(s.base, s.candidates, {
    retryCandidate: s.retryCandidate,
    timings,
  });
  const calls = [...s.calls];
  s.calls.length = 0;
  const full = G.applyCandidates(s.base, s.candidates, {
    candidateCopy: "full",
    retryCandidate: s.retryCandidate,
  });
  assert.deepEqual(local, full);
  assert.deepEqual(s.calls, calls);
  assert.deepEqual(
    local.decisions.map((d) => d.ok),
    [true, true, true, false, false],
  );
  assert.equal(local.decisions[1].acceptedAttempt, 2);
  assert.equal(local.decisions[4].reason, "manual");
  assert.deepEqual(local.graph.edges[1].segments, s.retried.segments);
  assert.deepEqual(local.graph.nodes[2].point, s.rotated.seamPoint);
  assert.deepEqual(s.base, original);
  assert.deepEqual(s.candidates, candidates);
  assert.equal(G.validate(local.graph, s.base).ok, true);
  for (const key of [
    "initialCopyMs",
    "candidateCopyMs",
    "baselineMs",
    "candidateValidationMs",
    "finalMs",
  ])
    assert.ok(Number.isFinite(timings[key]) && timings[key] >= 0);
});

test("Returned graph is detached from every caller input, including unchanged faces, metadata and raw chains", () => {
  const s = scenario(),
    before = structuredClone(s.base),
    candidateBefore = structuredClone(s.candidates);
  const out = G.applyCandidates(s.base, s.candidates, {
    retryCandidate: s.retryCandidate,
  });
  out.graph.edges[1].segments[0].points[1][0] += 99;
  out.graph.edges[1].raw[0][0] += 99;
  out.graph.edges[0].manual = false;
  out.graph.edges[0].segments[0].points[0][0] += 99;
  out.graph.nodes[0].point[0] += 99;
  out.graph.faces[0].rings[0][0].id = 99;
  out.graph.faces[0].labels[0].polygon[0][0] += 99;
  out.graph.metadata.notes.push("mutated output");
  assert.deepEqual(s.base, before);
  assert.deepEqual(s.candidates, candidateBefore);
  const fresh = G.applyCandidates(s.base, [], {}),
    freshBefore = structuredClone(fresh.graph);
  s.base.faces[0].labels[0].polygon[0][0] += 99;
  s.base.edges[0].segments[0].points[0][0] += 99;
  s.base.metadata.notes.push("mutated input");
  assert.deepEqual(fresh.graph, freshBefore);
});

test("Accepted candidate geometry cannot alias caller-owned retry geometry", () => {
  const s = scenario();
  const out = G.applyCandidates(s.base, s.candidates, {
    retryCandidate: s.retryCandidate,
  });
  const before = structuredClone(out.graph);
  s.retried.segments[0].points[1][0] += 99;
  s.rotated.seamPoint[0] += 99;
  assert.deepEqual(out.graph, before);
  assert.throws(
    () => G.applyCandidates(grid(1), [], { candidateCopy: "unknown" }),
    /Invalid candidate copy mode/,
  );
  assert.throws(
    () => G.applyCandidates(grid(1), [{ id: "unknown", segments: [] }]),
    /Unknown candidate edge/,
  );
});
