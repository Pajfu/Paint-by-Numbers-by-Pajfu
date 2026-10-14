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
        for (const groupGlyphObjective of [false, true]) {
          const W = 100 * scale,
            H = W,
            cm = new Uint8Array(W * H).fill(2),
            pal = [100, 101, 103].map((v) => ({
              c: [v, v, v],
              l: PBN.lab([v, v, v]),
            }));
          for (let y = 44 * scale; y < 48 * scale; y++)
            for (let x = 47 * scale; x < 52 * scale; x++)
              cm[y * W + x] = x >= 49 * scale && x < 50 * scale ? 1 : 0;
          const sourceLabs = new Float32Array(cm.length * 3);
          for (let i = 0; i < cm.length; i++)
            sourceLabs.set(pal[cm[i]].l, i * 3);
          const stats = PBN.reduce(cm, W, H, pal, {
            px: 20 * scale,
            minFacetPixels: 5 * scale * scale,
            maxFacets: 100000,
            groupGlyphObjective,
            sourceLabs,
            originalCM: cm.slice(),
            glyphFootprint: { width: 4 * scale, height: 4 * scale },
          });
          const r = {
            W,
            H,
            cm,
            pal,
            pri: new Uint8Array(cm.length),
            px: 20 * scale,
            minFontPt: 4.5,
            brushMm: 1,
            toleranceMm: 0,
            smoothing: "off",
          };
          rf(r);
          rows.push({
            scale,
            groupGlyphObjective,
            fields: r.a.n,
            missing: r.quality.unresolvedLabels,
            hard: Paintability.microfieldMetrics(r).remainingHardMicrofields,
            proofs: stats.groupGlyphProofs,
          });
        }
      return rows;
    });
    for (const scale of [1, 2, 4]) {
      const old = rows.find((r) => r.scale === scale && !r.groupGlyphObjective),
        next = rows.find((r) => r.scale === scale && r.groupGlyphObjective);
      assert.equal(old.missing, 2);
      assert.equal(next.missing, 0);
      assert.equal(next.fields, 2);
      assert(next.proofs > 0);
      assert.equal(next.hard, 0);
    }
    console.log(
      "PASS native actual same-paint group: two unreadable fields become one real 4.5pt numberable field at 20/40/80 px/cm, without microfields.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
