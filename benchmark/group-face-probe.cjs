const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/group-face-stage");
fs.mkdirSync(out, { recursive: true });
const cases = [
  {
    id: "45x65",
    file: "../DodatkoweReferencje/ReferencjePicarta/45x65.png",
    size: "45x65",
    land: true,
    min: 7,
  },
  {
    id: "55x75",
    file: "../DodatkoweReferencje/ReferencjePicarta/55x75.jpg",
    size: "55x75",
    land: true,
    min: 8,
    max: 8,
  },
  {
    id: "portrait",
    file: "benchmark/images/portraits-01.jpg",
    size: "45x55",
    land: false,
    min: 1,
  },
  ...[
    "22",
    "cats-01",
    "dogs-01",
    "landscapes-01",
    "architecture-01",
    "texture-01",
  ].map((id) => ({
    id,
    file:
      id === "22"
        ? "../DodatkoweReferencje/ReferencjePicarta/22.jpg"
        : "benchmark/images/" + id + ".jpg",
    size: "45x65",
    land: true,
    max: 0,
  })),
];
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  const records = [];
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const item of cases) {
      const previous = await p.evaluate(() => imgSeq);
      await p.locator("#fi").setInputFiles(path.resolve(root, item.file));
      await p.waitForFunction((n) => !!img && imgSeq > n, previous);
      const r = await p.evaluate(async (item) => {
        $("size").value = item.size;
        $("land").checked = item.land;
        $("production-profile").value = "1024";
        crop = { x: 0.5, y: 0.5, z: 1 };
        dc();
        const c = wk(1024 / Math.max(...dm(item.size, item.land).slice(0, 2))),
          W = c.width,
          H = c.height,
          data = c.getContext("2d").getImageData(0, 0, W, H).data;
        const started = performance.now(),
          det = await detectFaceFeatures(
            c,
            W,
            H,
            data,
            "probe-" + item.id,
            true,
          ),
          elapsedMs = performance.now() - started;
        if (!det)
          throw Error(
            (mpFail || "Detector unavailable") + " " + JSON.stringify(mpInfo),
          );
        const t = performance.now(),
          cached = await detectFaceFeatures(
            c,
            W,
            H,
            data,
            "probe-" + item.id,
            true,
          ),
          cacheMs = performance.now() - t;
        const canvas = dbgRender(
          c,
          det,
          W,
          H,
          det.faces.map((f) => f.box),
          null,
          false,
          {
            fm: det.faceMask,
            fe: new Uint8Array(W * H),
            pri: new Uint8Array(W * H),
          },
        ).canvas;
        let eyebrows = 0,
          eyes = 0,
          iris = 0,
          pupils = 0;
        for (const v of det.parts) {
          if (v & 8192) eyebrows++;
          if (v & (PB.LE | PB.RE)) eyes++;
          if (v & (PB.LI | PB.RI)) iris++;
          if (v & (PB.LP | PB.RP)) pupils++;
        }
        return {
          faces: det.faces.length,
          elapsedMs,
          cacheMs,
          sameCached: cached === det,
          search: det.search,
          maskPixels: det.faceMask.reduce((s, v) => s + !!v, 0),
          eyes,
          iris,
          pupils,
          eyebrows,
          boxes: det.faces.map((f) => f.box),
          overlay: canvas.toDataURL("image/png"),
        };
      }, item);
      fs.writeFileSync(
        path.join(out, item.id + ".png"),
        Buffer.from(r.overlay.split(",")[1], "base64"),
      );
      delete r.overlay;
      fs.writeFileSync(
        path.join(out, item.id + "-private.json"),
        JSON.stringify(r),
      );
      delete r.boxes;
      r.id = item.id;
      r.inputHash = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.resolve(root, item.file)))
        .digest("hex");
      records.push(r);
      console.log(JSON.stringify(r));
    }
    const report = {
      scope:
        "Actual portable app with real MediaPipe and source-derived feature masks. Fixed 1024-long-side crops, private group references and public portrait/negative samples. Single stage times; no gallery regeneration and no claim for all images.",
      records,
      hashes: Object.fromEntries(
        [
          "src/detection/face-search.js",
          "src/detection/features.js",
          "src/engine/pipeline.js",
          "src/modules.json",
          "malowanie-po-numerach.html",
        ].map((f) => [
          f,
          crypto
            .createHash("sha256")
            .update(fs.readFileSync(path.join(root, f)))
            .digest("hex"),
        ]),
      ),
    };
    fs.writeFileSync(
      path.join(__dirname, "group-face-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    for (const [i, item] of cases.entries()) {
      const r = records[i];
      if (item.min)
        assert(r.faces >= item.min, item.id + ": missing foreground faces");
      if (item.max !== undefined)
        assert.equal(r.faces, item.max, item.id + ": false human detection");
      assert(r.sameCached);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
