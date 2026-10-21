const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const checks = await page.evaluate(async () => {
      const ensure = (condition, message) => {
          if (!condition) throw Error(message);
        },
        checks = [];
      const W = 450,
        H = 450,
        cm = Uint8Array.from({ length: W * H }, (_, i) =>
          i % W < W / 2 ? 0 : 1,
        );
      R = {
        W,
        H,
        cm,
        px: 10,
        size: "45x45",
        land: false,
        originalCM: cm.slice(),
        pri: new Uint8Array(cm.length),
        protect: new Uint8Array(cm.length),
        smoothing: "off",
        toleranceMm: 0,
        minFontPt: 4.5,
        brushMm: 1,
        pal: [
          { id: "a", c: [30, 60, 90], on: true },
          { id: "b", c: [220, 180, 150], on: true },
        ],
        numberById: { a: 6, b: 9 },
      };
      R.sourceRGB = Uint8Array.from(
        { length: cm.length * 3 },
        (_, i) => R.pal[cm[Math.floor(i / 3)]].c[i % 3],
      );
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 450;
      orig = orig0 = img = canvas;
      $("size").value = "45x45";
      $("land").checked = false;
      $("smoothing").value = "off";
      rf(R);
      tabTo("pv");
      const before = R,
        good = projectData();
      for (const mutate of [
        (p) => (p.result.px = 20),
        (p) => (p.result.numberById.b = 6),
        (p) => (p.result.brushMm = -1),
        (p) => (p.result.minFontPt = 20),
        (p) => (p.result.toleranceMm = 9),
        (p) => (p.controls.size.value = "55x75"),
      ]) {
        const bad = structuredClone(good);
        mutate(bad);
        let rejected = false;
        try {
          await openProject(new File([JSON.stringify(bad)], "invalid.pbn"));
        } catch (_) {
          rejected = true;
        }
        ensure(
          rejected && R === before && orig === canvas,
          "Invalid project replaced live work",
        );
      }
      ensure(
        await openProject(new File([JSON.stringify(good)], "valid.pbn")),
        "Valid physical project did not open",
      );
      checks.push(
        "physical-scale-paint-number-and-parameter-validation-atomic",
      );
      ensure(!paintingUnsaved(), "Opened project is not clean");
      rememberEdit();
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      ensure(event.defaultPrevented, "Edited work has no unload guard");
      const confirmOriginal = window.confirm;
      window.confirm = () => false;
      const current = R;
      ensure(
        (await openProject(new File([JSON.stringify(good)], "replace.pbn"))) ===
          false && R === current,
        "Declined import replaced work",
      );
      const nativeImage = window.Image,
        decoded = [];
      window.Image = function () {
        const image = document.createElement("canvas");
        image.width = image.naturalWidth = 450;
        image.height = image.naturalHeight = 450;
        decoded.push(image);
        return image;
      };
      try {
        const source = orig;
        lf(new File(["x"], "replacement.png", { type: "image/png" }));
        decoded[0].onload();
        await gen();
        aiRestore();
        ensure(
          R === current && orig === source && hist.length > 0,
          "Declined image/regeneration/restore lost edits",
        );
      } finally {
        window.Image = nativeImage;
      }
      const download = dl;
      let saved;
      dl = (blob) => (saved = blob);
      try {
        $("size").value = "55x75";
        $("save-project").onclick();
        ensure(
          paintingUnsaved() && JSON.parse(await saved.text()).result === null,
          "Saving another frame cleared unsaved painting edits",
        );
        $("size").value = "45x45";
        $("save-project").onclick();
        ensure(
          JSON.parse(await saved.text()).result !== null,
          "Saving the current frame omitted edits",
        );
      } finally {
        dl = download;
      }
      ensure(!paintingUnsaved(), "Save did not clear dirty status");
      rememberEdit();
      ensure(paintingUnsaved(), "New edit after save is clean");
      window.confirm = confirmOriginal;
      checks.push("unsaved-edits-unload-declined-replacement-and-save");

      // Exact same geometry/QA, shared across an immutable export set.
      paintingSaved();
      const expected = [
        svgDocument(R, true, false),
        svgDocument(R, true, true),
        svgDocument(R, false, true),
      ];
      let diagnoses = 0,
        micros = 0,
        semantics = 0;
      const diagnose = Paintability.diagnose,
        micro = Paintability.microfieldMetrics,
        semantic = refreshSemanticWarnings;
      Paintability.diagnose = (...args) => {
        diagnoses++;
        return diagnose(...args);
      };
      Paintability.microfieldMetrics = (...args) => {
        micros++;
        return micro(...args);
      };
      refreshSemanticWarnings = (...args) => {
        semantics++;
        return semantic(...args);
      };
      let session;
      try {
        session = createExportSession(R);
        ensure(session, "Valid export set rejected");
        for (const [i, fill, labels] of [
          [0, true, false],
          [1, true, true],
          [2, false, true],
        ])
          ensure(
            session.svg(fill, labels) === expected[i],
            "SVG changed in shared export set",
          );
      } finally {
        Paintability.diagnose = diagnose;
        Paintability.microfieldMetrics = micro;
        refreshSemanticWarnings = semantic;
      }
      ensure(
        diagnoses === 1 && micros === 1 && semantics === 1,
        "Export set repeated QA: " + [diagnoses, micros, semantics],
      );
      const pngA = await renderPNGBlob(R, "pnt", 25, exportAttribution(R));
      const snapshot = await session.png("pnt", 25);
      ensure(
        String(new Uint8Array(await pngA.arrayBuffer())) ===
          String(new Uint8Array(await snapshot.arrayBuffer())),
        "PNG changed in shared export set",
      );
      R.pal[0].c = [255, 0, 0];
      R.geometry.chains[0].points[0][0] += 1;
      ensure(
        session.svg(true, true) === expected[1],
        "Live edit changed immutable export set",
      );
      await openProject(new File([JSON.stringify(good)], "restore.pbn"));
      checks.push("one-fresh-qa-exact-svg-png-and-private-snapshot");

      lists = paletteLibrary.palettes;
      li = 0;
      const beforeLibrary = paletteLibrary.palettes.length;
      const file = new File(
        [
          JSON.stringify({
            format: "pbn-palette",
            version: 1,
            name: "Audit import",
            colors: [{ id: "audit", c: [12, 34, 56], on: true }],
          }),
        ],
        "audit.json",
      );
      await $("palette-file").onchange({
        target: { files: [file], value: "fake" },
      });
      ensure(
        paletteLibrary.palettes.length === beforeLibrary + 1,
        "Valid palette not imported",
      );
      const library = JSON.stringify(paletteLibrary),
        stored = localStorage.getItem(PALETTE_LIBRARY_KEY);
      await $("palette-file").onchange({
        target: { files: [file], value: "fake" },
      });
      ensure(
        JSON.stringify(paletteLibrary) === library &&
          localStorage.getItem(PALETTE_LIBRARY_KEY) === stored,
        "Duplicate import mutated palette library",
      );
      checks.push("duplicate-legacy-palette-import-is-transactional");

      const provider = AI.provider,
        pending = [];
      AI.provider = {
        collect: () => new Promise((resolve) => pending.push(resolve)),
      };
      const startJob = (id) => {
        job = { id, key: crKey(), imageRevision: imgSeq, status: "pending" };
        jb[id] = {};
        return job;
      };
      const upload = () =>
        $("aif").onchange({
          target: {
            files: [new File(["x"], "ai.png", { type: "image/png" })],
            value: "fake",
          },
        });
      startJob("stale-source");
      job.imageRevision--;
      await upload();
      ensure(!pending.length, "Old source job accepted a new upload");
      startJob("a");
      const late = upload();
      startJob("b");
      pending.shift()(canvas);
      await late;
      ensure(job.id === "b" && !aiRes, "AI result crossed job ownership");
      const a = upload(),
        b = upload();
      pending[1](canvas);
      await b;
      const selected = aiRes;
      pending[0](new Image());
      await a;
      ensure(aiRes === selected, "Older AI upload won");
      const source = orig;
      crop.x += 0.01;
      aiAccept();
      ensure(orig === source, "AI accepted stale crop");
      crop.x -= 0.01;
      aiReset();
      startJob("c");
      pending.length = 0;
      const stale = upload();
      imgSeq++;
      pending[0](canvas);
      await stale;
      ensure(!aiRes, "AI accepted stale source image");
      AI.provider = provider;
      aiReset();
      checks.push("ai-late-job-source-crop-and-reversed-upload-guards");

      // Oversized derived views are evicted without dropping compressed history.
      R.frameKey = workflowFrameKey();
      const s = editSnapshot();
      editorSnapshotViews.get(s).test = new Uint8Array(
        editorViewByteBudget + 1,
      );
      trimEditorViews([s]);
      ensure(
        !editorSnapshotViews.has(s) && unpackByteMap(s.cm).length === cm.length,
        "Undo cache eviction lost raster history",
      );
      const map = Array.from(R.cm);
      R.cm = R.cm.map((v) => 1 - v);
      rf(R);
      await restoreEdit(s);
      ensure(
        map.every((v, i) => R.cm[i] === v),
        "Evicted Undo changed the map",
      );
      checks.push("bounded-derived-undo-cache-with-revalidated-restore");
      const order = { name: "Synthetic batch", items: [] };
      order.items = Array.from({ length: 500 }, (_, i) => ({
        name: `test-${i}.png`,
        settings: OrderFolders.defaults(),
        error: "",
        result: null,
      }));
      const entries = order.items.map((row) => createOrderPhoto(order, row));
      ensure(
        entries.every(
          (e) => !e.configReady && !e.config.querySelector("select"),
        ),
        "Unselected order inspectors were eagerly built",
      );
      entries[0].ensureConfig();
      entries[0].ensureConfig();
      ensure(
        entries[0].config.querySelectorAll("select").length === 5 &&
          entries.slice(1).every((e) => !e.configReady),
        "Selecting a photo built other inspectors",
      );
      checks.push("500-order-cards-create-only-the-selected-inspector");
      return checks;
    });
    assert.equal(checks.length, 7);
    assert.deepEqual(errors, []);
    console.log("PASS audit fixes:", checks);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
