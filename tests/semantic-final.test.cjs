const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function api() {
  const c = vm.createContext({
    performance,
    PBN: require("../src/engine/core.js"),
  });
  vm.runInContext(
    fs.readFileSync(
      path.resolve(__dirname, "../src/detection/evidence.js"),
      "utf8",
    ) +
      ";globalThis.api = { createSemanticEvidence, decodeSemanticEvidence, refreshSemanticWarnings };",
    c,
  );
  return c.api;
}
function fixture() {
  const W = 20,
    H = 20,
    parts = new Uint16Array(W * H).fill(1),
    eye = {
      visible: true,
      iris: { visible: true },
      confidence: 0.9,
      width: 12,
      bbox: { x: 2, y: 2, width: 12, height: 4 },
    },
    det = { parts, faces: [{ leftEye: eye }] },
    cm = new Uint8Array(W * H);
  cm.fill(1, 42, 48);
  return {
    W,
    H,
    det,
    cm,
    pal: [{ c: [0, 0, 0] }, { c: [255, 255, 255] }],
    protect: new Uint8Array(W * H).fill(1),
  };
}
test("Final eye warnings follow later removal/restoration and palette edits, never changing protected map", () => {
  const A = api(),
    r = fixture();
  r.semanticEvidence = A.createSemanticEvidence(r.det, null, r.W, r.H);
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 0);
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticQA.cacheHit, true);
  r.cm.fill(0);
  const before = r.cm.slice(),
    locked = r.protect.slice();
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 1);
  assert.equal(r.semanticQA.cacheHit, false);
  assert.deepEqual(r.cm, before);
  assert.deepEqual(r.protect, locked);
  r.cm.fill(1, 42, 48);
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 0);
  r.pal[1].c = [0, 0, 0];
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 1);
});
test("Compact evidence roundtrip recalculates final map, drops old warnings without evidence", () => {
  const A = api(),
    r = fixture();
  const e = A.createSemanticEvidence(r.det, null, r.W, r.H);
  r.semanticEvidence = A.decodeSemanticEvidence(
    JSON.parse(JSON.stringify(e)),
    r.W,
    r.H,
  );
  r.cm.fill(0);
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 1);
  delete r.semanticEvidence;
  r.semanticWarnings = ["obsolete"];
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 0);
  assert.equal(r.semanticQA.status, "noEvidence");
});
test("Uncertain/occluded eye is not reported as missing; dimensions and sparse evidence are bounded", () => {
  const A = api(),
    r = fixture();
  r.det.faces[0].leftEye.confidence = 0.2;
  const e = A.createSemanticEvidence(r.det, null, r.W, r.H);
  assert.equal(e.regions.length, 0);
  assert.throws(() => A.decodeSemanticEvidence({ ...e, W: 21 }, r.W, r.H));
  assert.throws(() =>
    A.decodeSemanticEvidence(
      {
        ...e,
        regions: [{ face: 1, name: "lewe", pixels: Array(21).fill(-1) }],
      },
      r.W,
      r.H,
    ),
  );
  assert.throws(() =>
    A.decodeSemanticEvidence(
      { ...e, regions: [{ face: 1, name: "lewe", pixels: Array(21).fill(4) }] },
      r.W,
      r.H,
    ),
  );
});
test("Measured pupil/iris/sclera contrast survives roundtrip and detects an anatomical loss with multiple colors remaining", () => {
  const A = api(),
    r = fixture(),
    data = new Uint8ClampedArray(r.W * r.H * 4),
    f = r.det.faces[0];
  const fg = [42, 43, 44, 45],
    iris = [62, 63, 64, 65],
    sclera = [82, 83, 84, 85];
  data.fill(255);
  f.featurePixels = [...fg, ...iris, ...sclera];
  f.featureBits = Uint16Array.from([
    ...fg.map(() => 17),
    ...iris.map(() => 5),
    ...sclera.map(() => 1),
  ]);
  f.leftEye.pupil = { detected: true };
  for (const [ids, v] of [
    [fg, 20],
    [iris, 100],
    [sclera, 240],
  ])
    for (const p of ids) data.set([v, v, v, 255], p * 4);
  r.semanticEvidence = A.createSemanticEvidence(r.det, null, r.W, r.H, data);
  assert.equal(r.semanticEvidence.features.length, 2);
  r.semanticEvidence = A.decodeSemanticEvidence(
    JSON.parse(JSON.stringify(r.semanticEvidence)),
    r.W,
    r.H,
  );
  r.pal = [20, 100, 240].map((v) => ({ c: [v, v, v] }));
  r.cm.fill(2);
  for (const p of iris) r.cm[p] = 1;
  for (const p of fg) r.cm[p] = 0;
  A.refreshSemanticWarnings(r);
  assert.equal(r.semanticWarnings.length, 0);
  for (const p of fg) r.cm[p] = 1;
  A.refreshSemanticWarnings(r);
  assert(r.semanticWarnings.some((w) => w.includes("źrenica")));
  assert.equal(new Set(r.cm).size, 2, "Whole eye still contains two colors");
  const bad = JSON.parse(JSON.stringify(r.semanticEvidence));
  bad.features[0].background = bad.features[0].foreground.slice();
  assert.throws(() => A.decodeSemanticEvidence(bad, r.W, r.H), /Nakładające/);
});
test("Animal contrast requires a measured head and human evidence remains independently scoped", () => {
  const A = api(),
    W = 20,
    H = 20,
    data = new Uint8ClampedArray(W * H * 4).fill(255),
    mask = new Uint16Array(W * H);
  for (const p of [105, 106, 125, 126]) {
    mask[p] = 4;
    data.set([20, 20, 20, 255], p * 4);
  }
  const animal = {
    mask,
    animals: [
      {
        bbox: { x: 2, y: 2, w: 12, h: 12 },
        confidence: 0.9,
        head: { detected: true },
      },
    ],
  };
  const e = A.createSemanticEvidence(null, animal, W, H, data);
  assert.equal(e.features.length, 1);
  assert(e.available);
  const r = {
    cm: new Uint8Array(W * H),
    pal: [{ c: [255, 255, 255] }],
    semanticEvidence: e,
  };
  A.refreshSemanticWarnings(r);
  assert(r.semanticWarnings.some((w) => w.startsWith("Zwierzę")));
  animal.animals[0].head.detected = false;
  assert.equal(
    A.createSemanticEvidence(null, animal, W, H, data).features.length,
    0,
  );
});
