const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  sharp = require("sharp");
const root = path.join(__dirname, "..");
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
      .setInputFiles(path.join(root, "benchmark/images/cats-01.jpg"));
    await p.waitForFunction(() => !!img);
    await p.selectOption("#sc", "none");
    await p.selectOption("#production-profile", "physical");
    await p.check("#free");
    await p.selectOption("#px", "10");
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
    const manifest = JSON.parse(
      files.find((f) => f.name.endsWith("json")).data,
    );
    assert.equal(manifest.dpi, 300);
    assert.equal(manifest.width, 5315);
    assert.equal(manifest.height, 5315);
    assert.equal(manifest.tiles.length, 4);
    for (const f of files.filter((f) => f.name.endsWith("png"))) {
      const meta = await sharp(Buffer.from(f.data)).metadata();
      assert.equal(meta.density, 300);
      assert.ok(meta.width <= 4096 && meta.height <= 4096);
    }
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
      "PASS: PNG tiles and 300-DPI metadata, print PDF, compressed variants, delayed-detection cancellation.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
