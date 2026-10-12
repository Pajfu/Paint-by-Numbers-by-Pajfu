const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
function api() {
  const c = vm.createContext({ performance });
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
