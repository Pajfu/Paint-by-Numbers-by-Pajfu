const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  { pathToFileURL } = require("node:url");
(async () => {
  const out = path.resolve("benchmark/outputs/palette-export-review");
  fs.mkdirSync(out, { recursive: true });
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
    // Build a real result without detectors or paid services; keep this test self contained.
    const data = await page.evaluate(async () => {
      const W = 900,
        H = 1300,
        cm = Uint8Array.from(
          { length: W * H },
          (_, i) =>
            Math.min(5, Math.floor(Math.floor(i / W) / (H / 6))) * 4 +
            Math.floor((i % W) / 225),
        );
      const palette = Array.from({ length: 24 }, (_, i) => ({
        id: "legend-" + i,
        c:
          i === 0
            ? [0, 0, 0]
            : i === 1
              ? [255, 255, 255]
              : [
                  60 + ((i * 43) % 180),
                  50 + ((i * 61) % 190),
                  40 + ((i * 89) % 200),
                ],
        on: true,
      }));
      R = {
        W,
        H,
        cm,
        px: 20,
        size: "45x65",
        land: false,
        seed: 42,
        minFontPt: 4.5,
        brushMm: 1,
        smoothing: "strong",
        toleranceMm: 0.4,
        pri: new Uint8Array(cm.length),
        protect: new Uint8Array(cm.length),
        pal: palette,
        numberById: Object.fromEntries(
          palette.map((p, i) => [p.id, 2 + i * 2]),
        ),
      };
      rf(R);
      ExportProvenance.ensure(R);
      if (!productionReady(R, true))
        throw Error("Synthetic result must pass full production QA");
      const map = R.cm.slice(),
        geometry = JSON.stringify(R.geometry),
        labels = JSON.stringify(R.labels),
        numbers = JSON.stringify(R.num);
      const text = [],
        ctx = {
          save() {},
          restore() {},
          fillRect() {},
          strokeRect() {},
          strokeText() {},
          fillText(...args) {
            text.push(args[0]);
          },
        };
      drawColorSheet(ctx, R);
      const layout = colorSheetLayout(R),
        sheetCanvas = sheet(R),
        sheetData = sheetCanvas.toDataURL();
      const session = createExportSession(R),
        attribution = exportAttribution(R);
      const bytes = async (blob) =>
        Array.from(new Uint8Array(await blob.arrayBuffer()));
      const plain = await renderPNGBlob(R, "pnt", 50.8, attribution),
        combined = await renderPNGBlob(R, "pntpal", 50.8, attribution),
        snapshot = await session.png("pntpal", 50.8);
      const combinedBytes = await bytes(combined),
        snapshotBytes = await bytes(snapshot);
      if (String(combinedBytes) !== String(snapshotBytes))
        throw Error("Session and direct composite differ");
      if (
        !map.every((v, i) => R.cm[i] === v) ||
        geometry !== JSON.stringify(R.geometry) ||
        labels !== JSON.stringify(R.labels) ||
        numbers !== JSON.stringify(R.num)
      )
        throw Error("Export mutated accepted result");
      R.pal[0].c = [20, 20, 20];
      R.used.reverse();
      R.num[0] = 99;
      if (
        String(await bytes(await session.png("pntpal", 50.8))) !==
        String(snapshotBytes)
      )
        throw Error("Live palette/number edit changed immutable export");
      const maxSizes = Object.entries(SZ).flatMap(([size, [w, h]]) =>
        [false, true].map((land) => {
          const r = {
            ...R,
            W: (land ? h : w) * 20,
            H: (land ? w : h) * 20,
            used: Array.from({ length: 38 }, (_, i) => i),
            num: Array.from({ length: 38 }, (_, i) => i + 1),
          };
          const l = pngDrawingLayout(r, "pntpal"),
            dpi = pngExportDpi("pntpal", 300),
            s = dpi / 2.54 / r.px;
          return {
            size,
            land,
            dpi,
            pixels: Math.round(l.width * s) * Math.round(l.height * s),
          };
        }),
      );
      return {
        plain: await bytes(plain),
        combined: combinedBytes,
        capped: await bytes(await session.png("pntpal", 300)),
        sheet: sheetData.split(",")[1],
        layout,
        text,
        attribution,
        maxSizes,
        unchanged: true,
        exactSession: true,
      };
    });
    assert.equal(data.layout.cols, 10);
    assert.equal(data.text.length, 48);
    for (let i = 0; i < 24; i++) {
      assert.equal(data.text[i * 2], String(2 + i * 2));
      assert.match(data.text[i * 2 + 1], /^RGB: \d+,\d+,\d+$/);
    }
    assert(data.maxSizes.every((s) => s.dpi === 150 && s.pixels < 100000000));
    const plain = Buffer.from(data.plain),
      combined = Buffer.from(data.combined),
      legend = Buffer.from(data.sheet, "base64");
    const metadata = await sharp(combined).metadata();
    assert.equal(metadata.width, 936);
    assert.equal(metadata.height, 1597);
    assert.equal(metadata.density, 51);
    assert.equal(
      (await sharp(Buffer.from(data.capped)).metadata()).density,
      150,
    );
    const image = await sharp(combined)
      .extract({ left: 18, top: 18, width: 900, height: 1300 })
      .ensureAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual(
      image,
      await sharp(plain).ensureAlpha().raw().toBuffer(),
      "Accepted image pixels must stay exact inside composite",
    );
    // Swatches use the exact final RGB and stay opaque on a white sheet.
    const legendPixels = await sharp(legend)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const sample = (x, y) =>
      Array.from(
        legendPixels.data.subarray(
          (y * legendPixels.info.width + x) * 4,
          (y * legendPixels.info.width + x) * 4 + 4,
        ),
      );
    assert.deepEqual(sample(15, 15), [0, 0, 0, 255]);
    assert.deepEqual(sample(114, 15), [255, 255, 255, 255]);
    assert(combined.includes(Buffer.from("PBN-Origin")));
    fs.writeFileSync(path.join(out, "numbered-with-palette.png"), combined);
    fs.writeFileSync(path.join(out, "color-sheet.png"), legend);
    // Keep the preview human-readable without adding a comparison gallery.
    fs.writeFileSync(
      path.join(out, "index.html"),
      '<!doctype html><meta charset="utf-8"><title>Wzornik i obraz z paletą</title><style>body{margin:30px;background:#eee;font:18px sans-serif}img{display:block;background:white;max-width:100%;margin:20px 0}</style><h1>Wzornik kolorów</h1><img src="color-sheet.png"><h1>Obraz z numerami i paletą</h1><img src="numbered-with-palette.png">',
    );
    fs.writeFileSync(
      path.join(out, "results.json"),
      JSON.stringify(
        {
          layout: data.layout,
          numberAndRgbOrder: true,
          exactImagePixels: true,
          exactSession: true,
          unchangedMapGeometryLabels: true,
          density: metadata.density,
          maxSizes: data.maxSizes,
          paidCalls: 0,
        },
        null,
        2,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS palette exports: sparse paint numbers/RGB, exact image pixels, immutable session, metadata/DPI, all canvases within memory bound.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
