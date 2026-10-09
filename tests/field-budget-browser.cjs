const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const result = await p.evaluate(() => {
      const r = {
        W: 80,
        H: 80,
        px: 20,
        size: "45x45",
        cm: Uint8Array.from({ length: 6400 }, (_, p) => (p % 80 < 40 ? 0 : 1)),
        pal: [
          { id: "a", c: [100, 100, 100] },
          { id: "b", c: [150, 150, 150] },
        ],
        brushMm: 1,
        minFontPt: 4.5,
        fieldBudget: { mode: "custom", limit: 1 },
      };
      rf(r);
      const blocked = !productionReady(r, true),
        saved = resultData(r),
        restored = decodeResult(structuredClone(saved));
      rf(restored);
      const roundtrip =
        restored.fieldBudget.limit === 1 && !productionReady(restored, true);
      restored.cm.fill(0);
      rf(restored);
      const allowed = productionReady(restored, true);
      delete saved.fieldBudget;
      const legacy = decodeResult(saved);
      rf(legacy);
      return {
        blocked,
        roundtrip,
        allowed,
        legacy: productionReady(legacy, true),
        defaultMode: document.getElementById("field-budget-mode").value,
        defaultCustom: document.getElementById("max-facets").value,
      };
    });
    assert.deepEqual(result, {
      blocked: true,
      roundtrip: true,
      allowed: true,
      legacy: true,
      defaultMode: "auto",
      defaultCustom: "1500",
    });
    console.log(
      "PASS budget: default auto, enforced export gate, saved project roundtrip and legacy map",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
