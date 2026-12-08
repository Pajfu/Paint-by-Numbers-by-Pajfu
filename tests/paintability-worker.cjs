const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const result = await p.evaluate(async () => {
      const r = {
        W: 40,
        H: 40,
        px: 20,
        brushMm: 1,
        minFontPt: 4.5,
        toleranceMm: 0.25,
        cm: new Uint8Array(1600),
        sourceRGB: new Uint8Array(1600 * 3).fill(122),
        pri: new Uint8Array(1600),
        num: { 0: 12, 1: 23 },
        pal: [
          { c: [120, 120, 120], l: [50, 0, 0] },
          { c: [125, 125, 125], l: [52, 0, 0] },
        ],
      };
      for (let y = 15; y < 17; y++)
        for (let x = 15; x < 17; x++) r.cm[y * 40 + x] = 1;
      r.repairReferenceCM = r.cm.slice();
      r.a = PBN.facets(r.cm, 40, 40, r.pri);
      const c = document.createElement("canvas").getContext("2d"),
        measure = (t, f) => {
          c.font = f + "px sans-serif";
          const m = c.measureText(t);
          return {
            width: m.width,
            height: Math.max(
              f,
              m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
            ),
          };
        };
      const g = PBN.geometry(r.a, 40, 40, 0.5),
        labels = PBN.labels(r.a, g, r.cm, r.num, 20, measure, {}, 4.5);
      r.quality = PBN.quality(r.a, labels, 20, 1, { minAreaMm2: 6.45 });
      r.quality.paintabilityBudget = { minAreaMm2: 6.45 };
      const expected = structuredClone(r),
        step = Paintability.repairBatch(expected, measure, {});
      const actual = await runPaintabilityBatch(r, {});
      const earlyExpected = structuredClone(r);
      const refresh = (c) => {
        c.a = PBN.facets(c.cm, c.W, c.H, c.pri);
        c.geometry = PBN.geometry(c.a, c.W, c.H, (c.toleranceMm * c.px) / 10);
        c.labels = PBN.labels(
          c.a,
          c.geometry,
          c.cm,
          c.num,
          c.px,
          measure,
          {},
          c.minFontPt,
        );
        c.quality = PBN.quality(c.a, c.labels, c.px, c.brushMm, {
          minAreaMm2: 6.45,
        });
        c.quality.paintabilityBudget = { minAreaMm2: 6.45 };
      };
      const earlyStep = Paintability.consolidateRegions(
        earlyExpected,
        measure,
        refresh,
        {},
      );
      const earlyActual = await runPaintabilityBatch(r, {}, "consolidate");
      const unchanged =
        r.cm[15 * 40 + 15] === 1 &&
        r.sourceRGB.length === 4800 &&
        r.sourceRGB.every((v) => v === 122);
      const pending = runPaintabilityBatch(r, {});
      cancelOperation();
      let cancelled = false;
      try {
        await pending;
      } catch (e) {
        cancelled = /Anulowano/.test(e.message);
      }
      return {
        same: actual.cm.every((v, i) => v === expected.cm[i]),
        sameConsolidation:
          earlyActual.cm.every((v, i) => v === earlyExpected.cm[i]) &&
          earlyActual.step.finalBlockers === earlyStep.finalBlockers,
        accepted: actual.step.accepted.length,
        sameSteps:
          JSON.stringify(step.accepted) ===
          JSON.stringify(actual.step.accepted),
        unchanged,
        cancelled,
        cleared: engineWorker === null && pendingEngine === null,
      };
    });
    assert.deepEqual(result, {
      same: true,
      sameConsolidation: true,
      accepted: 1,
      sameSteps: true,
      unchanged: true,
      cancelled: true,
      cleared: true,
    });
    assert.deepEqual(errors, []);
    console.log(
      "PASS physical worker: measured glyph parity, live buffer preservation, immediate cancellation.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
