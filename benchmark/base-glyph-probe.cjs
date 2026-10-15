// Calibration on a frozen private prepared raster, native glyph QA, no gallery
// or detection/contour reruns. Writes scalar evidence only outside outputs.
const fs = require("node:fs"),
  os = require("node:os"),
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
const groups = process.argv.includes("--group-glyph");
const accounts = process.argv.includes("--source-account");
const texture = process.argv.includes("--texture");
const anchors = process.argv.includes("--feature-anchor");
if ([tradeoff, groups, accounts, texture, anchors].filter(Boolean).length > 1)
  throw Error("Choose one calibration policy");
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
      const hostFreeMemoryBefore = os.freemem();
      const r = await p.evaluate(
        async ({
          saved,
          weight,
          tradeoff,
          groups,
          accounts,
          texture,
          anchors,
        }) => {
          const original = decodeResult(saved),
            { W, H, px, pri, sourceRGB } = original,
            data = new Uint8ClampedArray(W * H * 4);
          for (let i = 0; i < W * H; i++) {
            data.set(sourceRGB.subarray(i * 3, i * 3 + 3), i * 4);
            data[i * 4 + 3] = 255;
          }
          const code = createPBN.toString(),
            pattern = /(opts.baseGlyphPriority !== false\s*\? )\d+(\s*: 1)/,
            anchorPattern = "if (!feature.supported) continue;",
            factory = anchors
              ? weight === 1
                ? code.replace(
                    anchorPattern,
                    "if (!feature.supported || !feature.pixels.some(p => r.a.id[p] === source)) continue;",
                  )
                : code
              : tradeoff || groups || accounts || texture
                ? code
                : code.replace(
                    pattern,
                    (_, before, after) => before + weight + after,
                  );
          if (!pattern.test(code))
            throw Error("Calibration substitution failed");
          if (anchors && code.split(anchorPattern).length !== 2)
            throw Error("Anchor calibration substitution failed");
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
              groupGlyphObjective: groups ? weight !== 1 : undefined,
              textureRegionCleanup: texture ? weight !== 1 : undefined,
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
            worked = await runPaintabilityBatch(r, {}, "consolidate", {
              reuseSourceAccount: accounts ? weight !== 1 : true,
            });
          r.cm.set(worked.cm);
          r.repairReferenceCM = worked.repairReferenceCM;
          r.repairState = worked.step.state;
          rf(r);
          const consolidationMs = performance.now() - t;
          const digest = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(
              JSON.stringify({
                cm: Array.from(r.cm),
                labels: r.labels,
                quality: r.quality,
              }),
            ),
          );
          return {
            weight,
            coreMs,
            consolidationMs,
            consolidatedHash: Array.from(new Uint8Array(digest))
              .map((v) => v.toString(16).padStart(2, "0"))
              .join(""),
            sourceAccountBuilds: worked.step.sourceAccountBuilds,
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
            groupGlyphChecks: core.stats.groupGlyphChecks,
            groupGlyphProofs: core.stats.groupGlyphProofs,
            textureCleanup: core.stats.textureCleanup,
            numberAware: r.fieldBudget.numberAware,
          };
        },
        { saved, weight, tradeoff, groups, accounts, texture, anchors },
      );
      r.hostFreeMemory = {
        beforeBytes: hostFreeMemoryBefore,
        afterBytes: os.freemem(),
        totalBytes: os.totalmem(),
      };
      if ((accounts || anchors) && records.length)
        assert.equal(
          r.consolidatedHash,
          records[0].consolidatedHash,
          "Equivalent optimization must preserve the entire map, primary labels and QA",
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
            idleSleepRequested:
              process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
            policy: anchors
              ? "Semantic live-anchor preflight in core: 1 scans full feature pixels before anchors; others check anchors directly. Consolidation uses the same current factory in both; full map/labels/QA digest must match."
              : texture
                ? "Weak texture cleanup: 1 off; others on, same supported texture instance, source/manual/measured guards and proven glyph union"
                : accounts
                  ? "Source account reuse within synchronous consolidation: 1 rebuilds each batch; others reuse with rollback invalidation; full map/labels/QA digest"
                  : groups
                    ? "Actual three-field same-paint glyph proof: 1 pair-only, others grouped; same source/manual/semantic gates"
                    : tradeoff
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
