const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const rows = [];
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const id of ["group-standard", "animal-portrait", "animal-scene"]) {
      const bytes = fs.readFileSync(
          "benchmark/outputs/region-quality/" + id + "-1-private.json",
        ),
        saved = JSON.parse(bytes);
      const q = await p.evaluate(
        ({ result: r }) => {
          const rgb = atob(r.sourceRGB64),
            data = new Uint8Array(r.W * r.H * 4);
          for (let i = 0; i < r.cm.length; i++) {
            for (let k = 0; k < 3; k++)
              data[i * 4 + k] = rgb.charCodeAt(i * 3 + k);
            data[i * 4 + 3] = 255;
          }
          const opts = {
            seed: r.seed,
            colors: r.nc,
            detail: r.dt,
            px: r.px,
            pri: Uint8Array.from(r.pri),
            palette: r.availablePalette,
            brushMm: r.brushMm,
            minFontPt: r.minFontPt,
            maxFacets: 100000,
            fieldBudgetMode: r.fieldBudget.mode,
            fieldBudgetLimit: r.fieldBudget.limit,
            sceneFaces: r.nf,
            sceneAnimals: Math.max(0, (r.fieldBudget.subjects || 0) - r.nf),
            minFacetPixels: 16,
            glyphFootprint: captureGlyphFootprint(r.nc, r.minFontPt, r.px),
          };
          const a = PBN.process(data, r.W, r.H, {
              ...opts,
              semanticScanReference: true,
            }),
            b = PBN.process(data, r.W, r.H, opts);
          const result = (v) => ({
            cm: Array.from(v.cm),
            palette: v.pal.map((p) => p.c),
            originalCM: Array.from(v.originalCM),
            microfields: v.stats.microfields,
            reduced: v.fieldBudget.reduced,
          });
          return { reference: result(a), current: result(b) };
        },
        { result: saved.result },
      );
      for (const v of [q.reference, q.current]) {
        assert.deepEqual(v.originalCM, saved.result.originalCM);
        assert.deepEqual(v.palette, saved.palette);
        assert.deepEqual(v.microfields, saved.result.stats.microfields);
        for (const key of [
          "merged",
          "conflicts",
          "budgetPixels",
          "budgetLoss",
          "earlyThinMerges",
          "earlyThinPixels",
        ])
          assert.equal(
            v.reduced[key],
            saved.result.fieldBudget.reduced[key],
            id + ":" + key,
          );
      }
      assert.deepEqual(q.current, q.reference);
      const row = {
        id,
        inputHash: hash(bytes),
        identicalCurrentVsFullScan: true,
        sameQuantizationAndMicrofieldBudgetDecisionsAsPhoto: true,
        coreMapHash: hash(JSON.stringify(q.current.cm)),
      };
      rows.push(row);
      console.log(JSON.stringify(row));
    }
    fs.writeFileSync(
      "benchmark/region-stage-verification.json",
      JSON.stringify(
        {
          scope:
            "Frozen prepared inputs from all three final real photos. Current Edge factory vs executable full-scan reference; exact entire early map/palette/original map, microfields and all budget counters/loss. Both match photographed source quantization, microfield and budget decisions. No new detection, contours or gallery; earlier photo timings retain their earlier build hash.",
          rows,
          currentHtmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
