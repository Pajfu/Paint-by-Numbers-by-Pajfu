const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const baselineIndex = process.argv.indexOf("--baseline"),
  baseline = baselineIndex < 0 ? null : process.argv[baselineIndex + 1];
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const pages = [],
    errors = [];
  try {
    for (const file of [baseline, "malowanie-po-numerach.html"].filter(
      Boolean,
    )) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      });
      pages.push(page);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("file:///" + path.resolve(file).replaceAll("\\", "/"));
      await page.evaluate(() => {
        window.makeQualityFixture = async (blocked) => {
          const W = 480,
            H = 360,
            cm = Uint8Array.from(
              { length: W * H },
              (_, i) =>
                (Math.floor((i % W) / 40) +
                  Math.floor(Math.floor(i / W) / 40)) %
                3,
            );
          if (blocked) for (let y = 45; y < 75; y++) cm[y * W + 95] = 1;
          R = {
            exportOrigin: {
              version: 1,
              patternId: "00000000-0000-4000-8000-000000000003",
              createdAt: "2026-10-19T00:00:00.000Z",
            },
            W,
            H,
            cm,
            px: 20,
            size: "45x55",
            land: false,
            minFontPt: 4.5,
            brushMm: 1,
            toleranceMm: 0,
            smoothing: "off",
            pri: new Uint8Array(W * H),
            pal: [
              [60, 60, 60],
              [210, 210, 210],
              [130, 150, 170],
            ].map((c) => ({ c, on: true, l: lab(...c) })),
          };
          hist = [];
          redoStack = [];
          rf(R);
          $("fr").checked = false;
          tabTo("pv");
          issueInspector.open = blocked;
          await tick();
        };
        window.measureQualityRefresh = () => {
          const facets = PBN.facets,
            diagnose = Paintability.diagnose,
            semantic = refreshSemanticWarnings;
          let facetCalls = 0,
            diagnoseCalls = 0,
            semanticCalls = 0;
          PBN.facets = (...a) => {
            facetCalls++;
            return facets(...a);
          };
          Paintability.diagnose = (...a) => {
            diagnoseCalls++;
            return diagnose(...a);
          };
          refreshSemanticWarnings = (...a) => {
            semanticCalls++;
            return semantic(...a);
          };
          const start = performance.now();
          try {
            rpv();
          } finally {
            PBN.facets = facets;
            Paintability.diagnose = diagnose;
            refreshSemanticWarnings = semantic;
          }
          return {
            ms: performance.now() - start,
            facetCalls,
            diagnoseCalls,
            semanticCalls,
          };
        };
        window.qualitySnapshot = () => {
          let svg;
          try {
            svg = svgDocument(R);
          } catch (error) {
            svg = error.message;
          }
          return {
            diagnostic: R.paintabilityDiagnostic,
            quality: R.quality,
            svg,
            pixels: $("pv").toDataURL(),
            ui: [
              "quality-detail",
              "quality-title",
              "quality-metrics",
              "quality-blockers",
              "quality-warnings",
              "problem-description",
              "export-state",
            ].map((id) => $(id).textContent),
            problems: [...$("problem-field").options].map((o) => [
              o.value,
              o.textContent,
            ]),
            className: $("quality").className,
          };
        };
      });
    }
    const current = pages.at(-1),
      rows = [];
    for (const blocked of [false, true]) {
      const measurements = [];
      for (const page of pages) {
        await page.evaluate((blocked) => makeQualityFixture(blocked), blocked);
        const counts = await page.evaluate(() => measureQualityRefresh()),
          snapshot = await page.evaluate(() => qualitySnapshot());
        measurements.push({ counts, snapshot });
      }
      const after = measurements.at(-1);
      assert.equal(
        after.counts.diagnoseCalls,
        1,
        "One preview refresh must diagnose only once, including open inspector",
      );
      assert.equal(
        after.counts.facetCalls,
        1,
        "Keep one fresh microfield check for readiness",
      );
      assert.equal(after.counts.semanticCalls, 1);
      assert.equal(after.snapshot.diagnostic.blockingTotal > 0, blocked);
      if (baseline)
        assert.deepEqual(
          after.snapshot,
          measurements[0].snapshot,
          "Before/after QA, cards, inspector, rendered pixels and SVG must match",
        );
      // Warm every renderer, then alternate A/B/B/A twice. Timings concern only
      // the synchronous preview refresh, never generation or real-photo quality.
      for (const page of pages)
        await page.evaluate(() => {
          for (let i = 0; i < 3; i++) measureQualityRefresh();
        });
      const samples = pages.map(() => []),
        order = baseline ? [0, 1, 1, 0, 0, 1, 1, 0] : [0, 0];
      for (const index of order) {
        const batch = await pages[index].evaluate(() =>
          Array.from({ length: 5 }, () => measureQualityRefresh().ms),
        );
        samples[index].push(...batch);
      }
      rows.push({
        blocked,
        fields: after.snapshot.quality.facets,
        counts: measurements.map((m) => m.counts),
        samplesMs: samples,
        summary: samples.map((ms) => ({
          meanMs: ms.reduce((a, b) => a + b, 0) / ms.length,
          medianMs: ms.slice().sort((a, b) => a - b)[ms.length >> 1],
        })),
        exactBaseline: baseline ? true : null,
        svgHash: hash(after.snapshot.svg),
        previewHash: hash(after.snapshot.pixels),
      });
    }
    const freshness = await current.evaluate(() => {
      issueInspector.open = false;
      const check = () => {
        const original = Paintability.diagnose;
        let calls = 0;
        Paintability.diagnose = (...a) => {
          calls++;
          return original(...a);
        };
        try {
          rpv();
        } finally {
          Paintability.diagnose = original;
        }
        return { calls, diagnostic: JSON.stringify(R.paintabilityDiagnostic) };
      };
      const first = check();
      R.repairBlocked = {
        [R.a.fields.find((f) => R.quality.fields[f.id].unresolvedLabel).id]: [
          "noSafeMerge",
        ],
      };
      const changedBlocked = check();
      R.protect = new Uint8Array(R.cm.length).fill(1);
      const changedManual = check();
      let exception = false;
      try {
        withPreviewReview(R, () => {
          productionProblems(R);
          throw Error("controlled render failure");
        });
      } catch {
        exception = true;
      }
      const afterFailure = check();
      // Public readiness/export must ignore any active preview review, even
      // when an in-place map edit has not refreshed the derived graph yet.
      R.protect = null;
      R.cm.fill(0);
      rf(R);
      const freshExport = withPreviewReview(R, () => {
        const wasReady = productionReadiness(R, true);
        R.cm[R.W + 1] = 1;
        let svgBlocked = false;
        try {
          svgDocument(R);
        } catch {
          svgBlocked = true;
        }
        return { wasReady, ready: productionReady(R, true), svgBlocked };
      });
      rf(R);
      const diagnose = Paintability.diagnose;
      let nestedCalls = 0;
      Paintability.diagnose = (...a) => {
        nestedCalls++;
        return diagnose(...a);
      };
      try {
        withPreviewReview(R, () => {
          productionProblems(R);
          const other = { ...R };
          withPreviewReview(other, () => {
            productionProblems(other);
            productionProblems(other);
          });
          productionProblems(R);
        });
        productionProblems(R);
      } finally {
        Paintability.diagnose = diagnose;
      }
      redoStack.push(editSnapshot());
      const beforeNoop = {
        history: hist.length,
        redo: redoStack.length,
        geometry: R.geometry,
        cm: R.cm.slice(),
      };
      const source = R.a.fields[0].color;
      apply(0, source);
      const originalPrompt = window.prompt;
      selCol = hex(R.pal[source].c);
      window.prompt = () => selCol.toUpperCase();
      try {
        $("global-color").onclick();
      } finally {
        window.prompt = originalPrompt;
      }
      return {
        first,
        changedBlocked,
        changedManual,
        afterFailure,
        exception,
        freshExport,
        noOp:
          hist.length === beforeNoop.history &&
          redoStack.length === beforeNoop.redo &&
          R.geometry === beforeNoop.geometry &&
          R.cm.every((c, i) => c === beforeNoop.cm[i]),
        cleared: previewReview === null,
        nestedCalls,
      };
    });
    assert(
      [
        freshness.first,
        freshness.changedBlocked,
        freshness.changedManual,
        freshness.afterFailure,
      ].every((s) => s.calls === 1),
    );
    assert.notEqual(
      freshness.first.diagnostic,
      freshness.changedBlocked.diagnostic,
    );
    assert.notEqual(
      freshness.changedBlocked.diagnostic,
      freshness.changedManual.diagnostic,
    );
    assert(freshness.exception && freshness.cleared && freshness.noOp);
    assert.equal(
      freshness.nestedCalls,
      3,
      "Nested results must not share diagnostics, and the next outside call must be fresh",
    );
    assert.deepEqual(freshness.freshExport, {
      wasReady: true,
      ready: false,
      svgBlocked: true,
    });
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/quality-refresh-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native Edge synchronous preview refresh. Optional paired baseline, two A/B/B/A cycles per fixture; not whole generation or photo speedup. Full QA/export remain fresh.",
          htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
          baselineHash: baseline ? hash(fs.readFileSync(baseline)) : null,
          rows,
          freshness: {
            mutationChecks: true,
            exceptionCleanup: true,
            freshExport: true,
            noOp: true,
          },
          passed: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS quality refresh: one diagnosis/semantic/microfield check, same UI/Canvas/SVG, fresh mutations/exports, scope cleanup, no-op edits.",
    );
    for (const row of rows)
      console.log(
        JSON.stringify({
          blocked: row.blocked,
          fields: row.fields,
          counts: row.counts,
          summary: row.summary,
        }),
      );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
