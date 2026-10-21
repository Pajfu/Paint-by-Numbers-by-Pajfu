const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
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
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    await page.evaluate(require("./helpers/synthetic-canvas.cjs"));
    const workers = await page.evaluate(async () => {
      const NativeWorker = Worker,
        messages = [];
      let created = 0;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          created++;
        }
        postMessage(payload, ...args) {
          messages.push({
            data: payload.data?.length || 0,
            labs: payload.labs?.length || 0,
          });
          return super.postMessage(payload, ...args);
        }
      };
      const W = 72,
        H = 56,
        data = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) =>
          i % 4 === 3
            ? 255
            : Math.floor((Math.floor(i / 4) % W) / 18) * 60 + 20,
        ),
        labs = new Float32Array(W * H * 3),
        options = {
          colors: 4,
          seed: 42,
          px: 20,
          minFacetPixels: 16,
          fieldBudgetMode: "off",
        };
      for (let i = 0; i < W * H; i++)
        labs.set(PBN.lab(Array.from(data.subarray(i * 4, i * 4 + 3))), i * 3);
      const prepared = { key: "worker-fixture", labs },
        comparable = (q) =>
          JSON.stringify({
            cm: Array.from(q.cm),
            pal: q.pal,
            source: Array.from(q.sourceRGB),
            original: Array.from(q.originalCM),
          }),
        expected = comparable(PBN.process(data, W, H, options)),
        first = await runEngine(data, W, H, options, prepared),
        second = await runEngine(data, W, H, options, prepared);
      const reused =
          created === 1 &&
          messages[0].data === data.length &&
          messages[1].data === 0 &&
          messages[1].labs === 0,
        exact =
          comparable(first) === expected && comparable(second) === expected,
        live = data.length === W * H * 4 && labs.length === W * H * 3;
      const pending = runEngine(data, W, H, options, prepared).then(
        () => false,
        (e) => e.message.includes("Anulowano"),
      );
      cancelOperation();
      const canceled = await pending;
      const resumed = await runEngine(data, W, H, options, prepared),
        recreated = created === 2;
      const oldWorker = idleWorkers.get("engine");
      discardWorker(oldWorker);
      const third = await runEngine(data, W, H, options, prepared),
        eviction = created === 3 && comparable(third) === expected;
      const changed = data.slice();
      changed.fill(100, 0, 20);
      const changedLabs = new Float32Array(labs.length);
      for (let i = 0; i < W * H; i++)
        changedLabs.set(
          PBN.lab(Array.from(changed.subarray(i * 4, i * 4 + 3))),
          i * 3,
        );
      const changedResult = await runEngine(changed, W, H, options, {
          key: "new-frame",
          labs: changedLabs,
        }),
        invalidation =
          comparable(changedResult) ===
          comparable(PBN.process(changed, W, H, options));
      let failed = false;
      try {
        await workerJob(
          "failure",
          () => "onmessage=()=>postMessage({error:'controlled failure'})",
          {},
        );
      } catch {
        failed = true;
      }
      const failureRecovery =
        failed && !pendingEngine && !idleWorkers.has("failure");
      await workerJob(
        "small-one",
        () => "onmessage=()=>postMessage({result:1})",
        {},
      );
      await workerJob(
        "small-two",
        () => "onmessage=()=>postMessage({result:1})",
        {},
      );
      const boundedIdle =
        idleWorkers.size === 1 && !idleWorkers.has("small-one");
      await workerJob(
        "adaptive",
        () => "onmessage=()=>postMessage({result:1})",
        {},
      );
      const releasedAdaptive = idleWorkers.size === 0;
      const waiting = workerJob(
        "navigation",
        () => "onmessage=()=>setTimeout(()=>postMessage({result:1}),100)",
        {},
      ).then(
        () => false,
        () => true,
      );
      const token = operation;
      dispatchEvent(new Event("pagehide"));
      const navigationCanceled =
        (await waiting) && operation > token && !pendingEngine;
      const originalWK = wk,
        originalPrepared = preparedFrame,
        cv = document.createElement("canvas");
      cv.width = cv.height = 300;
      const frameContext = cv.getContext("2d"),
        pixels = frameContext.createImageData(300, 300);
      for (let p = 0; p < 300 * 300; p++) {
        pixels.data[p * 4] = p % 256;
        pixels.data[p * 4 + 1] = (p * 13) % 256;
        pixels.data[p * 4 + 2] = (p * 71) % 256;
        pixels.data[p * 4 + 3] = 255;
      }
      frameContext.putImageData(pixels, 0, 0);
      wk = () => cv;
      const sentinel = { key: "kept" };
      preparedFrame = sentinel;
      const preparing = prepareFrame(20, "new-canceled-frame", operation).then(
        () => false,
        () => true,
      );
      operation++;
      const frameCanceled = (await preparing) && preparedFrame === sentinel;
      const fresh = await prepareFrame(20, "resumed-frame", operation),
        expectedLabs = new Float32Array(300 * 300 * 3);
      for (let i = 0; i < 300 * 300; i++)
        expectedLabs.set(
          PBN.lab(Array.from(pixels.data.subarray(i * 4, i * 4 + 3))),
          i * 3,
        );
      const frameResumed =
        fresh.labs.length === 300 * 300 * 3 &&
        fresh.labs.every((v, i) => v === expectedLabs[i]) &&
        fresh.data.length === 300 * 300 * 4;
      wk = originalWK;
      preparedFrame = originalPrepared;
      for (const worker of [...idleWorkers.values()]) discardWorker(worker);
      window.Worker = NativeWorker;
      return {
        reused,
        exact,
        live,
        canceled,
        recreated,
        resumed: comparable(resumed) === expected,
        eviction,
        invalidation,
        failureRecovery,
        boundedIdle,
        releasedAdaptive,
        navigationCanceled,
        frameCanceled,
        frameResumed,
        messages,
        created,
      };
    });
    for (const key of [
      "reused",
      "exact",
      "live",
      "canceled",
      "recreated",
      "resumed",
      "eviction",
      "invalidation",
      "failureRecovery",
      "boundedIdle",
      "releasedAdaptive",
      "navigationCanceled",
      "frameCanceled",
      "frameResumed",
    ])
      assert.equal(workers[key], true, key);
    const maps = await page.evaluate(async () => {
      const shapes = [
          new Uint8Array(100000),
          Uint8Array.from({ length: 100000 }, (_, i) => i % 251),
          Uint8Array.from(
            { length: 100000 },
            (_, i) => Math.floor(i / 100) % 8,
          ),
        ],
        rows = [];
      for (const a of shapes) {
        const packed = packByteMap(a),
          json = byteMapJSON(packed),
          decoded = projectByteMap(json, a.length),
          restored = unpackByteMap(packed);
        if (!a.every((v, i) => v === decoded[i] && v === restored[i]))
          throw Error("map roundtrip");
        rows.push({
          rawBytes: a.byteLength,
          packedBytes: packed.runs?.byteLength || packed.byteLength,
          jsonBytes: JSON.stringify(json).length,
          oldJSONBytes: JSON.stringify(Array.from(a)).length,
        });
        restored[0] ^= 1;
        if (a[0] === restored[0]) throw Error("alias");
      }
      let invalid = 0;
      for (const data of [[1], [1, 0], [1, -1], [256, 3], [1, 4], [1, NaN]])
        try {
          decodeRuns(data, 3);
        } catch {
          invalid++;
        }
      const W = 100,
        H = 100;
      R = {
        W,
        H,
        px: 20,
        size: fixtureCanvas(W, H, 20),
        smoothing: "off",
        toleranceMm: 0,
        brushMm: 1,
        minFontPt: 4.5,
        cm: new Uint8Array(W * H),
        pri: new Uint8Array(W * H),
        protect: new Uint8Array(W * H),
        pal: [{ id: "one", c: [100, 120, 140], on: true }],
      };
      rf(R);
      const cv = document.createElement("canvas");
      cv.width = cv.height = 100;
      orig = orig0 = cv;
      hist = [];
      redoStack = [];
      rememberEdit();
      R.cm.fill(0);
      R.smoothing = "strong";
      rememberEdit();
      undo();
      const before = JSON.stringify({
          cm: Array.from(R.cm),
          smoothing: R.smoothing,
          hist: hist.length,
          redo: redoStack.length,
        }),
        saved = projectData();
      paintingSaved();
      await openProject(new File([JSON.stringify(saved)], "packed.pbn"));
      const after = JSON.stringify({
        cm: Array.from(R.cm),
        smoothing: R.smoothing,
        hist: hist.length,
        redo: redoStack.length,
      });
      const current = R;
      let unsupported = false;
      try {
        await openProject(
          new File([JSON.stringify({ ...saved, version: 2 })], "old.pbn"),
        );
      } catch {
        unsupported = R === current;
      }
      return {
        rows,
        invalid,
        roundtrip: before === after,
        version: saved.version,
        deduplicated: saved.original === null,
        unsupported,
      };
    });
    assert.equal(maps.invalid, 6);
    assert(maps.roundtrip && maps.deduplicated && maps.unsupported);
    assert.equal(maps.version, 3);
    assert(maps.rows.every((r) => r.packedBytes <= r.rawBytes));
    const detection = await page.evaluate(async () => {
      const original = { mpLoad, anLoad, search: FaceSearch.search },
        cv = document.createElement("canvas");
      cv.width = 140;
      cv.height = 120;
      let faceCalls = 0,
        animalCalls = 0;
      const faceModel = {},
        animalModel = {
          detect: () => {
            animalCalls++;
            return { detections: [] };
          },
        };
      mpLoad = async () => faceModel;
      anLoad = async () => animalModel;
      faceInference = null;
      animalInference = null;
      fcache = { k: null };
      acache = { k: null };
      FaceSearch.search = async () => {
        faceCalls++;
        return {
          landmarks: [],
          stats: {
            errors: [],
            invalid: 0,
            globalFaces: 0,
            tiles: 1,
            unconfirmed: 0,
          },
        };
      };
      const data = () =>
        cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
      try {
        await detectFaceFeatures(cv, 140, 120, data(), "one", false);
        const first = fcache.v;
        await detectFaceFeatures(cv, 140, 120, data(), "two", true);
        const rebuilt =
          first !== fcache.v && first.faceMask !== fcache.v.faceMask;
        await detectAnimals(cv, 140, 120, data(), "one");
        await detectAnimals(cv, 140, 120, data(), "two");
        const reused = faceCalls === 1 && animalCalls === 1;
        cv.getContext("2d").fillRect(0, 0, 1, 1);
        await detectFaceFeatures(cv, 140, 120, data(), "three", true);
        await detectAnimals(cv, 140, 120, data(), "three");
        const invalidated = faceCalls === 2 && animalCalls === 2;
        let canceled = false;
        operation++;
        try {
          await detectFaceFeatures(
            cv,
            140,
            120,
            data(),
            "old",
            true,
            operation - 1,
          );
        } catch {
          canceled = true;
        }
        return { reused, rebuilt, invalidated, canceled };
      } finally {
        mpLoad = original.mpLoad;
        anLoad = original.anLoad;
        FaceSearch.search = original.search;
        faceInference = null;
        animalInference = null;
        fcache = { k: null };
        acache = { k: null };
      }
    });
    assert(Object.values(detection).every(Boolean), JSON.stringify(detection));
    assert.deepEqual(errors, []);
    const printable = await page.evaluate(async () => {
      const W = 450,
        H = 550;
      R = {
        W,
        H,
        px: 10,
        size: "45x55",
        smoothing: "off",
        toleranceMm: 0,
        brushMm: 1,
        minFontPt: 4.5,
        cm: Uint8Array.from({ length: W * H }, (_, i) => +(i % W > W / 2)),
        pal: [
          { id: "one", c: [100, 120, 140], on: true },
          { id: "two", c: [180, 190, 200], on: true },
        ],
      };
      rf(R);
      let blob;
      dl = (b) => (blob = b);
      printTiles("A4");
      return blob.text();
    });
    const printPage = await browser.newPage();
    await printPage.setContent(printable);
    const body = await printPage.locator("#pbn-print-pattern").innerHTML(),
      sections = await printPage.locator("section").count(),
      screens = [];
    for (const i of [0, 1, sections - 1])
      screens.push(await printPage.locator("section").nth(i).screenshot());
    const expanded = printable.replaceAll(
      '<use href="#pbn-print-pattern"/>',
      body,
    );
    await printPage.setContent(expanded);
    for (const [index, i] of [0, 1, sections - 1].entries())
      assert.deepEqual(
        await printPage.locator("section").nth(i).screenshot(),
        screens[index],
        "Shared print geometry equals inline SVG",
      );
    assert(sections > 1);
    await printPage.close();
    const htmlHash = crypto
      .createHash("sha256")
      .update(fs.readFileSync("malowanie-po-numerach.html"))
      .digest("hex");
    fs.writeFileSync(
      "benchmark/performance-workflow-results.json",
      JSON.stringify(
        {
          htmlHash,
          workers,
          maps,
          detection,
          print: {
            sections,
            identicalPixels: true,
            sharedBytes: Buffer.byteLength(printable),
            expandedBytes: Buffer.byteLength(expanded),
          },
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS reusable Workers/ownership/cancel/recovery, exact prepared LAB, bounded map compression/project v3/Undo/Redo, exact-pixel inference reuse with fresh masks.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
