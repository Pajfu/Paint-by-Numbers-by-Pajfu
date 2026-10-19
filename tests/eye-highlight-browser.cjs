const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const result = await page.evaluate(async () => {
      const cm = new Uint8Array(10000),
        pri = new Uint8Array(10000);
      for (let y = 35; y < 60; y++)
        for (let x = 35; x < 60; x++) pri[y * 100 + x] = 15;
      for (let y = 44; y < 48; y++)
        for (let x = 44; x < 48; x++) cm[y * 100 + x] = 1;
      const r = {
        W: 100,
        H: 100,
        cm,
        pri,
        px: 20,
        brushMm: 1,
        minFontPt: 4.5,
        toleranceMm: 0,
        pal: [80, 180].map((v, i) => ({
          id: "paint" + i,
          c: [v, v, v],
          l: PBN.lab([v, v, v]),
        })),
        numberById: { paint0: 11, paint1: 12 },
      };
      rf(r);
      const before = Paintability.diagnose(r).blockingTotal;
      const original = cm.slice();
      const pattern = structuredClone(r);
      pattern.pri.fill(3);
      pattern.repairReferenceCM = pattern.cm.slice();
      await prepareProduction(pattern);
      const patternPass =
        productionReady(pattern, true) &&
        pattern.cm[4444] === 1 &&
        pattern.shapeRepairAttempts?.some((a) => a.result) &&
        pattern.repairState.pixels > 0;
      const worked = await runPaintabilityBatch(r, {}, "micro");
      const liveUnchanged = r.cm.every((v, i) => v === original[i]);
      r.cm.set(worked.cm);
      r.repairReferenceCM = worked.repairReferenceCM;
      r.repairState = worked.step.repairState;
      rf(r);
      const after = Paintability.diagnose(r).blockingTotal,
        saved = r.cm.slice();
      await prepareProduction(r);
      return {
        before,
        patternPass,
        after,
        liveUnchanged,
        seed: r.cm[4444],
        growth: worked.step.eyeHighlights.filter((v) => v.result).length,
        counted: r.repairState.pixels,
        actual: r.cm.reduce((n, c, i) => n + (c !== r.repairReferenceCM[i]), 0),
        stable: saved.every((v, i) => v === r.cm[i]),
        ready: productionReady(r, true),
      };
    });
    assert.equal(result.before, 1);
    assert.equal(result.patternPass, true);
    assert.equal(result.after, 0);
    assert.equal(result.seed, 1);
    assert.equal(result.growth, 1);
    assert.ok(result.liveUnchanged && result.stable && result.ready);
    assert.ok(result.counted > 0);
    assert.equal(result.counted, result.actual);
    console.log(
      "PASS catchlight: actual browser glyph, Worker growth, persistent budget and repeated preparation.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
