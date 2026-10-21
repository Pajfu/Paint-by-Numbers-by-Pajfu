const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    errors = [],
    out = path.resolve("benchmark/outputs/optimization-review/manual-boundary");
  fs.mkdirSync(out, { recursive: true });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    await p.evaluate(require("./helpers/synthetic-canvas.cjs"));
    p.on("dialog", (d) => (d.type() === "confirm" ? d.accept() : d.dismiss()));
    await p.evaluate(async () => {
      const W = 120,
        H = 120,
        cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = i % W,
            y = Math.floor(i / W);
          if ((x - 20) ** 2 + (y - 25) ** 2 < 49) return 3;
          return x < 40 + 3 * Math.sin(y / 12)
            ? 0
            : x < 80 + 3 * Math.sin(y / 12)
              ? 1
              : 2;
        });
      R = {
        W,
        H,
        cm,
        px: 20,
        size: fixtureCanvas(W, H, 20),
        land: false,
        originalCM: cm.slice(),
        repairReferenceCM: cm.slice(),
        sourceRGB: new Uint8Array(cm.length * 3),
        pri: new Uint8Array(cm.length),
        protect: new Uint8Array(cm.length),
        smoothing: "adaptive",
        toleranceMm: 1.2,
        minFontPt: 4.5,
        brushMm: 1,
        pal: [
          [70, 70, 70],
          [210, 170, 130],
          [110, 140, 170],
          [210, 80, 100],
        ].map((c, i) => ({ c, id: "paint" + i, on: true })),
        numberById: { paint0: 1, paint1: 2, paint2: 3, paint3: 4 },
      };
      for (let i = 0; i < cm.length; i++)
        R.sourceRGB.set(R.pal[cm[i]].c, i * 3);
      const source = document.createElement("canvas");
      source.width =
        source.height =
        source.naturalWidth =
        source.naturalHeight =
          120;
      orig = orig0 = img = source;
      hist = [];
      redoStack = [];
      $("dt").value = "3";
      $("fr").checked = false;
      rf(R);
      await prepareAdaptiveContours(R);
      tabTo("pv");
      window.boundaryBefore = Array.from(R.cm);
      window.boundaryChains = Object.fromEntries(
        R.geometry.chains.map((c) => [
          JSON.stringify(c.raw),
          JSON.stringify(c.points),
        ]),
      );
      window.boundaryEvidence = JSON.stringify([
        Array.from(R.originalCM),
        Array.from(R.pri),
        Array.from(R.sourceRGB),
      ]);
      window.boundaryJobs = 0;
      const old = runAdaptiveWorker;
      runAdaptiveWorker = (...args) => {
        window.boundaryJobs++;
        return old(...args);
      };
      runPaintabilityBatch = () => {
        throw Error("Manual shape must never trigger automatic repair");
      };
    });
    await p.locator("#edit-tool").selectOption("boundary");
    await p.locator("#boundary-radius").fill("10");
    const beforeImage = await p.evaluate(() =>
      paint(R, 3, "pnt").toDataURL("image/png"),
    );
    fs.writeFileSync(
      path.join(out, "before-render.png"),
      Buffer.from(beforeImage.split(",")[1], "base64"),
    );
    await p.locator("#editor-viewport").scrollIntoViewIfNeeded();
    async function screen(point) {
      return p.evaluate((point) => {
        const v = $("editor-viewport"),
          b = $("pv").getBoundingClientRect(),
          rect = v.getBoundingClientRect();
        v.scrollLeft +=
          b.left + (point[0] / R.W) * b.width - rect.left - v.clientWidth / 2;
        v.scrollTop +=
          b.top + (point[1] / R.H) * b.height - rect.top - v.clientHeight / 2;
        const r = $("pv").getBoundingClientRect();
        return {
          x: r.left + (point[0] / R.W) * r.width,
          y: r.top + (point[1] / R.H) * r.height,
          scale: r.width / R.W,
        };
      }, point);
    }
    async function select() {
      const c = await screen([60, 60]);
      await p.mouse.click(c.x, c.y);
    }
    async function grip() {
      const point = await p.evaluate(() => {
        const id = R.a.id[60 * R.W + 60],
          chain = R.geometry.chains.find(
            (c) =>
              [c.left, c.right].includes(id) &&
              c.raw.some((p) => p[0] > 70 && p[1] === 60),
          );
        return BoundaryEditing.nearest(chain.points, [80, 60]).point;
      });
      return screen(point);
    }
    await p
      .locator("#editor-viewport")
      .screenshot({ path: path.join(out, "before.png") });
    await select();
    let c = await grip();
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(c.x + 4 * c.scale, c.y, { steps: 12 });
    assert.equal(
      await p.evaluate(() => boundaryJobs),
      0,
      "No worker while dragging",
    );
    assert.equal(
      await p.evaluate(() => hist.length),
      0,
      "No history before release",
    );
    await p.keyboard.press("Escape");
    await p.mouse.up();
    assert(
      await p.evaluate(
        () =>
          !boundaryEditor.drag &&
          R.cm.every((v, i) => v === boundaryBefore[i]) &&
          hist.length === 0,
      ),
    );
    c = await grip();
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(c.x + 4 * c.scale, c.y, { steps: 10 });
    await p.mouse.up();
    const draft = await p.evaluate(() => ({
      pending: R.editorPending,
      shape: R.editorShapePending,
      history: hist.length,
      jobs: boundaryJobs,
      changes: R.cm.reduce((s, c, i) => s + (c !== boundaryBefore[i]), 0),
      blocked: !productionReady(R, true),
      message: $("st").textContent,
      map: Array.from(R.cm),
      project: projectData(),
      evidence:
        JSON.stringify([
          Array.from(R.originalCM),
          Array.from(R.pri),
          Array.from(R.sourceRGB),
        ]) === boundaryEvidence,
      preservedChains: R.geometry.chains.every(
        (c) =>
          !boundaryChains[JSON.stringify(c.raw)] ||
          boundaryChains[JSON.stringify(c.raw)] === JSON.stringify(c.points),
      ),
      timing: R.editorTiming,
    }));
    assert(
      draft.pending && draft.shape && draft.blocked && draft.changes > 0,
      JSON.stringify({ ...draft, project: null, map: null }),
    );
    assert.equal(draft.history, 1);
    assert.equal(draft.jobs, 0);
    assert(draft.evidence);
    assert(
      draft.preservedChains,
      "Unedited shared chains must remain identical in the draft",
    );
    await p
      .locator("#editor-viewport")
      .screenshot({ path: path.join(out, "draft.png") });
    await p.evaluate(async () => undo());
    assert(
      await p.evaluate(
        () => !R.editorPending && R.cm.every((v, i) => v === boundaryBefore[i]),
      ),
    );
    await p.evaluate(async () => $("redo").onclick());
    assert.deepEqual(await p.evaluate(() => Array.from(R.cm)), draft.map);
    // Actual pointer coordinates at a new zoom, then pointercancel.
    await p.evaluate(() => setEditorZoom(2));
    await select();
    c = await grip();
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(c.x - 3 * c.scale, c.y, { steps: 6 });
    assert(
      await p.evaluate(() => !!boundaryEditor.drag),
      await p.evaluate(() =>
        JSON.stringify({
          selected: boundaryEditor.selected,
          message: $("st").textContent,
          mode: editorView.mode,
          finished: editorView.finished,
          pending: R.editorPending,
          shape: R.editorShapePending,
          same: R.editorPartition === R.cm,
        }),
      ),
    );
    await p.evaluate(() =>
      stk.dispatchEvent(
        new PointerEvent("pointercancel", {
          pointerId: boundaryEditor.drag.id,
          bubbles: true,
        }),
      ),
    );
    await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => Array.from(R.cm)), draft.map);
    assert.equal(await p.evaluate(() => hist.length), 1);
    // A second successful drag remains a separate undo step, without fitting.
    c = await grip();
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.move(c.x - 3 * c.scale, c.y, { steps: 6 });
    await p.mouse.up();
    assert.equal(await p.evaluate(() => hist.length), 2);
    assert.equal(await p.evaluate(() => boundaryJobs), 0);
    await p.evaluate(async () => undo());
    assert.deepEqual(await p.evaluate(() => Array.from(R.cm)), draft.map);
    const saved = draft.project;
    // Fresh session: map + optional draft metadata + undo history survive .pbn v3.
    const fresh = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    });
    fresh.on("pageerror", (e) => errors.push(e.message));
    await fresh.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    await fresh.evaluate(require("./helpers/synthetic-canvas.cjs"));
    await fresh.evaluate(async (saved) => {
      fixtureCanvas(saved.result.W, saved.result.H, saved.result.px);
      window.confirm = () => true; // Deliberate replacement in later roundtrips.
      return openProject(new File([JSON.stringify(saved)], "manual.pbn"));
    }, saved);
    assert.deepEqual(await fresh.evaluate(() => Array.from(R.cm)), draft.map);
    assert(
      await fresh.evaluate(async () => {
        $("edit-tool").value = "boundary";
        const id = R.a.id[25 * R.W + 20],
          chain = R.geometry.chains.find(
            (c) => c.start === c.end && [c.left, c.right].includes(id),
          ),
          point = BoundaryEditing.nearest(chain.points, [27, 25]).point,
          gesture = BoundaryEditing.prepare(R, chain, point, 10),
          before = R.cm.slice();
        commitBoundaryDrag({
          result: R,
          geometry: R.geometry,
          selected: id,
          hit: { chain, point },
          gesture,
          delta: [2, 0],
        });
        if (
          !R.editorPending ||
          R.a.n !== 4 ||
          R.cm.every((v, i) => v === before[i])
        )
          return false;
        const expected = R.cm.slice();
        return (
          (await finishEditorEdits()) &&
          R.a.n === 4 &&
          R.cm.every((v, i) => v === expected[i])
        );
      }),
      "Closed shared loop must survive draft reconstruction and final validation",
    );
    await fresh.evaluate(
      async (saved) =>
        openProject(new File([JSON.stringify(saved)], "manual.pbn")),
      saved,
    );
    assert(
      await fresh.evaluate(
        () =>
          R.editorPending && R.editorShapePending && !productionReady(R, true),
      ),
    );
    assert(
      await fresh.evaluate(async () => {
        const live = R,
          geometry = R.geometry,
          map = R.cm,
          old = runAdaptiveWorker;
        runAdaptiveWorker = async () => {
          throw Error("controlled manual edge failure");
        };
        try {
          const ok = await finishEditorEdits();
          return (
            !ok &&
            R === live &&
            R.geometry === geometry &&
            R.cm === map &&
            R.editorPending
          );
        } finally {
          runAdaptiveWorker = old;
        }
      }),
      "Failed final fitting must preserve the entire editable draft",
    );
    const final = await fresh.evaluate(async () => {
      const map = Array.from(R.cm),
        start = performance.now();
      const ok = await finishEditorEdits();
      return {
        ok,
        pending: R.editorPending,
        shape: R.editorShapePending,
        same: map.every((c, i) => c === R.cm[i]),
        adaptive: R.geometry.adaptive,
        svg: svgDocument(R, false),
        image: paint(R, 3, "pnt").toDataURL("image/png"),
        project: projectData(),
        fields: R.a.n,
        elapsedMs: performance.now() - start,
        timing: R.editorTiming,
      };
    });
    assert(
      final.ok &&
        !final.pending &&
        !final.shape &&
        final.same &&
        final.adaptive,
    );
    assert.equal(final.fields, 4);
    fs.writeFileSync(path.join(out, "after.svg"), final.svg);
    fs.writeFileSync(
      path.join(out, "after-render.png"),
      Buffer.from(final.image.split(",")[1], "base64"),
    );
    await fresh
      .locator("#editor-viewport")
      .screenshot({ path: path.join(out, "after.png") });
    await fresh.evaluate(
      async (project) =>
        openProject(new File([JSON.stringify(project)], "final.pbn")),
      final.project,
    );
    assert.deepEqual(await fresh.evaluate(() => Array.from(R.cm)), draft.map);
    // A protected neighbor is a hard lock. Removal itself is undoable.
    await p.evaluate(() => {
      R.protect[R.a.pos[R.a.id[60 * R.W + 60]]] = 1;
    });
    await select();
    c = await grip();
    await p.mouse.move(c.x, c.y);
    await p.mouse.down();
    await p.mouse.up();
    assert(
      await p.evaluate(
        () =>
          !boundaryEditor.drag && $("st").textContent.includes("chronionego"),
      ),
    );
    assert.equal(await p.evaluate(() => hist.length), 1);
    await p.locator("#edit-tool").selectOption("unprotect");
    const center = await screen([60, 60]);
    await p.mouse.click(center.x, center.y);
    await p.waitForFunction(() => !operationBusy && !R.protect.some((v) => v));
    assert.equal(await p.evaluate(() => hist.length), 2);
    await p.evaluate(async () => undo());
    assert(await p.evaluate(() => R.protect.some((v) => v)));
    await p.evaluate(async () => $("redo").onclick());
    assert(await p.evaluate(() => !R.protect.some((v) => v)));
    assert(
      await p.evaluate(async () => {
        const expected = R.cm.slice(),
          field = R.a.id[60 * R.W + 60];
        for (let q = R.a.off[field]; q < R.a.off[field + 1]; q++)
          expected[R.a.od[q]] = 3;
        await apply(field, 3);
        const saved = projectData();
        await openProject(
          new File([JSON.stringify(saved)], "shape-and-color.pbn"),
        );
        const ok = await finishEditorEdits();
        return ok && R.cm.every((v, i) => v === expected[i]);
      }),
    );
    assert.deepEqual(errors, []);
    const evidence = {
      scope:
        "Synthetic 120x120 editor interaction and persistence regression. Timings exclude generator and detection; not a full-image performance benchmark. Local before/after renders use identical scale.",
      htmlHash: crypto
        .createHash("sha256")
        .update(fs.readFileSync("malowanie-po-numerach.html"))
        .digest("hex"),
      draft: { changedPixels: draft.changes, timing: draft.timing },
      final: {
        elapsedMs: final.elapsedMs,
        timing: final.timing,
        fields: final.fields,
      },
      checks: [
        "real pointer drag",
        "escape",
        "pointercancel",
        "zoom2",
        "undo/redo",
        "series without worker",
        "manual lock",
        "fresh draft/final roundtrip",
        "no automatic repair",
        "source evidence unchanged",
        "unchanged shared chains retained",
        "failed final fitting preserves draft",
        "unprotect undo/redo",
        "shape then color roundtrip",
        "closed loop draft and final geometry",
      ],
    };
    fs.writeFileSync(
      path.resolve("benchmark/manual-boundary-results.json"),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(JSON.stringify(evidence));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
