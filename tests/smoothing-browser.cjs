const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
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
            delete saved.smoothing;
            const legacy = decodeResult(saved);
            rf(legacy);
            return {
              changed: paths !== original,
              status: r.smoothingStatus,
              before,
              after: r.labels.filter((l) => l.unresolved).length,
              preservesReadable: readableIds.every((id) =>
                r.labels.some((l) => l.r === id && !l.unresolved),
              ),
              roundtrip: JSON.stringify(restored.geometry.paths) === paths,
              legacy: JSON.stringify(legacy.geometry.paths) === original,
            };
          },
          { mode, px },
        );
        assert.equal(result.changed, true);
        assert.equal(result.status, mode);
        assert.equal(result.before, 0);
        assert.equal(result.after, 0);
        assert.ok(result.preservesReadable);
        assert.ok(result.roundtrip && result.legacy);
      }
    }
    console.log(
      "PASS smoothing: 10/16/20/40 px/cm, per-field real glyphs, saved geometry roundtrip and legacy contour compatibility",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
