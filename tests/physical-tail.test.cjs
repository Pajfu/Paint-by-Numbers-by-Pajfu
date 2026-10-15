const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
function fixture(px, kind = "tail", large = false) {
  const W = Math.round(((large ? 100 : 28) * px) / 10),
    H = Math.round(((large ? 80 : 16) * px) / 10),
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const xx = ((x + 0.5) * 10) / px,
        yy = ((y + 0.5) * 10) / px;
      const core = xx >= 2 && xx < 10 && yy >= 4 && yy < 12;
      const thin =
        xx >= (kind === "strip" ? 2 : 10) && xx < 20 && yy >= 8 && yy < 8.8;
      const other =
        kind === "neck" && xx >= 18 && xx < 26 && yy >= 4 && yy < 12;
      cm[y * W + x] = (kind !== "strip" && core) || thin || other ? 1 : 0;
    }
  return {
    W,
    H,
    cm,
    px,
    brushMm: 2,
    minFontPt: 4.5,
    num: { 0: 1, 1: 2 },
    pal: [180, 186].map((v) => ({ c: [v, v, v], l: P.lab([v, v, v]) })),
  };
}
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H, r.pri);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    (s, f) => ({ width: f * 0.6 * s.length, height: f }),
    {},
    4.5,
  );
  r.quality = P.quality(r.a, r.labels, r.px, r.brushMm);
  return r.a.fields.find((f) => f.color === 1).id;
}
test("A terminal tail, a two-core neck and a thin strip are different advisory physical shapes", () => {
  for (const px of [10, 16, 20, 40])
    for (const kind of ["tail", "neck", "strip"]) {
      const r = fixture(px, kind),
        id = refresh(r),
        f = r.quality.fields[id],
        d = Q.diagnose(r);
      assert.equal(f.terminalTail, kind === "tail", `${px} ${kind}`);
      assert.equal(f.narrowNeck, kind === "neck", `${px} ${kind}`);
      assert.equal(f.longThinStrip, kind === "strip", `${px} ${kind}`);
      assert(!d.fields[id].blocking.includes("terminalTail"));
      const patch = P.terminalTailPatch(
        r.a,
        px,
        r.brushMm,
        id,
        r.quality.brushSamplingScale,
      );
      if (kind === "tail") {
        assert(patch.size > 0);
        assert(patch.size < r.a.fields[id].area / 4);
        assert(
          [...patch].every(
            (p) => r.cm[p] === 1 && (((p % r.W) + 0.5) * 10) / px > 11,
          ),
        );
      } else if (kind === "strip")
        assert.equal(patch.size, 0, "No broad core means no tail proposal");
    }
});
test("A physical tail repair improves brush access, keeps labels and cannot change a manual component", () => {
  const r = fixture(20, "tail", true);
  refresh(r);
  r.originalCM = r.cm.slice();
  r.sourceRGB = new Uint8Array(r.cm.length * 3);
  for (let p = 0; p < r.cm.length; p++)
    r.sourceRGB.set(r.pal[r.cm[p]].c, p * 3);
  const step = Q.repairTip(
    r,
    refresh,
    {},
    { physicalOnly: true, maxTrials: 3 },
  );
  assert.equal(step.accepted.length, 1);
  assert.equal(step.accepted[0].operation, "physical-tail");
  refresh(r);
  assert.equal(r.quality.unresolvedLabels, 0);
  assert.equal(Q.microfieldMetrics(r).remainingHardMicrofields, 0);
  const locked = fixture(20, "tail", true);
  refresh(locked);
  locked.protect = new Uint8Array(locked.cm.length);
  const id = locked.a.fields.find((f) => f.color === 1).id;
  locked.protect[locked.a.pos[id]] = 1;
  const before = locked.cm.slice();
  assert.equal(
    Q.repairTip(locked, refresh, {}, { physicalOnly: true }).accepted.length,
    0,
  );
  assert.deepEqual(locked.cm, before);
});
