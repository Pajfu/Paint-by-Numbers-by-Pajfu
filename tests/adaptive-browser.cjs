const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const rows = [],
    began = performance.now();
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    assert.equal(await page.locator("#smoothing").inputValue(), "adaptive");
    assert.equal(await page.locator("#tolerance-mm").inputValue(), "1.2");
    for (const [px, toleranceMm] of [
      [20, 0.4],
      [40, 0.4],
      [40, 1.2],
    ]) {
      const result = await page.evaluate(
        async ({ px, toleranceMm }) => {
          const W = 6 * px,
            H = W,
            cm = Uint8Array.from({ length: W * H }, (_, i) => {
              const x = i % W,
                y = Math.floor(i / W);
              if ((x - 1.7 * px) ** 2 + (y - 1.6 * px) ** 2 < (px * 0.4) ** 2)
                return 2;
              return x < px * (3 + 0.65 * Math.sin(y / px)) ? 0 : 1;
            });
          const r = {
            W,
            H,
            px,
            cm,
            size: "45x45",
            land: false,
            smoothing: "adaptive",
            toleranceMm,
            minFontPt: 4.5,
            brushMm: 1,
            pal: [80, 180, 230].map((v, i) => ({
              id: "paint" + i,
              c: [v, v, v],
            })),
            numberById: { paint0: 6, paint1: 9, paint2: 3 },
          };
          rf(r);
          const before = JSON.stringify({
              cm: Array.from(r.cm),
              num: r.numberById,
              labels: r.labels,
              extra: r.extraLabels,
            }),
            baseline = JSON.stringify(r.geometry.paths);
          await prepareAdaptiveContours(r);
          const curve = JSON.stringify(r.geometry),
            state = r.adaptiveState;
          rf(r);
          const cacheReused =
            r.adaptiveState === state && JSON.stringify(r.geometry) === curve;
          const output = svgDocument(r),
            doc = new DOMParser().parseFromString(output, "image/svg+xml"),
            openingMetadata = JSON.parse(
              doc.querySelector("metadata").textContent,
            ).vectorBrushOpening,
            coreMetadata = JSON.parse(
              doc.querySelector("metadata").textContent,
            ).vectorBrushCore,
            fills = [...doc.querySelectorAll("#kolory path")].map((p) =>
              p.getAttribute("d"),
            ),
            strokes = [...doc.querySelectorAll("#kontury path")].map((p) =>
              p.getAttribute("d"),
            );
          const used = [],
            Original = globalThis.Path2D;
          globalThis.Path2D = class extends Original {
            constructor(d) {
              super(d);
              used.push(d);
            }
          };
          try {
            paint(r, 1, "painted");
          } finally {
            globalThis.Path2D = Original;
          }
          const exactRenderPaths =
            fills.every(
              (d, i) => d === r.geometry.faceData[i] && used.includes(d),
            ) &&
            JSON.stringify(strokes) === JSON.stringify(r.geometry.chainData) &&
            used.includes(strokes.join(""));
          const saved = resultData(r),
            malicious = structuredClone(saved);
          malicious.adaptiveState = structuredClone(state);
          malicious.adaptiveState.geometry.faceData[0] = "M0 0L1 0L1 1Z";
          malicious._adaptiveBaselineKey = state.key;
          const restored = decodeResult(malicious),
            discardedExternalCache =
              !restored.adaptiveState && !restored._adaptiveBaselineKey;
          rf(restored);
          await prepareAdaptiveContours(restored);
          const roundtrip = JSON.stringify(restored.geometry) === curve;
          r.protect = new Uint8Array(W * H);
          r.protect[0] = 1;
          rf(r);
          const invalidated = !r.adaptiveState && !r.geometry.adaptive;
          const protectedRaw = r.geometry.chains
            .filter((c) => c.left === r.a.id[0] || c.right === r.a.id[0])
            .every((c) => JSON.stringify(c.points) === JSON.stringify(c.raw));
          const protectedPaths = r.geometry.chains.map((c) => c.points);
          await prepareAdaptiveContours(r);
          const protectedSnapshot = adaptiveSnapshot({
            ...r,
            geometry: r.geometry,
          });
          const fallbackReport = r.adaptiveState?.report;
          const data = {
            px,
            toleranceMm,
            changed: baseline !== JSON.stringify(state.geometry.paths),
            curves: state.geometry.chainData.filter((d) => d.includes("C"))
              .length,
            status: state ? "adaptive" : r.smoothingStatus,
            cacheReused,
            exactRenderPaths,
            coreMetadata,
            openingMetadata,
            unchangedMapAndNumbers:
              before ===
              JSON.stringify({
                cm: Array.from(r.cm),
                num: r.numberById,
                labels: r.labels,
                extra: r.extraLabels,
              }),
            roundtrip,
            discardedExternalCache,
            cacheExcludedFromSave: !Object.hasOwn(saved, "adaptiveState"),
            invalidated,
            protectedRaw,
            protectedUnchanged: r.geometry.chains.every(
              (c, i) =>
                !(c.left === r.a.id[0] || c.right === r.a.id[0]) ||
                JSON.stringify(c.points) === JSON.stringify(protectedPaths[i]),
            ),
            protectedFields: protectedSnapshot.lockedFields.length,
            protectedFallbacks: fallbackReport?.manualEdges,
            unresolved: r.labels.filter((l) => l.unresolved).length,
            report: state.report,
            liveBuffers: r.cm.byteLength === W * H,
            workerCleared: engineWorker === null && pendingEngine === null,
          };
          R = r;
          return data;
        },
        { px, toleranceMm },
      );
      for (const key of [
        "changed",
        "cacheReused",
        "exactRenderPaths",
        "unchangedMapAndNumbers",
        "roundtrip",
        "discardedExternalCache",
        "cacheExcludedFromSave",
        "invalidated",
        "protectedRaw",
        "protectedUnchanged",
        "liveBuffers",
        "workerCleared",
      ])
        assert.equal(result[key], true, `${px} ${key}`);
      assert(
        result.curves > 0 &&
          result.protectedFields > 0 &&
          result.protectedFallbacks > 0,
      );
      assert.equal(result.unresolved, 0);
      assert.equal(result.report.brushCores.brushMm, 1);
      assert.deepEqual(
        result.coreMetadata.counts,
        result.report.brushCores.counts,
      );
      assert.match(result.coreMetadata.scope, /tails, necks.*not certified/);
      assert.deepEqual(
        result.openingMetadata.counts,
        result.report.brushOpening.opening.counts,
      );
      assert.match(result.openingMetadata.scope, /warnings do not block/);
      assert.equal(result.report.brushOpening.opening.counts.unknown, 0);
      assert.equal(
        result.report.brushCores.counts.fits,
        result.report.brushCores.fields.length,
      );
      assert(result.report.timings.vectorBrushCoreMs >= 0);
      rows.push(result);
    }
    const narrowCorePolicy = await page.evaluate(async () => {
      const px = 20,
        W = 160,
        H = 90,
        cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = i % W,
            y = Math.floor(i / W),
            edge = 20 + Math.floor(x * 0.3);
          return x > 10 && x < 150 && y >= edge && y < edge + 4 ? 1 : 0;
        }),
        r = {
          W,
          H,
          px,
          cm,
          size: "45x55",
          smoothing: "adaptive",
          toleranceMm: 0.6,
          minFontPt: 4.5,
          brushMm: 1,
          pal: [
            { id: "a", c: [90, 90, 90] },
            { id: "b", c: [160, 160, 160] },
          ],
          numberById: { a: 1, b: 7 },
        };
      rf(r);
      const field = r.a.fields.find((f) => f.color === 1).id,
        frozen = JSON.stringify({
          cm: Array.from(r.cm),
          labels: r.labels,
          extra: r.extraLabels,
        }),
        oldWouldLock =
          (2 * r.a.best[field] * 10) / px <= r.brushMm + 2 * r.toleranceMm,
        unlocked = !adaptiveSnapshot(r).lockedFields.includes(field);
      await prepareAdaptiveContours(r);
      const preserved =
          frozen ===
          JSON.stringify({
            cm: Array.from(r.cm),
            labels: r.labels,
            extra: r.extraLabels,
          }),
        report = r.adaptiveState?.report;
      const noLabel = {
        ...r,
        labels: r.labels.map((l) =>
          l.r === field ? { ...l, unresolved: true } : l,
        ),
      };
      const missingLocked =
        adaptiveSnapshot(noLabel).lockedFields.includes(field);
      const largerBrushLocked = adaptiveSnapshot({
        ...r,
        brushMm: 1.5,
      }).lockedFields.includes(field);
      r.protect = new Uint8Array(cm.length);
      r.protect[r.a.pos[field]] = 1;
      const manualLocked = adaptiveSnapshot(r).lockedFields.includes(field);
      return {
        oldWouldLock,
        unlocked,
        preserved,
        missingLocked,
        largerBrushLocked,
        manualLocked,
        status: r.smoothingStatus,
        unresolved: r.quality.unresolvedLabels,
        attempts: report?.counts.structureTrials,
        baseline: report?.guardTimings.baselineMs,
        final: report?.guardTimings.finalMs,
        accepted: report?.accepted,
        fallback: report?.fallback,
      };
    });
    for (const k of [
      "oldWouldLock",
      "unlocked",
      "preserved",
      "missingLocked",
      "largerBrushLocked",
      "manualLocked",
    ])
      assert.equal(narrowCorePolicy[k], true, k);
    assert.equal(narrowCorePolicy.status, "adaptive");
    assert.equal(narrowCorePolicy.unresolved, 0);
    assert(
      narrowCorePolicy.attempts > 0 &&
        narrowCorePolicy.baseline >= 0 &&
        narrowCorePolicy.final >= 0,
    );
    // Feasible alternatives may pass; impossible fits must retain their baseline.
    assert.equal(narrowCorePolicy.accepted + narrowCorePolicy.fallback, 1);
    const finalProduction = await page.evaluate(async () => {
      const px = 40,
        W = 5 * px,
        H = 3 * px,
        cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = i % W,
            y = Math.floor(i / W);
          return (((x > 10 && x < 80) || (x > 120 && x < 190)) &&
            y > 10 &&
            y < 110) ||
            (x >= 80 && x <= 120 && Math.abs(y - 60) <= 1)
            ? 1
            : 0;
        }),
        r = {
          W,
          H,
          px,
          cm,
          size: "45x45",
          smoothing: "adaptive",
          toleranceMm: 0.4,
          minFontPt: 4.5,
          brushMm: 1,
          repeatLobeNumbers: true,
          pal: [80, 180].map((v, i) => ({ id: "paint" + i, c: [v, v, v] })),
          numberById: { paint0: 1, paint1: 6 },
        };
      await prepareProduction(r); // Includes final contour worker exactly once.
      const state = r.adaptiveState;
      rf(r); // gen() does this once more before publishing.
      R = r;
      const downloads = [],
        previousDownload = dl;
      dl = (blob, name) =>
        downloads.push({ type: blob.type, bytes: blob.size, name });
      try {
        await exportPNG("tpl", "adaptive-test");
      } finally {
        dl = previousDownload;
      }
      return {
        status: r.smoothingStatus,
        cachedFinal: r.adaptiveState === state,
        ready: productionReady(r, true),
        extraLabels: r.extraLabels.length,
        frozenLabels: state?.report.frozenLabels,
        primaryLabels: r.labels.length,
        neckSkipped: r.neckRepair.stopReason === "repeatedLabelsRequested",
        downloads,
        svgCurves: svgDocument(r).includes("C"),
      };
    });
    assert.equal(finalProduction.status, "adaptive");
    const legacyChoice = await page.evaluate(async () => {
      const saved = resultData(R);
      saved.smoothing = "strong";
      saved.toleranceMm = 0.4;
      saved.generationTiming = { totalMs: -1 };
      const r = decodeResult(structuredClone(saved));
      rf(r);
      await prepareAdaptiveContours(r);
      return {
        mode: r.smoothing,
        tolerance: r.toleranceMm,
        adaptive: !!r.geometry.adaptive,
        invalidTimingDiscarded: !r.generationTiming,
      };
    });
    assert.deepEqual(legacyChoice, {
      mode: "strong",
      tolerance: 0.4,
      adaptive: false,
      invalidTimingDiscarded: true,
    });
    assert.equal(finalProduction.cachedFinal, true);
    assert.equal(finalProduction.ready, true);
    assert.equal(finalProduction.neckSkipped, true);
    assert(finalProduction.extraLabels > 0);
    assert.equal(
      finalProduction.frozenLabels,
      finalProduction.primaryLabels + finalProduction.extraLabels,
    );
    assert.equal(finalProduction.downloads.length, 1);
    assert.equal(finalProduction.downloads[0].type, "image/png");
    assert(finalProduction.downloads[0].bytes > 0 && finalProduction.svgCurves);
    const cancellation = await page.evaluate(async () => {
      const before = R,
        beforeData = JSON.stringify(resultData(R)),
        pending = { ...R, smoothing: "adaptive", toleranceMm: 0.6 };
      rf(pending);
      const p = prepareAdaptiveContours(pending).then(
        () => "resolved",
        (e) => e.message,
      );
      while (!engineWorker)
        await new Promise((resolve) => setTimeout(resolve, 0));
      cancelOperation();
      const message = await p;
      return {
        cancelled: message.includes("Anulowano"),
        untouched: R === before && JSON.stringify(resultData(R)) === beforeData,
        noPublishedGeometry: !pending.adaptiveState,
        cleared: engineWorker === null && pendingEngine === null,
      };
    });
    assert.deepEqual(cancellation, {
      cancelled: true,
      untouched: true,
      noPublishedGeometry: true,
      cleared: true,
    });
    const staleInput = await page.evaluate(async () => {
      const candidate = {
        ...R,
        smoothing: "adaptive",
        toleranceMm: 0.6,
        protect: R.protect?.slice() || new Uint8Array(R.cm.length),
      };
      rf(candidate);
      const job = prepareAdaptiveContours(candidate);
      while (!engineWorker)
        await new Promise((resolve) => setTimeout(resolve, 0));
      candidate.protect[1] ^= 1; // outside normal UI, exercise the commit gate
      await job;
      return {
        rejected: !candidate.adaptiveState,
        reason: candidate.adaptiveError,
        cleared: engineWorker === null,
      };
    });
    assert.equal(staleInput.rejected, true);
    assert.equal(staleInput.cleared, true);
    assert.match(staleInput.reason, /Geometria zmieniła/);
    const hashes = Object.fromEntries(
      [
        "scripts/contour-bundle.cjs",
        "scripts/build.cjs",
        "src/export/adaptive.js",
        "src/export/vector.js",
        "src/engine/core.js",
        "src/modules.json",
        "malowanie-po-numerach.html",
        "src/app/project.js",
        "src/template.html",
        "tests/adaptive-browser.cjs",
        ...fs
          .readdirSync(path.join(__dirname, "../src/engine/contours"))
          .map((f) => "src/engine/contours/" + f),
      ].map((f) => [
        f,
        crypto
          .createHash("sha256")
          .update(fs.readFileSync(path.join(__dirname, "..", f)))
          .digest("hex"),
      ]),
    );
    fs.writeFileSync(
      path.join(__dirname, "../benchmark/adaptive-integration-results.json"),
      JSON.stringify(
        {
          scope:
            "Actual offline portable app, Edge Blob Worker, two physical scales. Same exact curve paths in Canvas and SVG, holes/labels/manual/cache/project/cancellation; synthetic, no photo or vector brush certification.",
          hashes,
          rows,
          cancellation,
          staleInput,
          finalProduction,
          narrowCorePolicy,
          totalMs: performance.now() - began,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS adaptive integration: curves, shared Canvas/SVG, labels, holes, manual, cache, project and cancellation.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
