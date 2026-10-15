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
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const rows = await page.evaluate(() => {
      const results = [];
      for (const mode of [
        "bounded",
        "lab",
        "legacySource",
        "excess",
        "same",
        "count",
        "manual",
        "feature",
        "measured",
      ]) {
        const W = 64,
          H = 64,
          cm = new Uint8Array(W * H),
          pri = new Uint8Array(W * H);
        for (let y = 20; y < 40; y++) cm[y * W + 32] = 1;
        const palette = [
          100,
          mode === "excess" ? 255 : mode === "measured" ? 160 : 105,
        ].map((v) => ({
          c: [v, v, v],
        }));
        const sourceRGB = new Uint8Array(cm.length * 3);
        for (let p = 0; p < cm.length; p++)
          sourceRGB.set(palette[cm[p]].c, p * 3);
        const r = {
          W,
          H,
          cm,
          pri,
          sourceRGB,
          originalCM: cm.slice(),
          pal: palette,
          px: 20,
          minFontPt: 4.5,
          brushMm: 1,
          smoothing: "off",
          toleranceMm: 0,
          protect: new Uint8Array(cm.length),
          fieldBudget: { limit: 3, numberAware: {} },
          stats: {},
        };
        if (mode === "lab") {
          r.sourceLabs = new Float32Array(sourceRGB.length);
          for (let p = 0; p < cm.length; p++)
            r.sourceLabs.set(
              PBN.lab(Array.from(sourceRGB.subarray(3 * p, 3 * p + 3))),
              3 * p,
            );
          delete r.sourceRGB;
        }
        if (mode === "legacySource") delete r.originalCM;
        if (mode === "manual") r.protect[0] = 1;
        if (mode === "feature")
          r.semanticEvidence = {
            version: 1,
            W,
            H,
            available: true,
            regions: [{ face: 1, name: "lewe", pixels: [0, 20 * W + 32] }],
            detectionWarnings: [],
          };
        if (mode === "measured")
          r.semanticEvidence = {
            version: 2,
            W,
            H,
            available: true,
            regions: [],
            detectionWarnings: [],
            features: [
              {
                face: 1,
                name: "brwi",
                sourceContrast:
                  PBN.lab([160, 160, 160])[0] - PBN.lab([100, 100, 100])[0],
                foreground: [20, 21, 22, 23].map((y) => y * W + 32),
                background: [0, 1, 2, 3],
              },
            ],
          };
        rf(r);
        const before = r.cm.slice(),
          missing = r.quality.unresolvedLabels;
        const candidate =
          mode === "same" ? cm.slice() : new Uint8Array(cm.length);
        if (mode === "excess") candidate.fill(1);
        if (mode === "count") {
          candidate[15 * W + 15] = 1;
          candidate[48 * W + 48] = 1;
        }
        let calls = 0;
        const originalRF = rf;
        rf = (v) => {
          calls++;
          originalRF(v);
        };
        try {
          selectBudgetCandidate(r, {
            cm: candidate,
            reduced: {
              merged: 1,
              sourceBudget: { available: true, meanPositiveLoss: 0 },
            },
          });
        } finally {
          rf = originalRF;
        }
        results.push({
          mode,
          calls,
          missingBefore: missing,
          missingAfter: r.quality.unresolvedLabels,
          unchanged: r.cm.every((v, p) => v === before[p]),
          report: r.fieldBudget.numberAware,
          ledger: r.stats.sourceBudget || null,
          freshLedger: PBN.sourceLedger(r).report(),
        });
      }
      return results;
    });
    for (const mode of ["bounded", "lab", "legacySource"]) {
      const r = rows.find((r) => r.mode === mode);
      assert(r.report.selected && r.report.sourceAdmissible, mode);
      assert.equal(r.missingBefore, 1);
      assert.equal(r.missingAfter, 0);
      assert.equal(r.calls, 1);
      assert(
        r.ledger.meanPositiveLoss > 0,
        "Accepted visual cost must remain on the ledger",
      );
      assert(r.ledger.meanPositiveLoss <= r.ledger.limits.meanLoss);
      assert.deepEqual(
        r.freshLedger,
        r.ledger,
        "Later stages must retain accepted loss, including legacy projects",
      );
      assert.equal(r.report.blockingAfter, 0);
    }
    for (const [mode, reason] of [
      ["excess", "sourceBudget"],
      ["same", "unchanged"],
      ["count", "fieldCount"],
      ["manual", "manualProtection"],
    ]) {
      const r = rows.find((r) => r.mode === mode);
      assert(!r.report.selected && r.unchanged, mode);
      assert.equal(r.report.preflightRejection, reason);
      assert.equal(
        r.calls,
        0,
        "Inadmissible variant must skip paths, typography and brush QA",
      );
    }
    const feature = rows.find((r) => r.mode === "feature");
    assert(!feature.report.selected && feature.unchanged);
    assert.equal(
      feature.calls,
      1,
      "Eligible variant still requires real semantic and glyph QA",
    );
    const measured = rows.find((r) => r.mode === "measured");
    assert(
      measured.report.sourceAdmissible &&
        measured.report.candidateUnresolved === 0,
    );
    assert(
      !measured.report.selected && measured.unchanged && measured.calls === 1,
      "Measured eyebrow contrast cannot be traded for better label coverage",
    );
    const regression = await page.evaluate(() => {
      const W = 100,
        H = 100,
        cm = new Uint8Array(W * H),
        pri = new Uint8Array(W * H);
      for (let y = 20; y < 31; y++)
        for (let x = 20; x < 27; x++) {
          cm[y * W + x] = 1;
          pri[y * W + x] = 7;
        }
      for (let y = 40; y < 60; y++) {
        cm[y * W + 45] = 2;
        cm[y * W + 65] = 2;
      }
      const candidate = cm.slice();
      for (let p = 0; p < cm.length; p++) if (cm[p] === 2) candidate[p] = 0;
      for (let y = 20; y < 31; y++) candidate[y * W + 26] = 0;
      const r = {
        W,
        H,
        cm,
        pri,
        pal: [100, 105, 110].map((v) => ({ c: [v, v, v] })),
        px: 50,
        minFontPt: 4.5,
        brushMm: 1,
        smoothing: "off",
        toleranceMm: 0,
        fieldBudget: { limit: 4, numberAware: {} },
        stats: {},
      };
      rf(r);
      const before = r.quality.fields.find((f) => f.semanticImportance === 7);
      selectBudgetCandidate(r, { cm: candidate, reduced: { merged: 2 } });
      return {
        before,
        report: r.fieldBudget.numberAware,
        unchanged: r.cm.every((v, p) => v === cm[p]),
      };
    });
    assert(
      !regression.before.unresolvedLabel && regression.before.areaMm2 >= 2.75,
    );
    assert(
      regression.report.candidateUnresolved <
        regression.report.baselineUnresolved,
    );
    assert(regression.report.blockingAfter < regression.report.blockingBefore);
    assert(
      regression.report.importantRegression &&
        !regression.report.selected &&
        regression.unchanged,
      "Fewer total blockers must not hide a newly blocking important field",
    );
    const inherited = await page.evaluate(() => {
      const W = 64,
        H = 64,
        cm = new Uint8Array(W * H).fill(1);
      for (let y = 20; y < 40; y++) cm[y * W + 32] = 2;
      const r = {
        W,
        H,
        cm,
        originalCM: new Uint8Array(cm.length),
        pri: new Uint8Array(cm.length),
        sourceRGB: new Uint8Array(cm.length * 3).fill(80),
        pal: [80, 100, 105].map((v) => ({ c: [v, v, v] })),
        px: 20,
        minFontPt: 4.5,
        brushMm: 1,
        smoothing: "off",
        toleranceMm: 0,
        fieldBudget: { limit: 3, numberAware: {} },
        stats: {},
      };
      rf(r);
      const before = PBN.sourceLedger(r).report();
      selectBudgetCandidate(r, {
        cm: new Uint8Array(cm.length).fill(1),
        reduced: { merged: 1 },
      });
      const selected = r.fieldBudget.numberAware.selected,
        after = PBN.sourceLedger(r).report();
      selectBudgetCandidate(r, {
        cm: new Uint8Array(cm.length).fill(2),
        reduced: { merged: 0 },
      });
      return {
        before,
        after,
        selected,
        rejected: r.fieldBudget.numberAware.preflightRejection,
        retained: r.cm.every((c) => c === 1),
      };
    });
    assert(
      inherited.before.meanPositiveLoss > inherited.before.limits.meanLoss,
    );
    assert(
      inherited.selected &&
        inherited.after.meanPositiveLoss < inherited.before.meanPositiveLoss,
      "Inherited mandatory excess may decrease when real glyph QA improves",
    );
    assert.equal(inherited.rejected, "sourceBudget");
    assert(
      inherited.retained,
      "Optional replacement must not increase inherited excess",
    );
    console.log(
      "PASS bounded positive source tradeoff with native glyph/brush QA; forged source report, LAB/legacy source, exact preflight skips and feature preservation.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
