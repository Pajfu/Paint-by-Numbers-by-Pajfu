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
  const checks = [],
    errors = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    await page.evaluate(require("./helpers/synthetic-canvas.cjs"));
    await page.evaluate(() => {
      const W = 120,
        H = 120,
        px = 20;
      window.confirm = () => true; // Intentional replacement of synthetic edits.
      R = {
        W,
        H,
        px,
        size: fixtureCanvas(W, H, px),
        land: false,
        smoothing: "off",
        toleranceMm: 0.4,
        minFontPt: 4.5,
        brushMm: 1,
        pri: new Uint8Array(W * H),
        cm: Uint8Array.from({ length: W * H }, (_, i) =>
          i % W < W / 2 ? 0 : 1,
        ),
        pal: [
          [70, 70, 70],
          [210, 210, 210],
        ].map((c) => ({ c, on: true, l: lab(...c) })),
      };
      rf(R);
      tabTo("pv");
      const c = document.createElement("canvas");
      c.width = c.height = 200;
      const x = c.getContext("2d");
      x.fillStyle = "#ddd";
      x.fillRect(0, 0, 200, 200);
      x.fillStyle = "#333";
      x.fillRect(0, 0, 100, 200);
      c.naturalWidth = c.width;
      c.naturalHeight = c.height;
      orig = orig0 = img = c;
      $("sc").value = "none";
      $("smoothing").value = "off";
      $("field-budget-mode").value = "custom";
      hist = [];
      redoStack = [];
      window.projectAuditInput = JSON.stringify(projectData());
      window.projectAuditState = () => JSON.stringify(projectData());
    });
    for (const stage of ["read", "image", "contours"]) {
      const result = await page.evaluate(async (stage) => {
        const p = JSON.parse(projectAuditInput);
        p.result.seed = 999;
        p.controls.seed.value = "999";
        const text = JSON.stringify(p),
          before = projectAuditState();
        let entered, release;
        const ready = new Promise((r) => (entered = r)),
          gate = new Promise((r) => (release = r));
        const oldLoad = loadDataImage,
          oldPrepare = prepareAdaptiveContours;
        const file = {
          size: text.length,
          text: async () => {
            if (stage === "read") {
              entered();
              await gate;
            }
            return text;
          },
        };
        if (stage === "image")
          loadDataImage = async (...args) => {
            entered();
            await gate;
            return oldLoad(...args);
          };
        if (stage === "contours")
          prepareAdaptiveContours = async (...args) => {
            entered();
            await gate;
            return oldPrepare(...args);
          };
        const pending = exclusive(() => openProject(file));
        await ready;
        const unchangedWhilePreparing = before === projectAuditState();
        cancelOperation();
        release();
        await pending;
        await tick();
        await tick();
        loadDataImage = oldLoad;
        prepareAdaptiveContours = oldPrepare;
        return {
          unchangedWhilePreparing,
          unchangedAfterCancel: before === projectAuditState(),
          busy: operationBusy,
        };
      }, stage);
      assert(
        result.unchangedWhilePreparing &&
          result.unchangedAfterCancel &&
          !result.busy,
        JSON.stringify({ stage, result }),
      );
      checks.push("cancel-project-" + stage);
    }
    await page.evaluate(async () => {
      const p = JSON.parse(projectAuditInput);
      p.result.seed = 999;
      await exclusive(() =>
        openProject(new File([JSON.stringify(p)], "current.pbn")),
      );
    });
    assert.equal(
      await page.evaluate(() => R.seed),
      999,
      "Opening after cancellation must work",
    );
    const drop = await page.evaluate(async () => {
      const original = runEngine,
        oldImage = orig,
        oldSeq = imgSeq;
      let entered, release;
      const ready = new Promise((r) => (entered = r)),
        gate = new Promise((r) => (release = r));
      runEngine = async (...a) => {
        entered();
        await gate;
        return original(...a);
      };
      const pending = exclusive(gen);
      await ready;
      const f = new File(
        [
          '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="red"/></svg>',
        ],
        "new.svg",
        { type: "image/svg+xml" },
      );
      const transfer = new DataTransfer();
      transfer.items.add(f);
      document.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
      release();
      await pending;
      runEngine = original;
      return {
        unchangedImage: oldImage === orig && oldSeq === imgSeq,
        sameFrame: R.frameKey === imgSeq + "|" + crKey(),
      };
    });
    assert(drop.unchangedImage && drop.sameFrame, JSON.stringify(drop));
    checks.push("drop-during-generation");
    const stale = await page.evaluate(async () => {
      const old = R,
        oldSeq = imgSeq,
        original = runEngine;
      runEngine = async (...args) => {
        const r = await original(...args);
        imgSeq++;
        return r;
      };
      await exclusive(gen);
      runEngine = original;
      const result = { kept: R === old, message: $("st").textContent };
      // This scenario changes the frame counter to simulate stale inference.
      // Restore the fixture before testing a separate history roundtrip.
      imgSeq = oldSeq;
      return result;
    });
    assert(
      stale.kept && /zmieniły|zmienił/.test(stale.message),
      JSON.stringify(stale),
    );
    checks.push("reject-stale-generation");
    const history = await page.evaluate(async () => {
      R.smoothing = "strong";
      R.toleranceMm = 0.4;
      rf(R);
      hist = [];
      redoStack = [];
      rememberEdit();
      R.smoothing = "off";
      R.toleranceMm = 0.8;
      rf(R);
      await exclusive(() =>
        openProject(new File([JSON.stringify(projectData())], "history.pbn")),
      );
      await undo();
      const undone = { smoothing: R.smoothing, toleranceMm: R.toleranceMm };
      await $("redo").onclick();
      const redone = { smoothing: R.smoothing, toleranceMm: R.toleranceMm };
      return { undone, redone };
    });
    assert.deepEqual(history, {
      undone: { smoothing: "strong", toleranceMm: 0.4 },
      redone: { smoothing: "off", toleranceMm: 0.8 },
    });
    checks.push("history-contour-roundtrip");
    const palette = await page.evaluate(async () => {
      const conflict = [
        { id: "same", c: [255, 0, 0] },
        { id: "same", c: [0, 0, 255] },
      ];
      let rejected = false;
      try {
        validatePalette(conflict);
      } catch {
        rejected = true;
      }
      const duplicate = validatePalette([
        { id: "same", c: [255, 0, 0] },
        { id: "same", c: [255, 0, 0] },
      ]);
      const p = projectData();
      p.result.pal = conflict;
      const before = projectAuditState();
      let projectRejected = false;
      try {
        await openProject(new File([JSON.stringify(p)], "invalid.pbn"));
      } catch {
        projectRejected = true;
      }
      return {
        rejected,
        samePaintAllowed: duplicate.length === 2,
        projectRejected,
        unchanged: before === projectAuditState(),
      };
    });
    assert(Object.values(palette).every(Boolean), JSON.stringify(palette));
    checks.push("palette-id-consistency");
    const recommendation = await page.evaluate(async () => {
      $("min-font-pt").value = "4.5";
      $("smoothing").value = "off";
      pal = [
        [70, 70, 70],
        [210, 210, 210],
        [150, 150, 150],
      ].map((c) => ({ c, on: true, l: lab(...c) }));
      excl = new Set();
      sugCache = { k: null, v: null };
      const original = build;
      let builds = 0;
      build = async (...a) => {
        builds++;
        return original(...a);
      };
      await exclusive(suggestSettings);
      const first = builds;
      await exclusive(suggestSettings);
      const repeat = builds - first;
      $("min-font-pt").value = "12";
      await exclusive(suggestSettings);
      const font = builds - first - repeat;
      build = original;
      return { first, repeat, font };
    });
    assert(
      recommendation.first > 0 &&
        recommendation.repeat === 0 &&
        recommendation.font > 0,
      JSON.stringify(recommendation),
    );
    checks.push("recommendation-settings-cache");
    const zoom = await page.evaluate(() => {
      tabTo("pv");
      setEditorZoom(4);
      const before = {
        zoom: editorView.zoom,
        width: $("pv").width,
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      };
      const map = R.cm.slice(),
        source = R.a.fields[0].color,
        target = R.pal.findIndex((_, i) => i !== source);
      if (target < 0) throw Error("Fixture must contain another valid paint");
      apply(0, target);
      const changed = R.cm.some((v, i) => v !== map[i]);
      const after = {
        zoom: editorView.zoom,
        width: $("pv").width,
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      };
      undo();
      return {
        before,
        after,
        undoWidth: $("pv").width,
        changed,
        restored: R.cm.every((v, i) => v === map[i]),
      };
    });
    assert.deepEqual(zoom.after, zoom.before);
    assert.equal(zoom.undoWidth, zoom.before.width);
    assert(
      zoom.changed && zoom.restored,
      "Zoom regression must perform and undo a real valid-color edit",
    );
    checks.push("zoom-quality-after-edit-undo");
    const png = await page.evaluate(async () => {
      R.px = 20;
      rf(R);
      $("dpi").value = "300";
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...a) {
        if (this.width > 1000) return null;
        return original.apply(this, a);
      };
      document.querySelector("#export-options button").click();
      await new Promise((r) => setTimeout(r, 25));
      HTMLCanvasElement.prototype.getContext = original;
      return $("st").textContent;
    });
    assert(/Brak pamięci/.test(png), png);
    assert.deepEqual(errors, []);
    checks.push("png-allocation-error");
    const encoding = await page.evaluate(async () => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (callback) {
        callback(null);
      };
      document.querySelector("#export-options button").click();
      await new Promise((r) => setTimeout(r, 25));
      HTMLCanvasElement.prototype.toBlob = original;
      return $("st").textContent;
    });
    assert(/Nie udało/.test(encoding), encoding);
    assert.deepEqual(errors, []);
    checks.push("png-encoding-error");
    const paletteEncoding = await page.evaluate(async () => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = (callback) => callback(null);
      [...$("export-options").querySelectorAll("button")]
        .find((b) => b.textContent === "PNG: wzornik kolorów")
        .click();
      await tick();
      HTMLCanvasElement.prototype.toBlob = original;
      return $("st").textContent;
    });
    assert(/Nie udało.*wzornika/.test(paletteEncoding), paletteEncoding);
    checks.push("palette-png-encoding-error");
    const pngRecovery = await page.evaluate(async () => {
      const original = HTMLCanvasElement.prototype.toBlob,
        originalDownload = dl;
      let entered,
        release,
        encodes = 0;
      const ready = new Promise((r) => (entered = r));
      HTMLCanvasElement.prototype.toBlob = function (callback) {
        encodes++;
        release = () => callback(null);
        entered();
      };
      const first = exportPNG("done", "held").catch((error) => error.message);
      await ready;
      const duplicate = await exportPNG("tpl", "duplicate");
      release();
      const failed = await first;
      HTMLCanvasElement.prototype.toBlob = original;
      let downloads = 0,
        size = 0;
      dl = (blob) => {
        downloads++;
        size = blob.size;
      };
      const success = await exportPNG("done", "retry");
      dl = originalDownload;
      return {
        encodes,
        duplicate,
        failed,
        success,
        downloads,
        size,
        pending: pngExportPending,
      };
    });
    assert(
      pngRecovery.encodes === 1 &&
        pngRecovery.duplicate === false &&
        pngRecovery.success &&
        pngRecovery.downloads === 1 &&
        pngRecovery.size > 0 &&
        !pngRecovery.pending,
      JSON.stringify(pngRecovery),
    );
    checks.push("png-single-operation-and-retry");
    const animal = await page.evaluate(async () => {
      const original = anLoad;
      let release,
        detectCalls = 0;
      anLoad = () =>
        new Promise((resolve) => {
          release = () =>
            resolve({
              detect() {
                detectCalls++;
                return { detections: [] };
              },
            });
        });
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const key = "audit-canceled-animal",
        pending = detectAnimals(
          c,
          32,
          32,
          new Uint8ClampedArray(32 * 32 * 4),
          key,
        );
      const background = pending.then(
          () => null,
          (e) => e.message,
        ),
        visible = cancellable(pending).then(
          () => null,
          (e) => e.message,
        );
      cancelOperation();
      const canceled = await visible;
      release();
      const ended = await background;
      const callsAfterCancel = detectCalls,
        cacheWritten = acache.k === key;
      anLoad = async () => ({
        detect() {
          detectCalls++;
          return { detections: [] };
        },
      });
      await detectAnimals(
        c,
        32,
        32,
        new Uint8ClampedArray(32 * 32 * 4),
        "audit-recovered-animal",
      );
      const recovered =
        detectCalls === 1 && acache.k === "audit-recovered-animal";
      anLoad = original;
      return {
        canceled,
        ended,
        detectCalls: callsAfterCancel,
        cacheWritten,
        recovered,
      };
    });
    assert.equal(animal.detectCalls, 0);
    assert.equal(animal.cacheWritten, false);
    assert(animal.recovered);
    assert(/Anulowano/.test(animal.canceled) && /Anulowano/.test(animal.ended));
    checks.push("cancel-animal-before-inference");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/audit-state-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native Edge audit regressions B02–B09. Controlled async/model/canvas failures, no photo gallery or speedup claim.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          checks,
          passed: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log("PASS audit state: " + checks.join(", "));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
