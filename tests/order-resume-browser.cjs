const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-resume",
  );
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
          "resume-orders",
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
    await p.locator("#order-review-details > summary").click();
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
        ).getDirectoryHandle("resume-orders", { create: true }),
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
    const current = () =>
      p.evaluate(async () => {
        const o = orderPreparation.folder.orders[0],
          r = o.items[0],
          v = await OrderReview.inspect(o, r);
        return {
          result: r.result,
          manifest: v.manifest,
          report: v.report,
          project: await v.files.get("projekt.pbn").text(),
          svg: await v.files.get("szablon.svg")?.text(),
        };
      });
    const first = await current();
    await review(p);
    const popup = p.waitForEvent("popup");
    await p.locator("#order-review-edit").click();
    const editor = await popup;
    editor.on("pageerror", (e) => errors.push(e.message));
    await p.waitForFunction(() => !orderReviewSession.pending, null, {
      timeout: 120000,
    });
    await editor.evaluate(() => {
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      // Changing contour style is allowed, unlike changing the physical frame.
      R.smoothing = "strong";
      R.toleranceMm = 0.8;
      $("smoothing").value = "strong";
      $("tolerance-mm").value = "0.8";
    });
    assert(await editor.evaluate(() => R.editorPending));
    const download = editor.waitForEvent("download");
    await editor.locator("#save-project").click();
    const downloaded = await download;
    await downloaded.saveAs(path.join(out, "correction.pbn"));
    const draft = fs.readFileSync(path.join(out, "correction.pbn")),
      json = JSON.parse(draft.toString());
    assert.equal(json.orderOrigin.kind, "draft");
    assert.equal(
      json.orderOrigin.baseProjectSha256,
      first.manifest.artifacts.find((a) => a.name === "projekt.pbn").sha256,
    );
    assert(json.result.editorPending);
    const expected = await editor.evaluate(async () => {
      await finishEditorEdits();
      return {
        map: await OrderFolders.digest(new Blob([R.cm])),
        svg: svgDocument(R, false, true),
      };
    });
    fs.writeFileSync(path.join(out, "expected.svg"), expected.svg);
    await parentUnchanged(p);
    // This PBN also survives being opened/edited/saved in an ordinary session.
    const normal = await context.newPage();
    await normal.goto(url);
    assert(
      await normal.evaluate(
        async (text) =>
          importOrderProjectFile(
            new File([text], "published.pbn", { type: "application/json" }),
          ),
        first.project,
      ),
    );
    assert.equal(
      await normal.evaluate(() => projectData().orderOrigin.baseProjectSha256),
      json.orderOrigin.baseProjectSha256,
    );
    assert(
      await normal.evaluate(
        async (text) =>
          importOrderProjectFile(
            new File([text], "saved.pbn", { type: "application/json" }),
          ),
        draft.toString(),
      ),
    );
    assert.equal(
      await normal.evaluate(() => projectData().orderOrigin.baseProjectSha256),
      json.orderOrigin.baseProjectSha256,
    );
    await normal.close();
    for (const page of [p, editor]) page.on("dialog", (d) => d.accept());
    await context.close();
    context = null;
    p = await open();
    await choose(p);
    // Establish a different open draft in the operator's new session.
    await p.evaluate(async (base) => {
      await importOrderProjectFile(
        new File([base], "operator.pbn", { type: "application/json" }),
      );
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      openOrderPreparation();
      const o = orderPreparation.folder.orders[0];
      o.items[1].settings.size = "55x75";
      o.dirty = true;
      window.siblingBefore = JSON.stringify(
        o.document.items.find((r) => r.file === o.items[1].name),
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
    }, first.project);
    await review(p);
    const select = (buffer, name = "correction.pbn") =>
      p
        .locator("[data-order-resume-file]")
        .setInputFiles({ name, mimeType: "application/json", buffer });
    const resume = async (buffer) => {
      await p.bringToFront();
      if (!(await p.locator("#order-review").isVisible())) await review(p);
      await select(buffer);
      const [page] = await Promise.all([
        p.waitForEvent("popup"),
        p.locator("#order-review-resume").click(),
      ]);
      page.on("pageerror", (e) => errors.push(e.message));
      await p.waitForFunction(() => !orderReviewSession.pending, null, {
        timeout: 180000,
      });
      return page;
    };
    const resumeStart = Date.now(),
      resumed = await resume(draft);
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /Projekt otwarto/,
    );
    assert(
      await resumed.evaluate(
        () =>
          !!orderEditorBinding &&
          R.editorPending &&
          R.smoothing === "strong" &&
          R.toleranceMm === 0.8,
      ),
    );
    await resumed.evaluate(() => {
      gen =
        build =
        suggestSettings =
        prepareProduction =
          () => {
            throw Error("Unexpected regeneration");
          };
    });
    await resumed.locator("#order-editor-publish").click();
    await resumed.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
      null,
      { timeout: 180000 },
    );
    await idle(p);
    assert.match(
      await resumed.locator("#order-editor-message").innerText(),
      /Zapisano nową wersję/,
    );
    const corrected = await current();
    fs.writeFileSync(path.join(out, "actual.svg"), corrected.svg);
    assert.equal(corrected.svg, expected.svg);
    assert.equal(
      await resumed.evaluate(() => OrderFolders.digest(new Blob([R.cm]))),
      expected.map,
    );
    assert.equal(corrected.result.approvedAt, null);
    assert.equal(corrected.report.effective.smoothing, "strong");
    assert.equal(corrected.report.effective.toleranceMm, 0.8);
    assert.equal(
      corrected.manifest.provenance.parentManifestSha256,
      first.result.manifestSha256,
    );
    assert.equal(
      await resumed.evaluate(() => projectData().orderOrigin.baseProjectSha256),
      corrected.manifest.artifacts.find((a) => a.name === "projekt.pbn").sha256,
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
    await resumed.screenshot({
      path: path.join(out, "resumed-editor.png"),
      fullPage: true,
    });
    fs.writeFileSync(
      path.join(out, "timings.json"),
      JSON.stringify(
        {
          scope:
            "Synthetic restart/resume/full export test, not speedup or photo-quality claim",
          resumeAndPublishMs: Date.now() - resumeStart,
          timings: corrected.report.timings,
        },
        null,
        2,
      ),
    );
    resumed.on("dialog", (d) => d.accept());
    await resumed.close();
    await review(p);
    // The actual current published file may be resumed as a base too. A normal
    // import converts its publication marker into a digest of the actual file.
    const latest = await resume(Buffer.from(corrected.project));
    assert(await latest.evaluate(() => !!orderEditorBinding));
    const currentDraft = await latest.evaluate(() =>
      JSON.stringify(projectData()),
    );
    assert.equal(
      JSON.parse(currentDraft).orderOrigin.baseProjectSha256,
      corrected.manifest.artifacts.find((a) => a.name === "projekt.pbn").sha256,
    );
    latest.on("dialog", (d) => d.accept());
    await latest.close();
    const rejected = async (text, reason) => {
      const before = (await current()).result;
      const page = await resume(Buffer.from(text));
      assert.match(
        await p.locator("#order-review-message").innerText(),
        reason,
      );
      assert(await page.evaluate(() => !orderEditorBinding));
      assert.match(
        await page.locator("body").innerText(),
        /Nie otwarto korekty/,
      );
      assert.deepEqual((await current()).result, before);
      await parentUnchanged(p);
      await page.close();
    };
    // Stale real draft from the previous published version, despite same photo.
    await select(Buffer.from(currentDraft), "invalid.txt");
    assert(await p.locator("#order-review-resume").isDisabled());
    assert.equal(await p.locator("#order-review-resume-name").innerText(), "");
    await rejected(draft.toString(), /nie pochodzi z aktualnej wersji/);
    for (const mutate of [
      (p) => {
        p.crop.x = 0.7;
      },
      (p) => {
        p.result.px *= 0.9;
      },
      (p) => {
        p.controls.land.checked = !p.controls.land.checked;
      },
      (p) => {
        p.controls["production-profile"].value = "2000";
      },
      (p) => {
        p.result.sourceRGB64 =
          (p.result.sourceRGB64[0] === "A" ? "B" : "A") +
          p.result.sourceRGB64.slice(1);
      },
      (p) => {
        p.result.semanticEvidence = {
          version: 2,
          W: p.result.W,
          H: p.result.H,
          available: false,
          regions: [],
          features: [],
          detectionWarnings: ["changed evidence"],
        };
      },
    ]) {
      const candidate = JSON.parse(currentDraft);
      mutate(candidate);
      await rejected(
        JSON.stringify(candidate),
        /inne zdjęcie, dane źródła lub fizyczny kadr|Mapa pól, skala|Płótno projektu/,
      );
    }
    // A copied valid origin cannot make an unrelated same-size picture match.
    const foreign = JSON.parse(currentDraft);
    foreign.source = await p.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 900;
      c.height = 600;
      c.getContext("2d").fillRect(0, 0, 900, 600);
      return c.toDataURL();
    });
    foreign.original = null;
    await rejected(
      JSON.stringify(foreign),
      /inne zdjęcie, dane źródła lub fizyczny kadr/,
    );
    for (const [key, value] of [
      ["minFontPt", 4],
      ["brushMm", 0.6],
    ]) {
      const candidate = JSON.parse(currentDraft);
      candidate.result[key] = value;
      await rejected(
        JSON.stringify(candidate),
        /obniża minimum numeru lub pędzel/,
      );
    }
    const unmarked = JSON.parse(currentDraft);
    delete unmarked.orderOrigin;
    await rejected(JSON.stringify(unmarked), /nie pochodzi z aktualnej wersji/);
    // Cancel during validation: the new isolated editor is discarded; no late
    // result is attached and the operator's R/project/history remain identical.
    await p.evaluate(() => {
      window.resumeDocument = isolatedOrderDocument;
      isolatedOrderDocument = () => {
        const html = resumeDocument(),
          i = html.lastIndexOf("</body>");
        return (
          html.slice(0, i) +
          "<script>orderFrameFingerprint=async()=>{window.resumePaused=true;await cancellable(new Promise(()=>{}));};</script>" +
          html.slice(i)
        );
      };
    });
    await select(Buffer.from(currentDraft));
    const cancelPopup = p.waitForEvent("popup");
    await p.locator("#order-review-resume").click();
    const canceled = await cancelPopup;
    canceled.on("pageerror", (e) => errors.push(e.message));
    await canceled.waitForFunction(() => window.resumePaused);
    await p.locator("#order-review-close").click();
    if (!canceled.isClosed()) await canceled.waitForEvent("close");
    await p.evaluate(() => {
      isolatedOrderDocument = resumeDocument;
    });
    assert(
      await p.evaluate(() => !orderPreparation.busy && !orderReviewSession),
    );
    assert.deepEqual((await current()).result, corrected.result);
    await parentUnchanged(p);
    // A result imported after restart still uses the normal publisher conflict
    // protection; losing the parent version before save cannot overwrite it.
    await review(p);
    const conflict = await resume(Buffer.from(currentDraft));
    await p.evaluate(async () => {
      const o = orderPreparation.folder.orders[0],
        w = await (
          await o.handle.getFileHandle(OrderFolders.metadataName)
        ).createWritable();
      await w.write(o.text + " ");
      await w.close();
    });
    await conflict.locator("#order-editor-publish").click();
    await conflict.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
      null,
      { timeout: 120000 },
    );
    await idle(p);
    assert.match(
      await conflict.locator("#order-editor-message").innerText(),
      /zmieniły się/,
    );
    await p.evaluate(async () => {
      const o = orderPreparation.folder.orders[0],
        w = await (
          await o.handle.getFileHandle(OrderFolders.metadataName)
        ).createWritable();
      await w.write(o.text);
      await w.close();
    });
    conflict.on("dialog", (d) => d.accept());
    await conflict.close();
    assert.deepEqual((await current()).result, corrected.result);
    // A real imported singleton is accepted as an editable project, but the
    // standard QA must keep its production exports blocked until it is fixed.
    const blockedDraft = await p.evaluate((text) => {
      const doc = JSON.parse(text),
        r = doc.result,
        map = projectByteMap(r.cm, r.W * r.H);
      const index = r.W + 1,
        neighbors = [
          map[index - 1],
          map[index + 1],
          map[index - r.W],
          map[index + r.W],
        ];
      const other = map.find((color) => color !== neighbors[0]);
      if (other === undefined) throw Error("Fixture requires two colors");
      map[index] = other;
      r.cm = byteMapJSON(map);
      r.editorPending = false;
      delete r.editorPartition;
      delete r.contourCache;
      doc.history = [];
      doc.redo = [];
      return JSON.stringify(doc);
    }, currentDraft);
    const blockedEditor = await resume(Buffer.from(blockedDraft));
    assert(
      await blockedEditor.evaluate(
        () => !!orderEditorBinding && !productionReady(R, true),
      ),
    );
    await blockedEditor.locator("#order-editor-publish").click();
    await blockedEditor.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
      null,
      { timeout: 120000 },
    );
    await idle(p);
    const reviewResult = await current();
    assert.equal(reviewResult.result.status, "review");
    assert.equal(reviewResult.result.files.length, 6);
    assert(!reviewResult.svg && !reviewResult.result.approvedAt);
    await blockedEditor.evaluate(() => {
      const pixel = R.W + 1,
        field = R.a.id[pixel],
        recipient = R.cm[pixel - 1];
      apply(field, recipient);
    });
    await blockedEditor.locator("#order-editor-publish").click();
    await blockedEditor.waitForFunction(
      () => !orderEditorBinding.busy && !operationBusy,
      null,
      { timeout: 120000 },
    );
    await idle(p);
    const repaired = await current();
    assert.equal(repaired.result.status, "generated");
    assert.equal(repaired.svg, expected.svg);
    assert.equal(
      repaired.manifest.provenance.parentManifestSha256,
      reviewResult.result.manifestSha256,
    );
    await parentUnchanged(p);
    blockedEditor.on("dialog", (d) => d.accept());
    await blockedEditor.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS order resume: actual saved/downloaded pending PBN and browser restart, pixel/source/frame/lineage verification, exact manual map/contours exported, parent and sibling draft intact, published base identity, stale/forged/foreign/weaker-policy projects rejected, cancellation and metadata conflict.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
