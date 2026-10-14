// Calibration on a frozen private prepared raster, native glyph QA, no gallery
// or detection/contour reruns. Writes scalar evidence only outside outputs.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright");
const input = process.argv[2],
  output = process.argv[3];
if (!input || !output || !/^[a-z0-9-]+$/.test(output))
  throw Error("Usage: INPUT scalar-output-key");
const saved = JSON.parse(fs.readFileSync(input)).result;
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const loadedHtmlHash = hash(fs.readFileSync("malowanie-po-numerach.html"));
const tradeoff = process.argv.includes("--budget-tradeoff");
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
    const records = [];
    const weights = (process.argv[4] || "1,2,3,4,6").split(",").map(Number);
    if (!weights.every((v) => Number.isInteger(v) && v >= 1 && v <= 8))
      throw Error("Invalid calibration weights");
    for (const weight of weights) {
      const r = await p.evaluate(
        async ({ saved, weight, tradeoff }) => {
          const original = decodeResult(saved),
            { W, H, px, pri, sourceRGB } = original,
            data = new Uint8ClampedArray(W * H * 4);
          for (let i = 0; i < W * H; i++) {
            data.set(sourceRGB.subarray(i * 3, i * 3 + 3), i * 4);
            data[i * 4 + 3] = 255;
          }
          const code = createPBN.toString(),
            pattern = /(opts.baseGlyphPriority !== false\s*\? )\d+(\s*: 1)/,
            factory = tradeoff
              ? code
              : code.replace(
                  pattern,
                  (_, before, after) => before + weight + after,
                );
          if (!pattern.test(code))
            throw Error("Calibration substitution failed");
          const engine = new Function("return (" + factory + ")()")(),
            start = performance.now(),
            core = engine.process(data, W, H, {
              seed: original.seed,
              colors: original.nc,
              detail: original.dt,
              px,
              pri,
              semanticEvidence: original.semanticEvidence,
              faceDetails: true,
              palette: original.availablePalette,
              excluded: [],
              brushMm: original.brushMm,
              minFontPt: original.minFontPt,
              glyphFootprint: captureGlyphFootprint(
                original.nc,
                original.minFontPt,
                px,
              ),
              glyphFootprints: captureGlyphFootprints(
                original.nc,
                original.minFontPt,
                px,
              ),
              maxFacets: 100000,
              fieldBudgetMode: original.fieldBudget.mode,
              fieldBudgetLimit: original.fieldBudget.limit,
              sceneFaces: original.nf,
              sceneAnimals: original.nf ? 0 : original.fieldBudget.subjects,
              minFacetPixels: 16,
              numberBudgetTradeoff: tradeoff ? weight !== 1 : undefined,
            });
          const coreMs = performance.now() - start;
          if (!core.originalCM.every((c, i) => c === original.originalCM[i]))
            throw Error("Frozen quantization differs");
          const r = {
            W,
            H,
            px,
            pri,
            cm: core.cm,
            pal: core.pal,
            sourceRGB,
            originalCM: core.originalCM,
            semanticEvidence: original.semanticEvidence,
            brushMm: original.brushMm,
            minFontPt: original.minFontPt,
            smoothing: original.smoothing,
            toleranceMm: original.toleranceMm,
            fieldBudget: core.fieldBudget,
          };
          rf(r);
          selectBudgetCandidate(r, core.budgetCandidate);
          const before = {
            fields: r.a.n,
            missing: r.quality.unresolvedLabels,
            blocking: Paintability.diagnose(r).blockingTotal,
            missingByPriority: Object.fromEntries(
              [...new Set(r.quality.fields.map((f) => f.semanticImportance))]
                .sort((a, b) => a - b)
                .map((tag) => [
                  tag,
                  r.quality.fields.filter(
                    (f) => f.unresolvedLabel && f.semanticImportance === tag,
                  ).length,
                ]),
            ),
          };
          const t = performance.now(),
            worked = await runPaintabilityBatch(r, {}, "consolidate");
          r.cm.set(worked.cm);
          r.repairReferenceCM = worked.repairReferenceCM;
          r.repairState = worked.step.state;
          rf(r);
          return {
            weight,
            coreMs,
            consolidationMs: performance.now() - t,
            before,
            after: {
              fields: r.a.n,
              missing: r.quality.unresolvedLabels,
              blocking: Paintability.diagnose(r).blockingTotal,
            },
            accepted: worked.step.accepted,
            sourceBudget: core.stats.sourceBudget,
            stageTimings: core.stats.stageTimings,
            budgetCleanup: core.fieldBudget.reduced,
            numberAware: r.fieldBudget.numberAware,
          };
        },
        { saved, weight, tradeoff },
      );
      records.push(r);
      console.log(JSON.stringify(r));
      fs.writeFileSync(
        path.join(__dirname, output + "-results.json"),
        JSON.stringify(
          {
            scope:
              "Frozen prepared raster calibration only: native core and consolidation, not whole generation or final contour certificate",
            sourceRGBHash: hash(Buffer.from(saved.sourceRGB64, "base64")),
            htmlHash: loadedHtmlHash,
            policy: tradeoff
              ? "Number budget candidate: weight 1 requires source improvement, others permit cumulative bounded source tradeoff before actual glyph QA"
              : "Base glyph preference",
            records,
          },
          null,
          2,
        ) + "\n",
      );
    }
    assert(
      records.every((r) => r.before.fields > 0 && Number.isFinite(r.coreMs)),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
