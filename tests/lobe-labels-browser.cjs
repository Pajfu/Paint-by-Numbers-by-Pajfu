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
        path.resolve("malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    assert.equal(await page.locator("#repeat-lobe-numbers").isChecked(), false);
    const result = await page.evaluate(async () => {
      const r = {
        W: 160,
        H: 80,
        px: 20,
        size: "45x55",
        brushMm: 1,
        minFontPt: 4.5,
        toleranceMm: 0.4,
        smoothing: "strong",
        cm: new Uint8Array(12800),
        pal: [{ c: [120, 120, 120] }, { c: [125, 125, 125] }],
      };
      for (let y = 10; y < 70; y++)
        for (let x = 10; x < 150; x++)
          if (x < 65 || x >= 95 || y === 40) r.cm[y * 160 + x] = 1;
      rf(r);
      const defaultExtra = r.extraLabels.length,
        before = r.cm.slice(),
        done = paint(r, 1, "done", false).toDataURL();
      r.repeatLobeNumbers = true;
      rf(r);
      const extras = r.extraLabels.length,
        primary = r.labels.length,
        number = r.labels.find((l) => l.r === r.extraLabels[0].r).text;
      await prepareProduction(r);
      const xml = new DOMParser().parseFromString(
        svgDocument(r, false, true),
        "image/svg+xml",
      );
      const textCount = xml.querySelectorAll("#numery text").length;
      const saved = resultData(r),
        restored = { ...saved, cm: Uint8Array.from(saved.cm) };
      rf(restored);
      const numbered = paint(r, 1, "numbered", false).toDataURL();
      r.repeatLobeNumbers = false;
      rf(r);
      return {
        defaultExtra,
        extras,
        primary,
        textCount,
        number,
        preserved: before.every((c, i) => c === r.cm[i]),
        doneSame: done === paint(r, 1, "done", false).toDataURL(),
        warnings: restored.quality.fields.filter((f) => f.narrowNeck).length,
        missing: restored.quality.unresolvedLabels,
        coverage: restored.quality.labelCoverage,
        saved: saved.repeatLobeNumbers,
        restored: restored.extraLabels.length,
        skipped: restored.neckRepair.stopReason,
        pngHasExtra: numbered !== paint(r, 1, "numbered", false).toDataURL(),
        off: r.extraLabels.length,
      };
    });
    assert.equal(result.defaultExtra, 0);
    assert.equal(result.extras, 1);
    assert.equal(result.textCount, result.primary + result.extras);
    assert.equal(result.preserved, true);
    assert.equal(result.doneSame, true);
    assert.ok(result.warnings > 0);
    assert.equal(result.missing, 0);
    assert.equal(result.coverage, 1);
    assert.equal(result.saved, true);
    assert.equal(result.restored, 1);
    assert.equal(result.skipped, "repeatedLabelsRequested");
    assert.equal(result.pngHasExtra, true);
    assert.equal(result.off, 0);
    console.log("PASS optional lobe labels: " + JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
