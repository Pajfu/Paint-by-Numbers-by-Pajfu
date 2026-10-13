// Coarse budget-policy experiment only. Use actual Canvas labels after core;
// no detector or adaptive curves. Public output is scalar, inputs stay private.
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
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
        r = JSON.parse(bytes).result;
      const result = await p.evaluate(
        ({ r }) => {
          const rgb = atob(r.sourceRGB64),
            data = new Uint8Array(r.W * r.H * 4);
          for (let i = 0; i < r.cm.length; i++) {
            for (let k = 0; k < 3; k++)
              data[i * 4 + k] = rgb.charCodeAt(i * 3 + k);
            data[i * 4 + 3] = 255;
          }
          const samples = [];
          const glyphFootprint = captureGlyphFootprint(r.nc, r.minFontPt, r.px);
          for (const labelAwareBudget of [false, true]) {
            const started = performance.now(),
              v = PBN.process(data, r.W, r.H, {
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
                glyphFootprint: glyphFootprint,
                glyphFootprints: labelAwareBudget
                  ? captureGlyphFootprints(r.nc, r.minFontPt, r.px)
                  : undefined,
              });
            const coreMs = performance.now() - started,
              trial = {
                ...v,
                size: r.size,
                land: r.land,
                brushMm: r.brushMm,
                minFontPt: r.minFontPt,
                smoothing: "strong",
                toleranceMm: 1.2,
                semanticEvidence: r.semanticEvidence,
              };
            rf(trial);
            if (labelAwareBudget)
              selectBudgetCandidate(trial, v.budgetCandidate);
            refreshSemanticWarnings(trial);
            let delta = 0;
            for (let i = 0; i < trial.cm.length; i++)
              delta += Math.sqrt(
                PBN.delta2(
                  PBN.lab(Array.from(v.sourceRGB.subarray(i * 3, i * 3 + 3))),
                  trial.pal[trial.cm[i]].l,
                ),
              );
            samples.push({
              experimental: labelAwareBudget,
              choice: trial.fieldBudget.numberAware || null,
              glyphChecks: trial.fieldBudget.reduced.glyphChecks || 0,
              earlyThinMerges: v.stats.earlyThinMerges,
              coreMs,
              fields: trial.a.n,
              unresolved: trial.quality.unresolvedLabels,
              hard: Paintability.microfieldMetrics(trial)
                .remainingHardMicrofields,
              meanDeltaE: delta / v.cm.length,
              semanticWarnings: trial.semanticWarnings,
              brushFraction: trial.quality.brushInaccessibleFraction,
            });
          }
          return samples;
        },
        { r },
      );
      rows.push({ id, inputHash: hash(bytes), samples: result });
      console.log(JSON.stringify(rows.at(-1)));
    }
    fs.writeFileSync(
      "benchmark/number-aware-results.json",
      JSON.stringify(
        {
          scope:
            "Guarded number-aware budget on frozen prepared inputs: existing baseline retained unless an alternate source-safe map improves actual native Canvas glyph QA without new important/manual label failures or semantic warnings. Final numbering stays post-budget. No re-detection or final repair/contours in this probe. Source semantic weighted delta is measured, not constrained to improve.",
          adopted: true,
          glyphFootprintExperiment: true,
          rows,
          htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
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
