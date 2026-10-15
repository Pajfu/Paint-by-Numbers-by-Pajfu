const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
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
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const rows = await page.evaluate(() => {
      const rows = [];
      for (const px of [10, 16, 20, 40])
        for (const level of [3, 5]) {
          const W = 5 * px,
            H = W,
            cm = new Uint8Array(W * H),
            pri = new Uint8Array(cm.length).fill(3),
            pal = [100, 101].map((v) => ({
              c: [v, v, v],
              l: PBN.lab([v, v, v]),
            }));
          for (let y = 2 * px; y < 2.5 * px; y++)
            for (let x = 2 * px; x < 2.5 * px; x++) cm[y * W + x] = 1;
          const originalCM = cm.slice(),
            sourceLabs = new Float32Array(cm.length * 3),
            sourceRGB = new Uint8Array(cm.length * 3);
          for (let p = 0; p < cm.length; p++) {
            sourceLabs.set(pal[cm[p]].l, p * 3);
            sourceRGB.set(pal[cm[p]].c, p * 3);
          }
          const result = PBN.simplifyVisualDetail(cm, W, H, pal, {
            px,
            pri,
            originalCM,
            sourceLabs,
            difficulty: level,
            glyphFootprint: captureGlyphFootprint(2, 4.5, px),
            brushMm: 1,
            minFontPt: 4.5,
          });
          const r = {
            W,
            H,
            px,
            cm,
            pri,
            pal,
            originalCM,
            sourceRGB,
            minFontPt: 4.5,
            brushMm: 1,
            smoothing: "strong",
            toleranceMm: 0.4,
          };
          rf(r);
          rows.push({
            px,
            level,
            fields: r.a.n,
            missing: r.quality.unresolvedLabels,
            coverage: r.quality.labelCoverage,
            hard: Paintability.microfieldMetrics(r).remainingHardMicrofields,
            changed: result.changedPixels,
          });
        }
      return rows;
    });
    for (const row of rows) {
      assert.equal(row.fields, row.level === 3 ? 1 : 2);
      assert.equal(row.missing, 0);
      assert.equal(row.coverage, 1);
      assert.equal(row.hard, 0);
      assert.equal(row.changed > 0, row.level === 3);
    }
    console.log(
      "PASS native detail: readable weak texture simplified only below Expert; 10/16/20/40 px/cm, real font/QA unchanged.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
