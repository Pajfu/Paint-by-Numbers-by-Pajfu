const test = require("node:test"),
  assert = require("node:assert/strict"),
  S = require("../src/detection/face-search.js");
const W = 1000,
  H = 700,
  oval = [10, 152, 234, 454];
function mesh(x = 0.5, y = 0.5, w = 0.1, h = 0.14) {
  const L = Array.from({ length: 478 }, () => ({ x, y, z: 0.01 }));
  L[10].y = y - h / 2;
  L[152].y = y + h / 2;
  L[234].x = x - w / 2;
  L[454].x = x + w / 2;
  L[33] = { x: x - w * 0.25, y: y - h * 0.15, z: 0 };
  L[263] = { x: x + w * 0.25, y: y - h * 0.15, z: 0 };
  L[13].y = y + h * 0.2;
  return L;
}
function local(L, r) {
  return L.map((p) => ({
    ...p,
    x: (p.x * W - r.x) / r.w,
    y: (p.y * H - r.y) / r.h,
    z: (p.z * W) / r.w,
  }));
}
test("Two search scales have bounded integer ROIs with complete image coverage", () => {
  for (const [w, h] of [
    [1024, 709],
    [500, 800],
    [1024, 1],
  ]) {
    const p = S.plan(w, h);
    assert.equal(p.length, 25);
    for (const r of p) {
      assert(Number.isInteger(r.x) && Number.isInteger(r.y));
      assert(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h);
    }
    assert.equal(p.at(-1).x + p.at(-1).w, w);
    assert.equal(p.at(-1).y + p.at(-1).h, h);
  }
});
test("Pet conflict filtering requires strong containment and keeps people-supported or weakly detected cases", () => {
  const f = [
      { box: { x: 20, y: 20, w: 20, h: 20 } },
      { box: { x: 60, y: 10, w: 20, h: 20 } },
    ],
    a = {
      animals: [
        { type: "dog", confidence: 0.7, bbox: { x: 0, y: 0, w: 50, h: 60 } },
      ],
      people: [],
    };
  assert.deepEqual(S.petConflicts(f, a), [0]);
  a.people = [{ x: 10, y: 10, w: 35, h: 60 }];
  assert.deepEqual(S.petConflicts(f, a), []);
  a.people = [];
  a.animals[0].confidence = 0.4;
  assert.deepEqual(S.petConflicts(f, a), []);
  a.animals[0].confidence = 0.7;
  a.animals[0].bbox.w = 30;
  assert.deepEqual(S.petConflicts(f, a), []);
});
test("ROI landmarks map back exactly to the complete image including depth scale", () => {
  const L = mesh(),
    r = S.plan(W, H)[4],
    mapped = S.project(local(L, r), r, W, H);
  for (let i = 0; i < L.length; i++)
    for (const k of ["x", "y", "z"])
      assert(Math.abs(mapped[i][k] - L[i][k]) < 1e-12);
  assert.equal(S.project(L.slice(0, 477), r, W, H), null);
  L[44].x = NaN;
  assert.equal(S.project(L, r, W, H), null);
});
test("Dominant portrait keeps the exact original mesh and skips all crop inference", async () => {
  const L = mesh(0.5, 0.5, 0.6, 0.7);
  let calls = 0;
  const r = await S.search({
    W,
    H,
    oval,
    detect: () => {
      calls++;
      return [L];
    },
  });
  assert.equal(calls, 1);
  assert(r.stats.skippedPortrait);
  assert.deepEqual(r.landmarks, [L]);
});
test("Overlapping repeated detections form one supported face without averaging its features", async () => {
  const L = mesh(0.47, 0.49);
  const r = await S.search({
    W,
    H,
    oval,
    detect: (r) => (r.id ? [local(L, r), local(L, r)] : []),
  });
  assert.equal(r.landmarks.length, 1);
  assert.equal(r.stats.calls, 26);
  assert(r.stats.duplicateHits > 0);
  assert.deepEqual(
    r.landmarks[0],
    S.project(local(L, S.plan(W, H)[4]), S.plan(W, H)[4], W, H),
  );
});
test("Duplicate detections within one crop do not count as independent confirmation", async () => {
  const L = mesh(0.2, 0.2);
  const r = await S.search({
    W,
    H,
    oval,
    detect: (r) => (r.id === 1 ? [local(L, r), local(L, r)] : []),
  });
  assert.equal(r.landmarks.length, 0);
  assert.equal(r.stats.unconfirmed, 1);
});
test("A cut-off internal ROI cannot create a confirmed partial face", async () => {
  const L = mesh(0.49, 0.2, 0.2, 0.14);
  const r = await S.search({
    W,
    H,
    oval,
    detect: (r) => ([1, 4].includes(r.id) ? [local(L, r)] : []),
  });
  assert.equal(r.landmarks.length, 0);
  assert(r.stats.cropRejected > 0);
});
test("Nearby people stay distinct and valid global faces survive partial crop failure", async () => {
  const a = mesh(0.2, 0.3),
    b = mesh(0.34, 0.3);
  const r = await S.search({
    W,
    H,
    oval,
    detect: (roi) => {
      if (roi.id) throw Error("model interrupted");
      return [a, b];
    },
  });
  assert.deepEqual(r.landmarks, [a, b]);
  assert.equal(r.stats.errors.length, 1);
});
test("Cancellation before or between crops stops inference and never returns a partial result", async () => {
  let calls = 0,
    cancel = false;
  await assert.rejects(
    S.search({
      W,
      H,
      oval,
      detect: () => {
        calls++;
        return [];
      },
      yieldControl: async () => {
        cancel = true;
      },
      check: () => {
        if (cancel) throw Error("cancelled");
      },
    }),
    /cancelled/,
  );
  assert.equal(calls, 1);
  await assert.rejects(
    S.search({
      W,
      H,
      oval,
      detect: () => {
        calls++;
        return [];
      },
      check: () => {
        throw Error("cancelled");
      },
    }),
  );
  assert.equal(calls, 1);
});
