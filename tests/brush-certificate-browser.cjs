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
    const rows = await page.evaluate(async () => {
      const context = document.createElement("canvas").getContext("2d"),
        measure = (text, font) => {
          context.font = font + "px sans-serif";
          const m = context.measureText(text);
          return {
            width: m.width,
            height: Math.max(
              font,
              m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
            ),
          };
        };
      function fixture(width, px = 16, manual = false) {
        const W = 32,
          H = 40,
          cm = new Uint8Array(W * H),
          protect = new Uint8Array(W * H),
          height = Math.round((12.5 * px) / 10),
          pal = [160, 165].map((v) => ({
            c: [v, v, v],
            l: PBN.lab([v, v, v]),
          }));
        for (let y = 4; y < height + 4; y++)
          for (let x = 4; x < width + 4; x++) cm[y * W + x] = 1;
        if (manual) protect[4 * W + 4] = 1;
        const r = {
          W,
          H,
          cm,
          protect,
          pal,
          pri: new Uint8Array(W * H),
          px,
          size: "45x55",
          land: false,
          brushMm: 1,
          minFontPt: 4.5,
          smoothing: "off",
          toleranceMm: 0,
          num: { 0: 1, 1: 2 },
        };
        rf(r);
        return r;
      }
      const rows = [];
      for (const manual of [false, true]) {
        const r = fixture(2, 16, manual),
          id = r.a.id[4 * r.W + 4],
          original = Array.from(r.cm),
          diagnostic = Paintability.diagnose(r),
          union = Paintability.unionQuality(r, [id], 1, measure),
          worked = await runPaintabilityBatch(r, {}, "merge");
        rows.push({
          kind: "fits",
          manual,
          status: r.quality.fields[id].brushCore.status,
          blocking: diagnostic.fields[id].blocking,
          union: union.brushCore.status,
          accepted: worked.step.accepted.length,
          same: worked.cm.every((c, i) => c === original[i]),
          ready: productionReady(r, true),
        });
      }
      const negative = fixture(1, 16, true),
        nid = negative.a.id[4 * negative.W + 4],
        nd = Paintability.diagnose(negative),
        nm = Array.from(negative.cm),
        nw = await runPaintabilityBatch(negative, {}, "merge");
      rows.push({
        kind: "tooNarrow",
        blocking: nd.fields[nid].blocking,
        manual: nd.fields[nid].reasons.includes("manualProtectionConflict"),
        ready: productionReady(negative, true),
        accepted: nw.step.accepted.length,
        same: nw.cm.every((c, i) => c === nm[i]),
      });
      const uncertain = fixture(2),
        uid = uncertain.a.id[4 * uncertain.W + 4];
      uncertain.quality = PBN.quality(uncertain.a, uncertain.labels, 16, 1, {
        brushCoreLimits: { maxBoundaryPixels: 1 },
      });
      const ud = Paintability.diagnose(uncertain),
        um = Array.from(uncertain.cm),
        uw = await runPaintabilityBatch(uncertain, {}, "merge");
      rows.push({
        kind: "uncertain",
        blocking: ud.fields[uid].blocking,
        ready: productionReady(uncertain, true),
        accepted: uw.step.accepted.length,
        same: uw.cm.every((c, i) => c === um[i]),
      });
      return rows;
    });
    for (const r of rows) {
      assert(r.same);
      assert.equal(r.accepted, 0);
      if (r.kind === "fits") {
        assert.equal(r.status, "fits");
        assert.equal(r.union, "fits");
        assert.deepEqual(r.blocking, []);
        assert(r.ready);
      } else if (r.kind === "tooNarrow") {
        assert(r.blocking.includes("wholeFieldUnpaintable"));
        assert(r.manual);
        assert(!r.ready);
      } else {
        assert.deepEqual(r.blocking, ["brushMeasurementUncertain"]);
        assert(!r.ready);
      }
    }
    console.log(
      "PASS native brush certificate: app/union/Worker agree; positive fields retained, real narrow/manual and uncertainty remain explicit, no speculative repaint.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
