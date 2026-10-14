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
    const rows = await p.evaluate(() => {
      const rows = [];
      for (const scale of [1, 2, 4])
        for (const enabled of [false, true]) {
          const W = 100 * scale,
            H = W,
            px = 20 * scale,
            cm = new Uint8Array(W * H),
            pri = new Uint8Array(cm.length).fill(3),
            pal = [100, 101].map((v) => ({
              c: [v, v, v],
              l: PBN.lab([v, v, v]),
            }));
          for (let y = 44 * scale; y < 56 * scale; y++)
            for (let x = 49 * scale; x < 50 * scale; x++) cm[y * W + x] = 1;
          const sourceLabs = new Float32Array(cm.length * 3),
            originalCM = cm.slice();
          for (let i = 0; i < cm.length; i++)
            sourceLabs.set(pal[cm[i]].l, i * 3);
          const stats = PBN.reduce(cm, W, H, pal, {
            px,
            pri,
            sourceLabs,
            originalCM,
            textureMode: enabled,
            regionAwareReduction: true,
            minFacetPixels: 0,
            maxFacets: cm.length + 1,
            glyphFootprint: captureGlyphFootprint(2, 4.5, px),
          });
          const r = {
            W,
            H,
            px,
            cm,
            pri,
            pal,
            minFontPt: 4.5,
            brushMm: 1,
            toleranceMm: 0,
            smoothing: "off",
          };
          rf(r);
          rows.push({
            scale,
            enabled,
            fields: r.a.n,
            missing: r.quality.unresolvedLabels,
            hard: Paintability.microfieldMetrics(r).remainingHardMicrofields,
            merged: stats.earlyThinMerges,
          });
        }
      return rows;
    });
    for (const scale of [1, 2, 4]) {
      const before = rows.find((v) => v.scale === scale && !v.enabled),
        after = rows.find((v) => v.scale === scale && v.enabled);
      assert.equal(before.missing, 1);
      assert.equal(before.hard, 0);
      assert.equal(after.missing, 0);
      assert.equal(after.fields, 1);
      assert.equal(after.merged, 1);
      assert.equal(after.hard, 0);
    }
    console.log(
      "PASS native weak texture cleanup: one unreadable 3 mm² field removed with measured 4.5pt glyphs at 20/40/80 px/cm; no hard microfields.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
