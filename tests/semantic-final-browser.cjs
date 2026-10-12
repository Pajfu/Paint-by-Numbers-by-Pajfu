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
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replaceAll("\\", "/"),
    );
    const result = await p.evaluate(async () => {
      const W = 64,
        H = 64,
        cm = new Uint8Array(W * H);
      cm.fill(1, W * 30, W * 32);
      const pixels = Array.from(
          { length: 100 },
          (_, i) => W * (30 + Math.floor(i / 50)) + (i % 50),
        ),
        r = {
          W,
          H,
          cm,
          px: 10,
          size: "45x55",
          land: false,
          brushMm: 1,
          minFontPt: 4.5,
          toleranceMm: 0,
          smoothing: "off",
          pri: new Uint8Array(W * H),
          pal: [{ c: [0, 0, 0] }, { c: [255, 255, 255] }],
          originalCM: cm.slice(),
          semanticEvidence: {
            version: 1,
            W,
            H,
            available: true,
            regions: [{ face: 1, name: "lewe", pixels }],
            detectionWarnings: [],
          },
        };
      r.cm[pixels[0]] = 0;
      refreshSemanticWarnings(r);
      const before = r.semanticWarnings.length;
      const original = runPaintabilityBatch;
      let calls = 0;
      try {
        runPaintabilityBatch = async (s, state, mode) => {
          calls++;
          if (mode !== "micro") throw Error("Unexpected repair");
          return { cm: new Uint8Array(s.cm.length), step: {} };
        };
        await prepareProduction(r);
      } finally {
        runPaintabilityBatch = original;
      }
      const after = r.semanticWarnings.length;
      const saved = resultData(r);
      saved.semanticWarnings = ["forged"];
      saved.semanticQA = { status: "measured", cacheHit: true };
      const loaded = decodeResult(JSON.parse(JSON.stringify(saved)));
      refreshSemanticWarnings(loaded);
      R = r;
      r.cm[pixels[0]] = 1;
      rf(r);
      updateQuality();
      const restored = r.semanticWarnings.length;
      return {
        before,
        after,
        restored,
        loaded: loaded.semanticWarnings,
        cacheImported: loaded.semanticQA.cacheHit,
        calls,
      };
    });
    assert.equal(result.before, 0);
    assert.equal(result.after, 1);
    assert.equal(result.restored, 0);
    assert.equal(result.calls, 1);
    assert.equal(result.loaded.length, 1);
    assert(!result.loaded.includes("forged"));
    assert.equal(result.cacheImported, false);
    console.log(
      "PASS final semantic QA: later production mutation, restoration/edit, project evidence, no imported cache.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
