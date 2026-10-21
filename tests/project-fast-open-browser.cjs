const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    checks = [];
  try {
    const url = pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
      p = await browser.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => (d.type() === "confirm" ? d.accept() : d.dismiss()));
    await p.goto(url);
    await p.evaluate(require("./helpers/synthetic-canvas.cjs"));
    const baseline = await p.evaluate(async () => {
      const W = 120,
        H = 100,
        cm = Uint8Array.from({ length: W * H }, (_, i) =>
          i % W < 40 + 5 * Math.sin(Math.floor(i / W) / 20)
            ? 0
            : i % W < 80 + 5 * Math.sin(Math.floor(i / W) / 20)
              ? 1
              : 2,
        );
      R = {
        W,
        H,
        cm,
        px: 20,
        size: fixtureCanvas(W, H, 20),
        land: false,
        originalCM: cm.slice(),
        repairReferenceCM: cm.slice(),
        pri: new Uint8Array(cm.length),
        protect: new Uint8Array(cm.length),
        smoothing: "adaptive",
        toleranceMm: 1.2,
        minFontPt: 4.5,
        brushMm: 1,
        pal: [
          [70, 70, 70],
          [210, 210, 210],
          [70, 130, 90],
        ].map((c, i) => ({ c, id: "paint" + i, on: true })),
        numberById: { paint0: 6, paint1: 9, paint2: 3 },
      };
      R.protect[0] = 1;
      R.sourceRGB = new Uint8Array(cm.length * 3);
      for (let i = 0; i < cm.length; i++)
        R.sourceRGB.set(R.pal[cm[i]].c, i * 3);
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      c.naturalWidth = W;
      c.naturalHeight = H;
      orig = orig0 = img = c;
      $("dt").value = "3";
      $("fr").checked = false;
      hist = [];
      redoStack = [];
      rf(R);
      await prepareAdaptiveContours(R);
      tabTo("pv");
      rememberEdit();
      const saved = projectData();
      if (!saved.result.contourCache) throw Error("Missing saved curves");
      return {
        saved,
        svg: svgDocument(R, false),
        labels: JSON.stringify(R.labels),
        history: hist.length,
        preview: validProjectPreview(saved.preview),
        map: Array.from(R.cm),
      };
    });
    assert(baseline.preview);
    assert(
      !baseline.saved.result.geometry && !baseline.saved.result.adaptiveState,
    );
    const context = await browser.newContext(),
      fresh = await context.newPage();
    await fresh.goto(url);
    await fresh.evaluate(require("./helpers/synthetic-canvas.cjs"));
    const restored = await fresh.evaluate(async (saved) => {
      fixtureCanvas(saved.result.W, saved.result.H, saved.result.px);
      window.fitCalls = [];
      const old = runAdaptiveWorker;
      runAdaptiveWorker = async (...args) => {
        fitCalls.push(!!args[3]);
        return old(...args);
      };
      await exclusive(() =>
        openProject(new File([JSON.stringify(saved)], "current.pbn")),
      );
      if (!R) throw Error($("st").textContent);
      return {
        svg: svgDocument(R, false),
        ready: productionReady(R, true),
        fitCalls,
        restored: R.adaptiveState?.report.projectCache,
        fitMs: R.adaptiveState?.report.timings.fitMs,
        labels: JSON.stringify(R.labels),
        history: hist.length,
        timing: R.projectOpenTiming,
        map: Array.from(R.cm),
      };
    }, baseline.saved);
    assert.equal(restored.svg, baseline.svg);
    assert.deepEqual(restored.map, baseline.map);
    assert.equal(restored.labels, baseline.labels);
    assert.equal(restored.history, baseline.history);
    assert.equal(restored.restored, "restored");
    assert.equal(restored.fitMs, 0);
    assert(restored.ready);
    assert.deepEqual(restored.fitCalls, [true]);
    assert(restored.timing.previewMs >= 0);
    checks.push("fresh-session-exact-svg-labels-map-history");
    await context.close();
    for (const kind of [
      "missing",
      "revision",
      "fingerprint",
      "checksum",
      "forged",
      "font",
      "preview",
    ]) {
      const result = await p.evaluate(
        async ({ saved, kind }) => {
          const copy = structuredClone(saved);
          if (kind === "missing") delete copy.result.contourCache;
          if (kind === "revision") copy.result.contourCache.revision = "old";
          if (kind === "fingerprint")
            copy.result.contourCache.fingerprint = "bad";
          if (kind === "checksum") copy.result.contourCache.payloadHash = "bad";
          if (kind === "forged") {
            const cache = copy.result.contourCache;
            cache.curves.edges.push(structuredClone(cache.curves.edges[0]));
            cache.payloadHash = await projectDigest(
              JSON.stringify({
                curves: cache.curves,
                labels: cache.labels,
                extraLabels: cache.extraLabels,
              }),
            );
          }
          if (kind === "font") copy.result.minFontPt = 8;
          if (kind === "preview")
            copy.preview = { ...copy.preview, width: 999999 };
          await exclusive(() =>
            openProject(new File([JSON.stringify(copy)], kind + ".pbn")),
          );
          return {
            svg: svgDocument(R, false),
            status: R.adaptiveState?.report.projectCache,
            fitMs: R.adaptiveState?.report.timings.fitMs,
            ready: productionReady(R, true),
            preview: $("project-opening-preview").hidden,
          };
        },
        { saved: baseline.saved, kind },
      );
      assert(result.ready && result.preview);
      if (kind !== "font") assert.equal(result.svg, baseline.svg, kind);
      if (kind === "preview") assert.equal(result.status, "restored");
      else if (kind === "missing") assert.equal(result.status, "notAvailable");
      else assert.match(result.status, /^rejected:/, kind);
      checks.push("safe-fallback-" + kind);
    }
    const pending = await p.evaluate(async (saved) => {
      window.savedFastProject = saved;
      window.projectBeforeOpen = JSON.stringify(projectData());
      window.oldOpenWorker = runAdaptiveWorker;
      window.openGateEntered = false;
      runAdaptiveWorker = async (...args) => {
        openGateEntered = true;
        await cancellable(new Promise((r) => (window.releaseOpenGate = r)));
        return oldOpenWorker(...args);
      };
      window.pendingOpen = exclusive(() =>
        openProject(new File([JSON.stringify(saved)], "gated.pbn")),
      );
    }, baseline.saved);
    await p.waitForFunction(() => openGateEntered);
    assert(await p.locator("#project-opening-preview").isVisible());
    assert(await p.locator("#go").isDisabled());
    assert(
      await p.evaluate(
        () =>
          operationBusy && projectBeforeOpen === JSON.stringify(projectData()),
      ),
    );
    await p.locator("#cancel-job").click();
    await p.waitForFunction(() => !operationBusy);
    assert(await p.locator("#project-opening-preview").isHidden());
    assert(
      await p.evaluate(
        () => projectBeforeOpen === JSON.stringify(projectData()),
      ),
    );
    await p.evaluate(() => {
      releaseOpenGate();
      runAdaptiveWorker = oldOpenWorker;
    });
    checks.push("early-preview-cancel-atomic-rollback");
    const failed = await p.evaluate(async (saved) => {
      const before = JSON.stringify(projectData()),
        copy = structuredClone(saved);
      copy.source = "data:image/png;base64,AA==";
      await exclusive(() =>
        openProject(new File([JSON.stringify(copy)], "invalid-image.pbn")),
      );
      return {
        unchanged: before === JSON.stringify(projectData()),
        hidden: $("project-opening-preview").hidden,
        visible: !$("workspace").classList.contains("opening-project"),
        idle: !operationBusy,
      };
    }, baseline.saved);
    assert(failed.unchanged && failed.hidden && failed.visible && failed.idle);
    checks.push("preview-load-failure-atomic-rollback");
    const edit = await p.evaluate(async (saved) => {
      await exclusive(() =>
        openProject(new File([JSON.stringify(saved)], "editable.pbn")),
      );
      await restoreEdit(hist.at(-1));
      editResult((r) => {
        for (let i = 0; i < r.cm.length; i++) if (r.cm[i] === 2) r.cm[i] = 1;
      }, true);
      const draft = projectData();
      const preview = validProjectPreview(draft.preview),
        noCache = !draft.result.contourCache;
      await exclusive(() =>
        openProject(new File([JSON.stringify(draft)], "draft.pbn")),
      );
      const pending = R.editorPending;
      const finished = await finishEditorEdits();
      return {
        preview,
        noCache,
        pending,
        finished,
        ready: productionReady(R, true),
      };
    }, baseline.saved);
    assert(
      edit.preview &&
        edit.noCache &&
        edit.pending &&
        edit.finished &&
        edit.ready,
    );
    checks.push("undo-edit-draft-roundtrip-final-export");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/project-fast-open-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native fresh-session roundtrip, not a photo speedup. Identical SVG/map/labels, corrupt/stale cache fallback with fresh QA, non-authorizing early preview, atomic cancellation and draft/edit/Undo.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          checks,
          timing: restored.timing,
        },
        null,
        2,
      ) + "\n",
    );
    console.log("PASS fast projects: " + checks.join(", "));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
