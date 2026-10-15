const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const result = await p.evaluate(async () => {
      function fixture(manual = false) {
        const W = 200,
          H = 160,
          cm = new Uint8Array(W * H),
          protect = new Uint8Array(W * H);
        for (let y = 8; y < 24; y++)
          for (let x = 4; x < 20; x++) cm[y * W + x] = 1;
        for (let x = 20; x < 40; x++) cm[16 * W + x] = 1;
        if (manual) protect[12 * W + 10] = 1;
        const pal = [180, 186].map((v) => ({
            c: [v, v, v],
            l: PBN.lab([v, v, v]),
          })),
          sourceRGB = new Uint8Array(W * H * 3);
        for (let i = 0; i < cm.length; i++) sourceRGB.set(pal[cm[i]].c, i * 3);
        const r = {
          W,
          H,
          cm,
          protect,
          pal,
          sourceRGB,
          originalCM: cm.slice(),
          pri: new Uint8Array(W * H),
          px: 20,
          size: "45x55",
          land: false,
          brushMm: 1,
          minFontPt: 4.5,
          smoothing: "off",
          toleranceMm: 0,
        };
        rf(r);
        return r;
      }
      const r = fixture(),
        before = Array.from(r.cm),
        initial = r.quality.unresolvedLabels;
      await prepareProduction(r);
      const saved = resultData(r),
        loaded = decodeResult(JSON.parse(JSON.stringify(saved)));
      const locked = fixture(true),
        lockedMap = Array.from(locked.cm);
      await prepareProduction(locked);
      return {
        initial,
        missing: r.quality.unresolvedLabels,
        accepted: r.tailRepair.accepted.length,
        op: r.tailRepair.accepted[0]?.operation,
        changed: r.cm.some((v, i) => v !== before[i]),
        micro: Paintability.microfieldMetrics(r),
        budget: r.stats.sourceBudget,
        loadedTail: loaded.tailRepair.accepted.length,
        ready: productionReady(r, true),
        manualSame: locked.cm.every((v, i) => v === lockedMap[i]),
      };
    });
    assert.equal(result.initial, 0);
    assert.equal(result.missing, 0);
    assert.equal(result.accepted, 1);
    assert.equal(result.op, "physical-tail");
    assert(result.changed);
    assert(result.ready);
    assert(result.manualSame);
    assert.equal(result.micro.remainingHardMicrofields, 0);
    assert.equal(result.loadedTail, 1);
    assert(result.budget.available);
    console.log(
      "PASS native region contract: bounded physical tail repair, complete final labels/microfield QA, hard manual lock and project roundtrip.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
