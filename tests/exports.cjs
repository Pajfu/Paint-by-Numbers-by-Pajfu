const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  sharp = require("sharp");
const root = path.join(__dirname, "..");
const { createSyntheticImage } = require("./helpers/synthetic-image.cjs");
(async () => {
  const b = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const p = await b.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    await p
      .locator("#fi")
      .setInputFiles(await createSyntheticImage("cats-01.jpg"));
    await p.waitForFunction(() => !!img);
    await p.evaluate(() => {
      $("dt").value = "3";
      upd();
    });
    await p.evaluate(() => {
      $("sc").value = "none";
      $("production-profile").value = "physical";
      $("production-profile").dispatchEvent(new Event("change"));
      $("free").checked = true;
      $("px").value = 10;
      tabTo("settings");
    });
    await p.click("#go");
    await p.waitForFunction(
      () => !!R && !operationBusy,
      {},
      { timeout: 120000 },
    );
    await p.evaluate(() => {
      window.downloads = [];
      dl = (blob, name) => window.downloads.push({ blob, name });
    });
    await p.evaluate(() => exportPNG("tpl", "test"));
    const files = await p.evaluate(async () =>
      Promise.all(
        window.downloads.map(async (d) => ({
          name: d.name,
          type: d.blob.type,
          size: d.blob.size,
          data: d.name.endsWith("json")
            ? await d.blob.text()
            : Array.from(new Uint8Array(await d.blob.arrayBuffer())),
        })),
      ),
    );
    assert.equal(files.length, 1);
    assert.equal(files[0].name, "45x45-test.png");
    const meta = await sharp(Buffer.from(files[0].data)).metadata();
    assert.equal(meta.density, 300);
    assert.equal(meta.width, 5315);
    assert.equal(meta.height, 5315);
    // Full 45x65 cm export in every image mode, including the former tile seams.
    for (const mode of ["done", "pnt", "tpl"]) {
      const data = await p.evaluate(async (mode) => {
        const saved = R;
        try {
          R = {
            W: 900,
            H: 1300,
            px: 20,
            size: "45x65",
            brushMm: 1,
            minFontPt: 4.5,
            cm: new Uint8Array(900 * 1300),
            pal: [{ id: "test-paint", c: [130, 70, 40] }],
          };
          rf(R);
          window.downloads = [];
          await exportPNG(mode, "full");
          if (window.downloads.length !== 1) throw Error("Expected one PNG");
          return Array.from(
            new Uint8Array(await window.downloads[0].blob.arrayBuffer()),
          );
        } finally {
          R = saved;
        }
      }, mode);
      const image = sharp(Buffer.from(data)),
        metadata = await image.metadata();
      assert.equal(metadata.width, 5315);
      assert.equal(metadata.height, 7677);
      assert.equal(metadata.density, 300);
      const pixel = await image
        .extract({ left: 4096, top: 4096, width: 1, height: 1 })
        .ensureAlpha()
        .raw()
        .toBuffer();
      assert.equal(pixel[3], 255, "No transparent tile seam");
    }
    const oversize = await p.evaluate(async () => {
      const saved = R.px;
      window.downloads = [];
      try {
        R.px = 0.01;
        await exportPNG("tpl", "oversize");
        return false;
      } catch (e) {
        return /100 mln/.test(e.message) && window.downloads.length === 0;
      } finally {
        R.px = saved;
      }
    });
    assert.equal(oversize, true);
    await p.evaluate(() => {
      window.downloads = [];
      printTiles("A4");
    });
    const printable = await p.evaluate(() => window.downloads[0].blob.text());
    assert.ok(printable.includes("size:A4"));
    assert.ok(!printable.includes("Atlas detali"));
    assert.ok(!printable.includes("data-unresolved-field"));
    assert.ok(!printable.includes("NaN"));
    fs.mkdirSync(path.join(root, "benchmark/outputs"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "benchmark/outputs/print-test.html"),
      printable,
    );
    const printPage = await b.newPage();
    await printPage.goto(
      "file:///" +
        path
          .join(root, "benchmark/outputs/print-test.html")
          .replace(/\\/g, "/"),
    );
    await printPage.pdf({
      path: path.join(root, "benchmark/outputs/print-test.pdf"),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await printPage.close();
    await p.evaluate(() => tabTo("tpl"));
    await p.click("#tb button:last-child");
    await p.locator("#vn").fill("2");
    await p.click("#vb");
    await p.waitForFunction(() => !operationBusy, {}, { timeout: 120000 });
    assert.equal(await p.locator("#th > div").count(), 2);
    await p.locator("#th > div").nth(1).click();
    assert.ok(
      await p.evaluate(
        () => R.cm instanceof Uint8Array && R.pri instanceof Uint8Array,
      ),
    );
    // Delayed detector cancellation must not wait for its network timeout or replace a result.
    const cancellation = await p.evaluate(async () => {
      const original = detectFaceFeatures;
      detectFaceFeatures = () =>
        new Promise((resolve) => setTimeout(() => resolve(null), 500));
      $("sc").value = "people";
      const before = R;
      const job = exclusive(gen);
      setTimeout(cancelOperation, 20);
      await job;
      const unchanged = R === before;
      detectFaceFeatures = original;
      return { unchanged, busy: operationBusy };
    });
    assert.equal(cancellation.unchanged, true);
    assert.equal(cancellation.busy, false);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: single full PNG and 300-DPI metadata, print PDF, compressed variants, delayed-detection cancellation.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
