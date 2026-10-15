const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  path = require("node:path"),
  assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const result = await p.evaluate(async () => {
      const W = 120,
        H = 120,
        pixel = 30 * W + 25;
      const cm = Uint8Array.from({ length: W * H }, (_, i) => {
        const x = i % W,
          y = Math.floor(i / W);
        if ((x - 25) ** 2 + (y - 30) ** 2 < 81) return 3;
        return x < 42 + 8 * Math.sin(y / 20)
          ? 0
          : x < 80 + 8 * Math.sin(y / 20)
            ? 1
            : 2;
      });
      R = {
        W,
        H,
        px: 20,
        size: "45x45",
        land: false,
        cm,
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
          [130, 60, 60],
        ].map((c, i) => ({ id: "paint" + i, c, on: true })),
        numberById: { paint0: 6, paint1: 9, paint2: 3, paint3: 4 },
        availablePalette: [{ id: "new-paint", c: [80, 80, 180], on: true }],
      };
      // Unedited important/manual structure must retain its raw boundary.
      R.protect[0] = 1;
      rf(R);
      await prepareAdaptiveContours(R);
      hist = [];
      redoStack = [];
      $("fr").checked = false;
      tabTo("pv");
      setEditorZoom(2);
      pop(null, R.a.id[pixel], pixel);
      const live = R,
        original = R.originalCM.slice(),
        reference = R.repairReferenceCM.slice(),
        originalGeometry = JSON.stringify(R.geometry),
        originalMap = Array.from(R.cm),
        locked = () =>
          R.geometry.chains
            .filter((c) => c.left === R.a.id[0] || c.right === R.a.id[0])
            .map((c) => c.raw),
        protectedBoundary = JSON.stringify(locked());
      let automaticRepairs = 0;
      const oldRepair = runPaintabilityBatch;
      runPaintabilityBatch = () => {
        automaticRepairs++;
        throw Error("Editing may not repair the image");
      };
      const checks = [];
      const check = async (label) => {
        if (R.editorPending && !(await finishEditorEdits()))
          throw Error("Edit finalization failed");
        const svg = svgDocument(R),
          doc = new DOMParser().parseFromString(svg, "image/svg+xml");
        const fills = [...doc.querySelectorAll("#kolory path")].map((n) =>
            n.getAttribute("d"),
          ),
          strokes = [...doc.querySelectorAll("#kontury path")].map((n) =>
            n.getAttribute("d"),
          );
        checks.push({
          label,
          adaptive: R.geometry.adaptive && R.smoothingStatus === "adaptive",
          curves: !!R.geometry.chainData?.some((d) => d.includes("C")),
          mode: R.smoothing,
          tolerance: R.toleranceMm,
          unresolved: R.quality.unresolvedLabels,
          ready: productionReady(R, true),
          live: R === live,
          zoom: editorView.zoom,
          exactSVG:
            JSON.stringify(fills) === JSON.stringify(R.geometry.faceData) &&
            JSON.stringify(strokes) === JSON.stringify(R.geometry.chainData),
          protected: protectedBoundary === JSON.stringify(locked()),
          reference:
            R.originalCM.every((c, i) => c === original[i]) &&
            R.repairReferenceCM.every((c, i) => c === reference[i]),
          panel:
            !$("pop").hidden && $("pk").value === hex(R.pal[R.cm[pixel]].c),
        });
      };
      try {
        // Recolour an isolated region without changing its raster shape.
        await apply(R.a.id[pixel], 2);
        await check("existing paint");
        if (!R.geometry.adaptive) return { lostSmoothingAfterEdit: true };
        const changedGeometry = JSON.stringify(R.geometry);
        await undo();
        await check("undo");
        const undoExact =
          JSON.stringify(R.geometry) === originalGeometry &&
          R.cm.every((c, i) => c === originalMap[i]);
        await $("redo").onclick();
        await check("redo");
        const redoExact = JSON.stringify(R.geometry) === changedGeometry;
        await undo();

        // New inventory paint through the actual panel button.
        const newButton = document.querySelector(
          '.paint-choice[data-color="#5050b4"]',
        );
        await newButton.onclick();
        await check("new inventory paint");
        const newPaint = R.pal[R.cm[pixel]].id === "new-paint";
        await undo();
        // The colour picker uses the same safe editing path.
        $("pk").value = "#46825a";
        await $("pk").onchange({ target: $("pk") });
        await check("picker");
        await undo();

        // A real merge changes topology; all remaining boundaries stay smooth.
        const neighborPixel = 60 * W + 60,
          prior = Array.from(R.cm);
        await apply(R.a.id[neighborPixel], 2);
        await check("adjacent merge");
        const merged = R.a.n < 4;
        await undo();
        const mergedUndo = R.cm.every((c, i) => c === prior[i]);

        // Global palette edit with unchanged glyphs/geometry can reuse the
        // exact validated adaptive cache instead of repeating expensive fitting.
        const savedPrompt = window.prompt,
          inventory = R.availablePalette,
          state = R.adaptiveState;
        R.availablePalette = [];
        selCol = "#823c3c";
        window.prompt = () => "#833c3c";
        try {
          await $("global-color").onclick();
        } finally {
          window.prompt = savedPrompt;
          R.availablePalette = inventory;
        }
        await check("global palette");
        const paletteReuse = state === R.adaptiveState;
        await undo();
        await apply(R.a.id[pixel], 2);
        const beforeCancel = JSON.stringify({
            cm: Array.from(R.cm),
            geometry: R.geometry,
            hist: hist.length,
            redo: redoStack.length,
          }),
          oldWorker = runAdaptiveWorker;
        runAdaptiveWorker = async (...args) => {
          const pending = oldWorker(...args);
          cancelOperation();
          return pending;
        };
        try {
          await finishEditorEdits();
        } finally {
          runAdaptiveWorker = oldWorker;
        }
        const cancelExact =
          beforeCancel ===
          JSON.stringify({
            cm: Array.from(R.cm),
            geometry: R.geometry,
            hist: hist.length,
            redo: redoStack.length,
          });
        await check("cancel");
        await undo();
        await apply(R.a.id[pixel], 2);
        const beforeFailure = JSON.stringify({
          cm: Array.from(R.cm),
          geometry: R.geometry,
          hist: hist.length,
          redo: redoStack.length,
        });
        runAdaptiveWorker = async () => {
          throw Error("controlled contour failure");
        };
        try {
          await finishEditorEdits();
        } finally {
          runAdaptiveWorker = oldWorker;
        }
        const failureExact =
          beforeFailure ===
          JSON.stringify({
            cm: Array.from(R.cm),
            geometry: R.geometry,
            hist: hist.length,
            redo: redoStack.length,
          });
        await check("failure rollback");
        await apply(R.a.id[pixel], 2);
        await check("retry");
        await undo();
        const clickAt = (x, y) => {
          const box = $("pv").getBoundingClientRect();
          return stk.onclick({
            clientX: box.left + (x / W) * box.width,
            clientY: box.top + (y / H) * box.height,
          });
        };
        $("edit-tool").value = "merge";
        clickAt(60, 60);
        await clickAt(100, 60);
        await check("merge tool");
        await undo();
        $("edit-tool").value = "label";
        const labelField = R.a.id[60 * W + 60],
          label = R.labels[labelField];
        clickAt(60, 60);
        await clickAt(label.x, label.y);
        await check("label tool");
        const override = JSON.stringify(R.labelOverrides);
        await apply(R.a.id[pixel], 2);
        await check("paint with manual label");
        const manualLabelRetained =
          override === JSON.stringify(R.labelOverrides);
        await undo();
        await undo();
        $("edit-tool").value = "split";
        clickAt(60, 10);
        await clickAt(60, 110);
        await check("split tool");
        const split = R.a.n > 4;
        await undo();
        $("edit-tool").value = "color";
        // Current projects still rebuild untrusted caches, including history.
        const saved = resultData(R),
          restored = decodeResult(saved);
        rf(restored);
        await prepareAdaptiveContours(restored);
        return {
          checks,
          undoExact,
          redoExact,
          newPaint,
          merged,
          mergedUndo,
          cancelExact,
          failureExact,
          paletteReuse,
          automaticRepairs,
          roundtrip:
            JSON.stringify(restored.geometry) === JSON.stringify(R.geometry),
          workerReleased: engineWorker === null && pendingEngine === null,
          operationsReleased: !operationBusy,
          manualLabelRetained,
          split,
        };
      } finally {
        runPaintabilityBatch = oldRepair;
      }
    });
    assert(
      !result.lostSmoothingAfterEdit,
      "Changing a field paint discarded all adaptive curves",
    );
    for (const row of result.checks) {
      for (const key of [
        "adaptive",
        "ready",
        "live",
        "exactSVG",
        "protected",
        "reference",
        "panel",
      ])
        assert(row[key], `${row.label}: ${key}`);
      // After the merge the only remaining boundaries touch the hard-locked
      // region. They must stay raw, even though the adaptive guard still runs.
      if (!["adjacent merge", "merge tool"].includes(row.label))
        assert(row.curves, `${row.label}: curves`);
      assert.equal(row.mode, "adaptive");
      assert.equal(row.tolerance, 1.2);
      assert.equal(row.unresolved, 0);
      assert.equal(row.zoom, 2);
    }
    for (const key of [
      "undoExact",
      "redoExact",
      "newPaint",
      "merged",
      "mergedUndo",
      "cancelExact",
      "failureExact",
      "paletteReuse",
      "roundtrip",
      "workerReleased",
      "operationsReleased",
      "manualLabelRetained",
      "split",
    ])
      assert(result[key], key);
    assert.equal(result.automaticRepairs, 0);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/edit-contours-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native browser editing regression, not a photo benchmark or speedup measurement.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          result,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS editor contours: existing/new/picker/global paint, merge, exact Undo/Redo, cancel/failure rollback/retry, manual boundary, project and fresh SVG; no automatic repairs.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
