const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve("benchmark/outputs/optimization-review/order-edit");
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    errors = [],
    server = http.createServer((req, res) => {
      if (req.url !== "/") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(fs.readFileSync("malowanie-po-numerach.html"));
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(() => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(
          "edit-orders",
        );
    });
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  }
  const idle = (p) =>
    p.waitForFunction(() => !orderPreparation.busy && !operationBusy, null, {
      timeout: 180000,
    });
  async function choose(p) {
    await p.evaluate(() => openOrderPreparation());
    await p.locator("#orders-choose").click();
    await idle(p);
  }
  async function review(p) {
    await p
      .getByRole("button", {
        name: "Podgląd wyniku: 1001 / photo.svg",
        exact: true,
      })
      .click();
    await p.waitForFunction(
      () => orderReviewSession && !orderReviewSession.pending,
    );
  }
  async function parentUnchanged(p) {
    assert(
      await p.evaluate(() => {
        const s = beforeReview;
        return (
          R === s.R &&
          R.geometry === s.geometry &&
          img === s.img &&
          orig === s.orig &&
          hist === s.hist &&
          redoStack === s.redoStack &&
          JSON.stringify(projectData()) === s.project &&
          JSON.stringify({ ...localStorage }) === s.preferences &&
          JSON.stringify({ ...sessionStorage }) === s.session
        );
      }),
      "parent pending project, geometry/history/preferences must stay identical",
    );
  }
  try {
    let p = await open();
    await p.evaluate(async () => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("edit-orders", { create: true }),
        dir = await root.getDirectoryHandle("1001", { create: true }),
        svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#deb55f"/><rect width="300" height="600" fill="#24365d"/><circle cx="650" cy="300" r="170" fill="#ad3545"/></svg>';
      for (const name of ["photo.svg", "sibling.svg"]) {
        const stream = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable();
        await stream.write(svg);
        await stream.close();
      }
      const order = (await OrderFolders.scan(root)).orders[0],
        row = order.items[0];
      row.settings = {
        size: "45x55",
        orientation: "landscape",
        profile: "1024",
        difficulty: 3,
      };
      row.crop = {
        version: 1,
        sourceSha256: row.source.sha256,
        size: "45x55",
        orientation: "landscape",
        landscape: true,
        sourceWidth: 900,
        sourceHeight: 600,
        transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
        view: { x: 0.5, y: 0.5, z: 1 },
        background: "#ffffff",
        approvedAt: new Date().toISOString(),
      };
      await OrderFolders.save(order);
      const normal = createOrderRunner;
      createOrderRunner = async (...args) => {
        const r = await normal(...args);
        // Geometry fixture only: no model downloads; the full remaining engine runs.
        document
          .querySelector("iframe")
          .contentWindow.eval('$("sc").value="none";');
        return r;
      };
    });
    await choose(p);
    await p
      .getByRole("button", { name: "Generuj: 1001 / photo.svg", exact: true })
      .click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisano komplet/,
    );
    // Open the same real PBN in the main editor, leave an unfinalized edit,
    // then prove inspection/approval/new editor do not mutate that draft.
    await p.evaluate(async () => {
      const order = orderPreparation.folder.orders[0],
        row = order.items[0],
        v = await OrderReview.inspect(order, row);
      window.generatedTiming = v.report.timings;
      await importOrderProjectFile(v.files.get("projekt.pbn"));
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      openOrderPreparation();
      const sibling = order.items[1];
      sibling.settings.size = "55x75";
      order.dirty = true;
      window.siblingBefore = JSON.stringify(
        order.document.items.find((r) => r.file === sibling.name),
      );
      window.beforeReview = {
        R,
        geometry: R.geometry,
        img,
        orig,
        hist,
        redoStack,
        project: JSON.stringify(projectData()),
        preferences: JSON.stringify({ ...localStorage }),
        session: JSON.stringify({ ...sessionStorage }),
      };
    });
    let acceptReplacement = true;
    const openEditor = async () => {
      if (!(await p.locator("#order-review").isVisible())) await review(p);
      const opened = p.waitForEvent("popup");
      await p.locator("#order-review-edit").click();
      const editor = await opened;
      editor.on("pageerror", (e) => errors.push(e.message));
      editor.on("dialog", (dialog) =>
        dialog.type() === "confirm" && acceptReplacement
          ? dialog.accept()
          : dialog.dismiss(),
      );
      await p.waitForFunction(() => !orderReviewSession.pending, null, {
        timeout: 120000,
      });
      assert.match(
        await p.locator("#order-review-message").innerText(),
        /Projekt otwarto/,
      );
      assert(await editor.locator("#order-editor-publish").isVisible());
      return editor;
    };
    const published = async (editor) => {
      await editor.locator("#order-editor-publish").click();
      await editor.waitForFunction(
        () => !operationBusy && !orderEditorBinding.busy,
        null,
        { timeout: 180000 },
      );
      await idle(p);
    };
    const current = () =>
      p.evaluate(async () => {
        const o = orderPreparation.folder.orders[0],
          r = o.items[0],
          v = await OrderReview.inspect(o, r);
        return {
          result: r.result,
          report: v.report,
          manifest: v.manifest,
          svg: await v.files.get("szablon.svg")?.text(),
          project: JSON.parse(await v.files.get("projekt.pbn").text()),
        };
      });
    await review(p);
    await p.locator("#order-review-approve").click();
    await p.waitForFunction(() => !orderReviewSession.pending);
    const original = await current();
    assert(original.result.approvedAt);
    const originalPng = await p.evaluate(async () => {
      const s = orderReviewSession;
      window.originalFiles = [...s.view.files].map(([name, f]) => ({
        name,
        file: f,
      }));
      window.originalHashes = await Promise.all(
        originalFiles.map(async ({ name, file }) => [
          name,
          await OrderFolders.digest(file),
        ]),
      );
      return Array.from(
        new Uint8Array(await s.view.files.get("podglad.png").arrayBuffer()),
      );
    });
    fs.writeFileSync(path.join(out, "before.png"), Buffer.from(originalPng));
    const editor = await openEditor(),
      staleEditor = await openEditor();
    assert(await editor.locator("#regenerate-image").isVisible());
    assert(!(await editor.locator("#regenerate-colors").isVisible()));
    await editor.evaluate(() => {
      window.realEditorGeneration = {
        gen,
        build,
        suggestSettings,
        prepareProduction,
      };
      // Publishing may refresh final curves/QA, but must never run generation,
      // recommendations or automatic paintability repair on the edited map.
      gen =
        build =
        suggestSettings =
        prepareProduction =
          () => {
            throw Error("Unexpected regeneration");
          };
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      window.editedMap = Array.from(R.cm);
      window.normalDownload = dl;
    });
    assert(await editor.evaluate(() => R.editorPending));
    const start = Date.now();
    await published(editor);
    const publishMs = Date.now() - start;
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Zapisano nową wersję/,
    );
    assert(
      await editor.evaluate(
        () =>
          !R.editorPending &&
          JSON.stringify(Array.from(R.cm)) === JSON.stringify(editedMap) &&
          dl === normalDownload,
      ),
    );
    const edited = await current();
    assert.deepEqual(edited.manifest.photoVersion, {
      number: 2,
      stem: "photo",
    });
    assert(edited.result.files.every((f) => /-photo-v002\//.test(f)));
    assert.equal(edited.result.approvedAt, null);
    assert.equal(
      edited.manifest.previousResult.approvedAt,
      original.result.approvedAt,
    );
    assert.deepEqual(
      edited.manifest.previousResult.files,
      original.result.files,
    );
    assert.equal(edited.result.status, "generated");
    assert.equal(edited.result.files.length, 14);
    assert.equal(
      edited.manifest.provenance.parentManifestSha256,
      original.result.manifestSha256,
    );
    assert.equal(edited.manifest.provenance.kind, "manual-edit");
    assert.equal(edited.report.timings.mode, "manual-edit");
    assert.equal(edited.report.timings.analysis, null);
    assert.equal(edited.report.timings.generation, null);
    assert(edited.report.timings.finalizationMs > 0);
    assert.equal(
      edited.svg,
      await editor.evaluate(() => svgDocument(R, false, true)),
    );
    await parentUnchanged(p);
    assert(
      await p.evaluate(() => {
        const o = orderPreparation.folder.orders[0];
        return (
          o.dirty &&
          o.items[1].settings.size === "55x75" &&
          JSON.stringify(
            o.document.items.find((r) => r.file === o.items[1].name),
          ) === siblingBefore
        );
      }),
    );
    await p.bringToFront();
    await p.screenshot({
      path: path.join(out, "saved-version.png"),
      fullPage: true,
    });
    await editor.setViewportSize({ width: 390, height: 844 });
    await editor.bringToFront();
    await editor.screenshot({
      path: path.join(out, "editor-mobile.png"),
      fullPage: true,
    });
    await editor.setViewportSize({ width: 1440, height: 1000 });
    const afterPng = await p.evaluate(async () => {
      const o = orderPreparation.folder.orders[0],
        v = await OrderReview.inspect(o, o.items[0]);
      return Array.from(
        new Uint8Array(await v.files.get("podglad.png").arrayBuffer()),
      );
    });
    fs.writeFileSync(path.join(out, "after.png"), Buffer.from(afterPng));
    fs.writeFileSync(
      path.join(out, "comparison.html"),
      '<!doctype html><meta charset="utf-8"><title>Test zapisu poprawek</title><h1>Syntetyczny test ręcznej zmiany koloru</h1><p>Przed / po. Nie jest to test jakości zdjęć ani przyspieszenia.</p><img width="45%" src="before.png"><img width="45%" src="after.png">',
    );

    // History reads the archived approval and exact old preview without giving
    // it publication/approval powers or modifying the operator's pending work.
    await p.bringToFront();
    await review(p);
    const historySelect = p.locator("[data-order-history]");
    await p.locator("#order-review-details > summary").click();
    assert.equal(await historySelect.locator("option").count(), 2);
    const oldVersion = original.result.files[0].split("/")[1];
    await historySelect.selectOption(oldVersion);
    await p.waitForFunction(
      () =>
        orderReviewSession?.view?.historical &&
        orderReviewSession.imageReady &&
        !orderReviewSession.pending,
    );
    assert(await p.locator("#order-review-approve").isDisabled());
    assert(await p.locator("#order-review-edit").isDisabled());
    assert(await p.locator("#order-review-resume").isDisabled());
    assert(await p.locator("#order-review-pick").isDisabled());
    assert(await p.locator("#order-review-download").isEnabled());
    assert.match(
      await p.locator("#order-review-summary").innerText(),
      /Wygląd zatwierdzono/,
    );
    assert.equal(
      await p.evaluate(() => orderReviewSession.view.result.approvedAt),
      original.result.approvedAt,
    );
    assert.equal(
      await p.evaluate(async () =>
        OrderFolders.digest(orderReviewSession.view.files.get("podglad.png")),
      ),
      await p.evaluate(
        () => originalHashes.find(([name]) => name === "podglad.png")[1],
      ),
    );
    await p.screenshot({
      path: path.join(out, "history-approved.png"),
      fullPage: true,
    });
    await parentUnchanged(p);
    assert.deepEqual((await current()).result, edited.result);
    await historySelect.selectOption("");
    await p.waitForFunction(
      () =>
        orderReviewSession?.view &&
        !orderReviewSession.view.historical &&
        orderReviewSession.imageReady &&
        !orderReviewSession.pending,
    );
    assert(await p.locator("#order-review-approve").isEnabled());
    assert(await p.locator("#order-review-edit").isEnabled());
    // A damaged old preview must not mark the current result as damaged.
    const oldPreviewPath = original.result.files.find((n) =>
      n.endsWith("/podglad.png"),
    );
    await p.evaluate(async (relative) => {
      const o = orderPreparation.folder.orders[0],
        parts = relative.split("/");
      const dir = await (
        await o.handle.getDirectoryHandle(parts[0])
      ).getDirectoryHandle(parts[1]);
      const stream = await (await dir.getFileHandle(parts[2])).createWritable();
      await stream.write("tampered history preview");
      await stream.close();
    }, oldPreviewPath);
    await historySelect.selectOption(oldVersion);
    await p.waitForFunction(
      () =>
        orderReviewSession &&
        !orderReviewSession.pending &&
        !orderReviewSession.view,
    );
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /historycznej wersji/,
    );
    assert(await p.evaluate(() => !orderReviewSession.row.resultIssue));
    assert(await p.locator("#order-review-content").isHidden());
    await historySelect.selectOption("");
    await p.waitForFunction(
      () => orderReviewSession?.imageReady && !orderReviewSession.pending,
    );
    assert(await p.locator("#order-review-approve").isEnabled());
    await p.evaluate(
      async ({ relative, bytes }) => {
        const o = orderPreparation.folder.orders[0],
          parts = relative.split("/");
        const dir = await (
          await o.handle.getDirectoryHandle(parts[0])
        ).getDirectoryHandle(parts[1]);
        const stream = await (
          await dir.getFileHandle(parts[2])
        ).createWritable();
        await stream.write(new Uint8Array(bytes));
        await stream.close();
      },
      { relative: oldPreviewPath, bytes: originalPng },
    );
    await p.locator("#order-review-close").click();
    await parentUnchanged(p);
    // Another editor opened from the approved old parent cannot publish over it.
    await published(staleEditor);
    assert.match(
      await staleEditor.locator("#order-editor-message").innerText(),
      /zmieniła się od otwarcia edycji/,
    );
    assert.deepEqual((await current()).result, edited.result);
    // A second save in the original editor advances its own provenance chain.
    await published(editor);
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Zapisano nową wersję/,
    );
    const second = await current();
    assert.equal(
      second.manifest.provenance.parentManifestSha256,
      edited.result.manifestSha256,
    );
    assert.equal(second.svg, edited.svg);
    // Explicit regeneration in the bound child changes only its draft until save.
    await editor.evaluate(() => {
      ({ gen, build, suggestSettings, prepareProduction } =
        realEditorGeneration);
      window.beforeOrderRegeneration = {
        result: R,
        origin: projectData().orderOrigin,
        map: Array.from(R.cm),
        geometry: JSON.stringify(R.geometry),
      };
      window.orderExcludedPaint = hex(R.pal[R.used[0]].c);
      pop(
        null,
        R.a.fields.find((f) => hex(R.pal[f.color].c) === orderExcludedPaint).id,
      );
      $("pop").style.left = "12px";
      $("pop").style.top = "12px";
      editedPaintings.add(R);
      paintingRevision++;
    });
    await editor.locator("#pxb").click();
    assert(await editor.locator("#color-panel-regenerate").isVisible());
    await editor
      .locator("#pop")
      .screenshot({ path: path.join(out, "order-regenerate-popup.png") });
    acceptReplacement = false;
    await editor.locator("#color-panel-regenerate").click();
    assert(await editor.evaluate(() => R === beforeOrderRegeneration.result));
    acceptReplacement = true;
    await editor.evaluate(() => {
      build = async () => {
        throw Error("Injected order generation failure");
      };
    });
    await editor.locator("#color-panel-regenerate").click();
    await editor.waitForFunction(
      () => !operationBusy && !orderEditorBinding.busy,
    );
    assert(
      await editor.evaluate(
        () =>
          R === beforeOrderRegeneration.result &&
          orderEditorBinding.result === R,
      ),
    );
    await editor.evaluate(() => {
      build = async () => cancellable(new Promise(() => {}));
    });
    await editor.locator("#color-panel-regenerate").click();
    await editor.waitForFunction(() => operationBusy);
    await editor.locator("#cancel-job").click();
    await editor.waitForFunction(
      () => !operationBusy && !orderEditorBinding.busy,
    );
    assert(
      await editor.evaluate(
        () =>
          R === beforeOrderRegeneration.result &&
          orderEditorBinding.result === R,
      ),
    );
    await editor.evaluate(() => {
      build = realEditorGeneration.build;
    });
    await editor.locator("#color-panel-regenerate").click();
    await editor.waitForFunction(
      () => !operationBusy && !orderEditorBinding.busy,
      null,
      { timeout: 180000 },
    );
    assert(
      await editor.evaluate(
        () =>
          R !== beforeOrderRegeneration.result &&
          orderEditorBinding.result === R &&
          !R.pal.some((p) => hex(p.c) === orderExcludedPaint) &&
          paintingUnsaved(),
      ),
    );
    assert.deepEqual(
      await editor.evaluate(() => projectData().orderOrigin),
      await editor.evaluate(() => beforeOrderRegeneration.origin),
    );
    await editor.evaluate(() => {
      window.regeneratedMap = Array.from(R.cm);
    });
    assert.deepEqual(
      (await current()).result,
      second.result,
      "Generation must not overwrite or publish an order version",
    );
    await editor.screenshot({
      path: path.join(out, "regenerated-editor.png"),
      fullPage: true,
    });
    await editor.evaluate(() => {
      gen =
        build =
        suggestSettings =
        prepareProduction =
          () => {
            throw Error("Unexpected automatic generation during save");
          };
    });
    await published(editor);
    const regenerated = await current();
    assert.equal(regenerated.report.timings.mode, "editor-regeneration");
    assert(regenerated.report.timings.generation.totalMs > 0);
    assert.equal(
      regenerated.manifest.provenance.parentManifestSha256,
      second.result.manifestSha256,
    );
    assert.equal(regenerated.result.approvedAt, null);
    assert(await editor.evaluate(() => !paintingUnsaved()));
    await parentUnchanged(p);
    // Deliberate blocker injection tests status handling, not photo QA quality.
    await editor.evaluate(() => {
      window.savedLabel = structuredClone(R.labels[0]);
      window.savedQuality = structuredClone(R.quality.fields[0]);
      R.labels[0].unresolved = true;
      R.quality.fields[0].unresolvedLabel = true;
    });
    await published(editor);
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Do poprawy/,
    );
    const blocked = await current();
    assert.equal(blocked.result.status, "review");
    assert.equal(blocked.result.files.length, 6);
    assert(!blocked.svg && !blocked.result.approvedAt);
    await editor.evaluate(() => {
      R.labels[0] = savedLabel;
      R.quality.fields[0] = savedQuality;
    });
    // Cancel a partial export in the parent UI; the edited map stays available.
    await editor.evaluate(() => {
      window.normalOrderExport = exportOrderResult;
      exportOrderResult = async (input, emit) => {
        await emit(
          "projekt.pbn",
          new Blob(["partial export cancellation fixture"]),
        );
        msg("Test przerwania zapisu poprawek");
        await cancellable(new Promise(() => {}));
      };
    });
    await editor.locator("#order-editor-publish").click();
    await editor.waitForFunction(() =>
      $("st").textContent.includes("Test przerwania"),
    );
    await p.locator("#cancel-job").click();
    await idle(p);
    await editor.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
    );
    assert.deepEqual((await current()).result, blocked.result);
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Nie zapisano nowej wersji/,
    );
    assert(await editor.evaluate(() => dl === normalDownload));
    await editor.evaluate(() => {
      exportOrderResult = normalOrderExport;
    });
    // Wrong physical frame must fail before publication; restoring it is safe.
    await editor.evaluate(() => {
      window.canvasSize = $("size").value;
      $("size").value = "55x75";
    });
    await published(editor);
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Zmieniono zdjęcie, projekt, płótno lub kadr/,
    );
    assert.deepEqual((await current()).result, blocked.result);
    await editor.evaluate(() => {
      $("size").value = canvasSize;
    });
    await published(editor);
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Zapisano nową wersję/,
    );
    const final = await current();
    assert.equal(final.result.status, "generated");
    assert.equal(final.svg, regenerated.svg);
    assert.equal(
      await editor.evaluate(() => JSON.stringify(Array.from(R.cm))),
      await editor.evaluate(() => JSON.stringify(regeneratedMap)),
    );
    // The old version's actual bytes, including its PBN, remain unchanged.
    assert(
      await p.evaluate(async (original) => {
        const o = orderPreparation.folder.orders[0];
        for (const [name, hash] of originalHashes) {
          const parts = original.result.files
            .find((p) => p.endsWith("/" + name))
            .split("/");
          const dir = await (
            await o.handle.getDirectoryHandle(parts[0])
          ).getDirectoryHandle(parts[1]);
          const f = await (await dir.getFileHandle(name)).getFile();
          if ((await OrderFolders.digest(f)) !== hash) return false;
        }
        return true;
      }, original),
    );
    // Fresh normal editor import validates the corrected PBN and matches SVG.
    const fresh = await context.newPage();
    await fresh.goto(url);
    assert(
      await fresh.evaluate(async (data) => {
        await importOrderProjectFile(
          new File([JSON.stringify(data.project)], "corrected.pbn", {
            type: "application/json",
          }),
        );
        return (
          productionReady(R, true) && svgDocument(R, false, true) === data.svg
        );
      }, final),
    );
    await fresh.close();
    await parentUnchanged(p);
    fs.writeFileSync(
      path.join(out, "timings.json"),
      JSON.stringify(
        {
          scope:
            "Synthetic real edit/finalization/exports integration, not speedup claim",
          publishMs,
          original: original.report.timings,
          edited: edited.report.timings,
          regenerated: regenerated.report.timings,
        },
        null,
        2,
      ),
    );
    // Losing the parent during an uncommitted partial write must release the
    // child UI and report a confirmed abort or an unconfirmed outcome, never success.
    await editor.evaluate(() => {
      exportOrderResult = async (input, emit) => {
        await emit("projekt.pbn", new Blob(["parent close fixture"]));
        msg("Test zamknięcia listy zamówień");
        await cancellable(new Promise(() => {}));
      };
    });
    await editor.locator("#order-editor-publish").click();
    await editor.waitForFunction(() =>
      $("st").textContent.includes("Test zamknięcia"),
    );
    p.on("dialog", (d) => d.accept());
    await p.close();
    await editor.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
    );
    assert.match(
      await editor.locator("#order-editor-message").innerText(),
      /Nie zapisano nowej wersji|Nie udało się potwierdzić zapisu/,
    );
    for (const page of [p, editor, staleEditor])
      page.on("dialog", (d) => d.accept());
    await context.close();
    context = null;
    p = await open();
    await choose(p);
    const restored = await current();
    assert.deepEqual(restored.result, final.result);
    assert.equal(restored.svg, final.svg);
    await review(p);
    await p.locator("#order-review-details > summary").click();
    assert.match(
      await p.locator("#order-review-summary").innerText(),
      /Ręcznie poprawiona wersja/,
    );
    assert(await p.locator("#order-review-approve").isEnabled());
    await p.locator("[data-order-history]").selectOption(oldVersion);
    await p.waitForFunction(
      () =>
        orderReviewSession?.view?.historical &&
        orderReviewSession.imageReady &&
        !orderReviewSession.pending,
    );
    assert.equal(
      await p.evaluate(() => orderReviewSession.view.result.approvedAt),
      original.result.approvedAt,
    );
    assert(await p.locator("#order-review-approve").isDisabled());
    assert.deepEqual((await current()).result, final.result);
    assert.deepEqual(errors, []);
    console.log(
      "PASS order corrections: real deferred edit/finalization/PNG/SVG/PBN, exact colors/curves and parent draft, pinned provenance, old approved files unchanged, sibling draft, stale editor, injected review blocker, cancellation/frame mismatch, fresh QA import and actual restart.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
