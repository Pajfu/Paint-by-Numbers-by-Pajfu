const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const page = await b.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const result = await page.evaluate(async () => {
      const W = 60,
        H = 60,
        cm = new Uint8Array(W * H),
        pri = new Uint8Array(W * H);
      for (let y = 15; y < 45; y++)
        for (let x = 12; x < 48; x++) pri[y * W + x] = 7;
      for (let y = 22; y < 38; y++)
        for (let x = 22; x < 38; x++) {
          cm[y * W + x] = 1;
          pri[y * W + x] = 12;
        }
      cm[29 * W + 29] = 2;
      cm[29 * W + 30] = 2;
      pri[29 * W + 30] = 15;
      pri[29 * W + 29] = 15;
      const r = {
        W,
        H,
        px: 20,
        cm,
        pri,
        originalCM: cm.slice(),
        pal: [
          { c: [225, 225, 220], l: PBN.lab([225, 225, 220]) },
          { c: [100, 140, 155], l: PBN.lab([100, 140, 155]) },
          { c: [30, 30, 30], l: PBN.lab([30, 30, 30]) },
        ],
        num: { 0: 1, 1: 2, 2: 3 },
        brushMm: 1,
        minFontPt: 4.5,
        toleranceMm: 0,
      };
      const context = document.createElement("canvas").getContext("2d"),
        measure = (t, f) => {
          context.font = f + "px sans-serif";
          const m = context.measureText(t);
          return {
            width: m.width,
            height: Math.max(
              f,
              m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
            ),
          };
        };
      const refresh = (c) => {
        c.a = PBN.facets(c.cm, W, H, c.pri);
        c.geometry = PBN.geometry(c.a, W, H, 0);
        c.labels = PBN.labels(
          c.a,
          c.geometry,
          c.cm,
          c.num,
          20,
          measure,
          {},
          4.5,
        );
        c.quality = PBN.quality(c.a, c.labels, 20, 1);
      };
      refresh(r);
      const image = (data) => {
        const cv = document.createElement("canvas");
        cv.width = W;
        cv.height = H;
        const ctx = cv.getContext("2d"),
          out = ctx.createImageData(W, H);
        for (let p = 0; p < data.length; p++) {
          out.data.set(r.pal[data[p]].c, p * 4);
          out.data[p * 4 + 3] = 255;
        }
        ctx.putImageData(out, 0, 0);
        return cv.toDataURL().split(",")[1];
      };
      const before = image(cm),
        expected = structuredClone(r),
        direct = Paintability.resolveMicrofields(expected, measure, refresh),
        actual = await runPaintabilityBatch(r, {}, "micro");
      return {
        same: actual.cm.every((v, i) => v === expected.cm[i]),
        before,
        after: image(actual.cm),
        report: actual.step,
        untouched:
          r.cm[29 * W + 29] === 2 &&
          PBN.facets(r.cm, W, H).fields.some((f) => f.area === 2),
        directGrow: direct.resolvedByGrow,
      };
    });
    assert.equal(result.same, true);
    assert.equal(result.untouched, true);
    assert.equal(result.report.after.nonManualSingletons, 0);
    assert.equal(result.report.resolvedByGrow, 1);
    assert.equal(result.directGrow, 1);
    const out = path.resolve(
      __dirname,
      "../benchmark/outputs/semantic-microfield",
    );
    fs.mkdirSync(out, { recursive: true });
    for (const key of ["before", "after"])
      fs.writeFileSync(
        path.join(out, "synthetic-eye-" + key + ".png"),
        Buffer.from(result[key], "base64"),
      );
    fs.writeFileSync(
      path.join(out, "synthetic-eye.json"),
      JSON.stringify(result.report, null, 2),
    );
    console.log(
      "PASS semantic worker: real-font pupil growth, main/worker parity, caller buffers preserved.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
