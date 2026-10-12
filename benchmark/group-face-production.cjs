const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs/group-face-stage");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const records = [];
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const item of [
      { id: "45x65", ext: ".png", faces: 7 },
      { id: "55x75", ext: ".jpg", faces: 8 },
    ]) {
      const n = await p.evaluate(() => imgSeq);
      await p
        .locator("#fi")
        .setInputFiles(
          path.resolve(
            root,
            "../DodatkoweReferencje/ReferencjePicarta/" + item.id + item.ext,
          ),
        );
      await p.waitForFunction((n) => !!img && imgSeq > n, n);
      const data = await p.evaluate(async (item) => {
        $("size").value = item.id;
        $("land").checked = true;
        $("production-profile").value = "1024";
        $("production-profile").onchange();
        $("nc").value = 30;
        $("dt").value = 3;
        $("smoothing").value = "strong";
        $("tolerance-mm").value = 0.4;
        $("repeat-lobe-numbers").checked = true;
        $("sc").value = "auto";
        $("detdbg").checked = true;
        crop = { x: 0.5, y: 0.5, z: 1 };
        dc();
        const t = performance.now(),
          r = await build(42, outputPx()),
          buildMs = performance.now() - t,
          s = performance.now();
        await prepareProduction(r);
        rf(r);
        const preparationMs = performance.now() - s;
        R = r;
        const detector = structuredClone(mpInfo.search),
          svg = svgDocument(r, false),
          result = {
            faces: r.nf,
            fields: r.a.n,
            unresolved: r.labels.filter((l) => l.unresolved).length,
            extra: r.extraLabels.length,
            exportReady: productionReady(r, true),
            W: r.W,
            H: r.H,
            colors: r.used.length,
            buildMs,
            preparationMs,
            totalMs: performance.now() - t,
            core: r.stats,
            detector,
            eyebrowPixels: r.pri.reduce((s, v) => s + (v === 8), 0),
          };
        const c = wk(2000 / Math.max(...dm(r.size, r.land).slice(0, 2))),
          W = c.width,
          H = c.height,
          dat = c.getContext("2d").getImageData(0, 0, W, H).data,
          at = performance.now(),
          det = await detectFaceFeatures(
            c,
            W,
            H,
            dat,
            "detail-" + item.id,
            true,
          );
        result.detail = {
          W,
          H,
          faces: det?.faces.length,
          ms: performance.now() - at,
          eyePixels: det?.parts.reduce(
            (s, v) => s + !!(v & (PB.LE | PB.RE)),
            0,
          ),
          pupilPixels: det?.parts.reduce(
            (s, v) => s + !!(v & (PB.LP | PB.RP)),
            0,
          ),
          search: det?.search,
        };
        return {
          result,
          svg,
          preview: paint(r, 1.25, "done", false).toDataURL("image/png"),
        };
      }, item);
      fs.writeFileSync(path.join(out, item.id + "-template.svg"), data.svg);
      fs.writeFileSync(
        path.join(out, item.id + "-finished.png"),
        Buffer.from(data.preview.split(",")[1], "base64"),
      );
      records.push({ id: item.id, ...data.result });
      console.log(
        JSON.stringify({
          id: item.id,
          faces: data.result.faces,
          fields: data.result.fields,
          unresolved: data.result.unresolved,
          totalMs: data.result.totalMs,
          detail: data.result.detail,
        }),
      );
      assert.equal(data.result.faces, item.faces);
      assert.equal(data.result.detail.faces, item.faces);
      assert.equal(data.result.unresolved, 0);
      assert.equal(data.result.exportReady, true);
      assert(data.result.eyebrowPixels > 0);
    }
    const files = [
      "src/detection/face-search.js",
      "src/detection/features.js",
      "src/engine/pipeline.js",
      "src/modules.json",
      "malowanie-po-numerach.html",
    ];
    fs.writeFileSync(
      path.join(__dirname, "group-face-production-results.json"),
      JSON.stringify(
        {
          scope:
            "Full current Picarta standard UI pipeline (30 colors, 16px, auto budget, 4.5pt, brush1, strong/.4, repeated lobe labels), physical 65x45 and 75x55 cm. Complete labels/export QA; separate detailed 2000-long-side detector/masks check, not full 2000 generation. Stage times are single observations; private previews and SVGs ignored.",
          records,
          hashes: Object.fromEntries(
            files.map((f) => [
              f,
              crypto
                .createHash("sha256")
                .update(fs.readFileSync(path.join(root, f)))
                .digest("hex"),
            ]),
          ),
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
