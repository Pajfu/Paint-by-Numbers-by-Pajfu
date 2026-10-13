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
    const r = await p.evaluate(() => {
      const check = [];
      for (const mode of ["accept", "same", "manual", "eye"]) {
        const W = 64,
          H = 64,
          cm = new Uint8Array(W * H),
          pri = new Uint8Array(W * H),
          protect = new Uint8Array(W * H);
        for (let y = 20; y < 40; y++) cm[y * W + 32] = 1;
        if (mode === "manual") protect[0] = 1;
        const v = {
          W,
          H,
          cm,
          pri,
          protect,
          px: 20,
          pal: [{ c: [100, 100, 100] }, { c: [105, 105, 105] }],
          minFontPt: 4.5,
          brushMm: 1,
          smoothing: "strong",
          toleranceMm: 0.4,
          fieldBudget: { limit: 3, numberAware: { sourceImproved: true } },
        };
        if (mode === "eye")
          v.semanticEvidence = {
            version: 1,
            W,
            H,
            available: true,
            regions: [{ face: 1, name: "lewe", pixels: [0, 20 * W + 32] }],
            detectionWarnings: [],
          };
        rf(v);
        const before = v.cm.slice(),
          missing = v.quality.unresolvedLabels,
          candidate = mode === "same" ? cm.slice() : new Uint8Array(W * H);
        selectBudgetCandidate(v, { cm: candidate, reduced: { merged: 1 } });
        check.push({
          mode,
          selected: v.fieldBudget.numberAware.selected,
          missingBefore: missing,
          missingAfter: v.quality.unresolvedLabels,
          unchanged: v.cm.every((c, i) => c === before[i]),
        });
      }
      return check;
    });
    assert(r.find((x) => x.mode === "accept").selected);
    for (const mode of ["same", "manual", "eye"]) {
      const row = r.find((x) => x.mode === mode);
      assert(!row.selected && row.unchanged, mode);
    }
    const early = await p.evaluate(async () => {
      const W = 80,
        H = 80,
        cm = new Uint8Array(W * H);
      for (let y = 30; y < 35; y++)
        for (let x = 30; x < 35; x++) cm[y * W + x] = 1;
      const r = {
        W,
        H,
        cm,
        pri: new Uint8Array(W * H),
        sourceRGB: new Uint8Array(W * H * 3).fill(100),
        pal: [100, 103].map((v) => ({ c: [v, v, v] })),
        px: 20,
        minFontPt: 4.5,
        brushMm: 1,
        smoothing: "strong",
        toleranceMm: 0,
      };
      rf(r);
      const before = r.quality.unresolvedLabels,
        step = await runPaintabilityBatch(r, {}, "consolidate");
      r.cm = step.cm;
      rf(r);
      return {
        before,
        after: r.quality.unresolvedLabels,
        fields: r.a.n,
        ordinary: step.step.ordinaryMerged,
        hard: Paintability.microfieldMetrics(r).remainingHardMicrofields,
      };
    });
    assert.deepEqual(early, {
      before: 0,
      after: 0,
      fields: 1,
      ordinary: 1,
      hard: 0,
    });
    console.log(
      "PASS number-aware choice: actual glyph improvement, unchanged fallback, whole manual recipient and new eye-warning rejection.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
