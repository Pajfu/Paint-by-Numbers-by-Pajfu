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
    assert.equal(
      await page
        .locator("details")
        .filter({ has: page.locator("#pc") })
        .evaluate((el) => el.open),
      false,
    );
    await page.evaluate(() => openWorkflowSettings());
    await page
      .locator("details")
      .filter({ has: page.locator("#smoothing") })
      .locator("summary")
      .click();
    for (const px of [10, 16, 20, 40]) {
      for (const mode of ["gentle", "medium", "strong", "long"]) {
        await page.selectOption("#smoothing", mode);
        const result = await page.evaluate(
          ({ mode, px }) => {
            // Same physical 20 x 20 mm fixture at every resolution.
            const W = 2 * px,
              H = W,
              cm = Uint8Array.from({ length: W * H }, (_, p) =>
                p % W > Math.floor(p / W) ? 1 : 0,
              );
            const r = {
              W,
              H,
              cm,
              size: "45x45",
              px,
              minFontPt: 4.5,
              brushMm: 1,
              toleranceMm: 0.4,
              pal: [80, 180].map((v, i) => ({
                id: "paint" + i,
                c: [v, v, v],
                l: PBN.lab([v, v, v]),
              })),
              numberById: { paint0: 1, paint1: 2 },
            };
            rf(r);
            const original = JSON.stringify(r.geometry.paths),
              before = r.labels.filter((l) => l.unresolved).length;
            const readableIds = r.labels
              .filter((l) => !l.unresolved)
              .map((l) => l.r);
            r.smoothing = mode;
            rf(r);
            const paths = JSON.stringify(r.geometry.paths);
            const saved = resultData(r),
              restored = decodeResult(structuredClone(saved));
            rf(restored);
            return {
              changed: paths !== original,
              status: r.smoothingStatus,
              before,
              after: r.labels.filter((l) => l.unresolved).length,
              preservesReadable: readableIds.every((id) =>
                r.labels.some((l) => l.r === id && !l.unresolved),
              ),
              roundtrip: JSON.stringify(restored.geometry.paths) === paths,
            };
          },
          { mode, px },
        );
        assert.equal(result.changed, true);
        assert.equal(result.status, mode);
        assert.equal(result.before, 0);
        assert.equal(result.after, 0);
        assert.ok(result.preservesReadable);
        assert.ok(result.roundtrip);
      }
    }
    // Whole-component manual locks share this smoothing suite and browser.
    const rows = await page.evaluate(async () => {
      const rows = [];
      for (const smoothing of [
        "off",
        "gentle",
        "medium",
        "strong",
        "long",
        "adaptive",
      ]) {
        const W = 64,
          H = 64,
          cm = new Uint8Array(W * H),
          protect = new Uint8Array(W * H);
        for (let y = 12; y < 45; y++)
          for (let x = 14; x < 42 + (y % 3); x++) cm[y * W + x] = 1;
        protect[20 * W + 20] = 1;
        const r = {
          W,
          H,
          cm,
          protect,
          px: 20,
          size: "45x55",
          pal: [{ c: [40, 40, 40] }, { c: [200, 200, 200] }],
          minFontPt: 4.5,
          brushMm: 1,
          toleranceMm: 1.2,
          smoothing,
        };
        rf(r);
        if (smoothing === "adaptive") await prepareAdaptiveContours(r);
        const id = r.a.id[20 * W + 20];
        rows.push({
          smoothing,
          exactRaw: r.geometry.chains
            .filter((c) => c.left === id || c.right === id)
            .every((c) => JSON.stringify(c.points) === JSON.stringify(c.raw)),
          exactPixelShape: Array.from(
            r.cm,
            (_, p) =>
              PBN.inside(
                r.geometry.paths[id],
                (p % W) + 0.5,
                Math.floor(p / W) + 0.5,
              ) ===
              (r.a.id[p] === id),
          ).every((v) => v),
          missing: r.labels.filter((l) => l.unresolved).length,
        });
      }
      return rows;
    });
    for (const r of rows) {
      assert(r.exactRaw, r.smoothing);
      assert(r.exactPixelShape, r.smoothing);
      assert.equal(r.missing, 0, r.smoothing);
    }

    console.log(
      "PASS smoothing: 10/16/20/40 px/cm, per-field real glyphs, saved geometry roundtrip and manual locks",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
