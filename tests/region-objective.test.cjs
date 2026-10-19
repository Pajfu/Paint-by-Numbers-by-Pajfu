const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
test("Microfield cleanup uses source evidence when choosing a neighbour", () => {
  const W = 20,
    H = 20,
    pal = [90, 100, 110].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) }));
  for (const weakColor of [0, 2]) {
    const cm = new Uint8Array(W * H),
      sourceRGB = new Uint8Array(W * H * 3);
    for (let p = 0; p < cm.length; p++) {
      cm[p] = p % W < 10 ? 0 : 2;
      sourceRGB.fill(cm[p] === weakColor ? 100 : 200, p * 3, p * 3 + 3);
    }
    const seed = 10 * W + 10;
    cm[seed] = 1;
    sourceRGB.fill(100, seed * 3, seed * 3 + 3);
    P.microfieldCleanup(cm, W, H, pal, {
      px: 20,
      sourceRGB,
      resolveHardMicrofields: true,
    });
    assert.equal(cm[seed], weakColor);
  }
});
test("Shared evaluator rejects optional loss-budget violations without bypassing semantic/manual locks", () => {
  const candidate = {
    blockingBefore: [],
    blockingAfter: [],
    advisoryCleanup: true,
    geometryGain: 1,
    featurePreserved: true,
    sourceEvidence: {
      available: true,
      meanErrorDelta: 1,
      removedBoundaryMean: 2,
    },
    sourceLimits: {
      maxMeanLoss: 1,
      maxBoundaryMean: 2,
      totalLoss: 3,
      maxTotalLoss: 3,
    },
  };
  assert.equal(P.evaluateRegionChange(candidate).admissible, true);
  for (const extra of [
    { manualConflict: true },
    { featurePreserved: false },
    { sourceEvidence: { available: false } },
    { sourceLimits: { ...candidate.sourceLimits, maxMeanLoss: 0.9 } },
    { sourceLimits: { ...candidate.sourceLimits, maxBoundaryMean: 1.9 } },
    { sourceLimits: { ...candidate.sourceLimits, maxTotalLoss: 2.9 } },
  ])
    assert.equal(
      P.evaluateRegionChange({ ...candidate, ...extra }).admissible,
      false,
    );
  assert.equal(
    P.evaluateRegionChange({
      ...candidate,
      advisoryCleanup: false,
      geometryGain: 0,
    }).admissible,
    false,
  );
});
test("Identical paint maps distinguish a weak source boundary from a strong one", () => {
  const cm = Uint8Array.from([0, 1, 2, 0, 1, 2, 0, 1, 2]),
    pal = [90, 100, 110].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) }));
  const sourceRGB = new Uint8Array(27);
  for (let p = 0; p < 9; p++)
    sourceRGB.fill(p % 3 === 2 ? 200 : 100, p * 3, p * 3 + 3);
  const r = { cm, pal, sourceRGB, W: 3, H: 3 },
    pixels = [1, 4, 7];
  const weak = P.regionSourceEvidence(r, pixels, 0),
    strong = P.regionSourceEvidence(r, pixels, 2);
  assert.equal(weak.removedBoundaryCount, 3);
  assert.equal(weak.removedBoundaryMean, 0);
  assert.ok(strong.removedBoundaryMean > 30);
  const base = {
    blockingBefore: ["unresolvedLabel"],
    blockingAfter: [],
    manualConflict: false,
    featurePreserved: true,
    requireResolvedUnion: true,
  };
  assert.ok(
    P.evaluateRegionChange({ ...base, sourceEvidence: weak }).score <
      P.evaluateRegionChange({ ...base, sourceEvidence: strong }).score,
  );
  assert.equal(
    P.evaluateRegionChange({
      ...base,
      sourceEvidence: weak,
      manualConflict: true,
    }).admissible,
    false,
  );
  assert.equal(
    P.evaluateRegionChange({ ...base, blockingAfter: ["unresolvedLabel"] })
      .admissible,
    false,
  );
  assert.equal(
    P.evaluateRegionChange({ ...base, warningPenalty: 100 }).admissible,
    true,
    "Warnings influence ranking, not mandatory rejection",
  );
  assert.deepEqual(Array.from(cm), [0, 1, 2, 0, 1, 2, 0, 1, 2]);
});
test("Source fidelity is measured against original RGB rather than quantized colors", () => {
  const r = {
    cm: Uint8Array.of(0),
    W: 1,
    H: 1,
    pal: [50, 100].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
    sourceRGB: Uint8Array.of(100, 100, 100),
  };
  const e = P.regionSourceEvidence(r, [0], 1);
  assert.ok(e.meanErrorDelta < 0);
  assert.equal(e.removedBoundaryCount, 0);
  assert.equal(
    P.regionSourceEvidence({ ...r, sourceRGB: null }, [0], 1).available,
    false,
  );
  assert.throws(
    () => P.regionSourceEvidence({ ...r, sourceRGB: Uint8Array.of(2) }, [0], 1),
    /dimensions/,
  );
});
test("Engine retains an independent prepared RGB plane for later region decisions", () => {
  const data = Uint8Array.from([
    30, 40, 50, 255, 60, 70, 80, 255, 90, 100, 110, 255, 120, 130, 140, 255,
  ]);
  const r = P.process(data, 2, 2, {
    px: 20,
    colors: 2,
    minFacetPixels: 0,
    maxFacets: 100000,
    microfieldCleanup: false,
  });
  assert.deepEqual(
    Array.from(r.sourceRGB),
    [30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140],
  );
  data.fill(0);
  assert.equal(r.sourceRGB[0], 30);
});
test("Project source RGB round-trips losslessly and legacy projects remain readable", () => {
  const fs = require("node:fs"),
    vm = require("node:vm"),
    code = fs.readFileSync(require.resolve("../src/app/project.js"), "utf8");
  const context = {
    btoa,
    atob,
    Uint8Array,
    performance,
    ExportProvenance: require("../src/export/provenance.js"),
    SZ: { test: true },
    validatePalette: (p) => p,
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(require.resolve("../src/detection/evidence.js"), "utf8"),
    context,
  );
  for (const [start, end] of [
    ["function resultData(", "function projectData("],
    ["function decodeResult(", "async function openProject("],
  ])
    vm.runInContext(
      code.slice(code.indexOf(start), code.indexOf(end)),
      context,
    );
  const r = {
    W: 2,
    H: 1,
    px: 10,
    size: "test",
    pal: [{ c: [0, 0, 0] }],
    cm: Uint8Array.of(0, 0),
    sourceRGB: Uint8Array.of(0, 1, 2, 253, 254, 255),
  };
  const saved = context.resultData(r),
    loaded = context.decodeResult(saved);
  assert.deepEqual(Array.from(loaded.sourceRGB), Array.from(r.sourceRGB));
  const legacy = context.resultData({ ...r, sourceRGB: null });
  assert.equal(context.decodeResult(legacy).sourceRGB, undefined);
  assert.throws(
    () =>
      context.decodeResult({ ...context.resultData(r), sourceRGB64: "bad" }),
    /źródłowy/,
  );
});
