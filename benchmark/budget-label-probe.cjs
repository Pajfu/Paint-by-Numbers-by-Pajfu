// Coarse budget-policy experiment only. Use actual Canvas labels after core;
// no detector or adaptive curves. Public output is scalar, inputs stay private.
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const cleanup = process.argv.includes("--cleanup");
const glyph = process.argv.includes("--glyph");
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
        ({ r, cleanup, glyph }) => {
          const rgb = atob(r.sourceRGB64),
            data = new Uint8Array(r.W * r.H * 4);
          for (let i = 0; i < r.cm.length; i++) {
            for (let k = 0; k < 3; k++)
              data[i * 4 + k] = rgb.charCodeAt(i * 3 + k);
            data[i * 4 + 3] = 255;
          }
          const samples = [];
          let prototype;
          if (!glyph) {
            const original = createPBN.toString(),
              updated = cleanup
                ? original
                    .replace(
                      "advisory && (color > 6 || n.priority >= 3)",
                      "advisory && (color > 12 || n.priority >= 3)",
                    )
                    .replace(
                      /maxMeanLoss: 1,\s*maxBoundaryMean: 5/,
                      "maxMeanLoss: 3, maxBoundaryMean: 8",
                    )
                : original.replace(
                    /f\.area\s*\*\s*\(0\.25 \+ nearest\)\s*\*\s*\(1 \+ f\.priority \/ 2\)/,
                    "$& * Math.min(1, (2*f.area/Math.max(1,f.perimeter))/(((opts.minFontPt||4.5)*25.4/72*.7+.3)*px/10))",
                  );
            if (
              original === updated ||
              (cleanup &&
                updated.includes("advisory && (color > 6 || n.priority >= 3)"))
            )
              throw Error("Prototype substitution missing");
            prototype = (0, eval)("(" + updated + ")")();
          } else prototype = PBN;
          const glyphFootprint = captureGlyphFootprint(r.nc, r.minFontPt, r.px);
          for (const labelAwareBudget of [false, true]) {
            const started = performance.now(),
              v = (labelAwareBudget ? prototype : PBN).process(data, r.W, r.H, {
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
                glyphFootprint:
                  glyph && labelAwareBudget ? glyphFootprint : undefined,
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
            refreshSemanticWarnings(trial);
            let delta = 0;
            for (let i = 0; i < v.cm.length; i++)
              delta += Math.sqrt(
                PBN.delta2(
                  PBN.lab(Array.from(v.sourceRGB.subarray(i * 3, i * 3 + 3))),
                  v.pal[v.cm[i]].l,
                ),
              );
            samples.push({
              experimental: labelAwareBudget,
              glyphChecks: v.fieldBudget.reduced.glyphChecks || 0,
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
        { r, cleanup, glyph },
      );
      rows.push({ id, inputHash: hash(bytes), samples: result });
      console.log(JSON.stringify(rows.at(-1)));
    }
    fs.writeFileSync(
      glyph
        ? "benchmark/budget-glyph-results.json"
        : cleanup
          ? "benchmark/early-cleanup-results.json"
          : "benchmark/budget-label-results.json",
      JSON.stringify(
        {
          scope: glyph
            ? "Measured widest native Canvas number/rotated 6/9 envelope plus existing 0.15mm margin. Positive integer-box occupancy proofs retained through whole-region unions. Missing certificate is a candidate preference, never a blocker. Same prepared input and actual post-core Canvas labels; no final contours/repair in this probe."
            : cleanup
              ? "Benchmark-only prototype: ordinary impossible-width strands use color delta<=12, positive original-source loss<=3 and removed source-boundary mean<=8 (existing budget constants); same 0.5% changed-pixel cap, semantic/manual locks, no brush/font/color changes. Exact current factory copy, two local constants substituted. Actual Canvas label QA after core, no final repair or contours. Not adopted."
              : "Experimental continuous physical width proxy used only to prioritize budget candidates. Same prepared raster/palette/pri; actual strong Canvas label QA immediately after core, before consolidation/repair. Not final photo/paintability validation. No color/font/brush/budget-cap changes.",
          adopted: glyph,
          glyphFootprintExperiment: glyph,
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
