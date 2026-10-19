const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { pathToFileURL } = require("node:url"),
  { files } = require("../scripts/legal-bundle.cjs");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const notice = page.locator("#legal-information");
    assert.equal(await notice.evaluate((d) => d.open), false);
    await notice.locator("summary").click();
    assert.equal(await notice.locator("pre").count(), files.length);
    for (const [i, file] of files.entries())
      assert.equal(
        await notice.locator("pre").nth(i).textContent(),
        fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"),
      );
    assert.match(await notice.innerText(), /Mikołaj Pawełek/);
    assert.match(await notice.innerText(), /nie ograniczają praw przyznanych/);
    assert.equal(
      JSON.parse(fs.readFileSync("package.json", "utf8")).license,
      "SEE LICENSE IN LICENSE",
    );
    // The isolated automation document must carry the same terms and stay executable.
    const child = await page.evaluate(async () => {
      const runner = await createOrderRunner(() => {});
      try {
        const frame = document.querySelector("iframe");
        return frame.contentDocument.getElementById("legal-information")
          .textContent;
      } finally {
        runner.dispose();
      }
    });
    assert.match(child, /MALOWANIE PO NUMERACH — ZASADY/);
    assert.match(child, /Apache License/);
    assert.equal(await page.locator("iframe").count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await notice.scrollIntoViewIfNeeded();
    assert(
      await page.evaluate(() => {
        const footer = document.querySelector(".legal-footer"),
          box = footer.getBoundingClientRect();
        return (
          box.left >= 0 &&
          box.right <= innerWidth + 1 &&
          footer.scrollWidth <= footer.clientWidth + 1
        );
      }),
    );
    await notice.locator("summary").click();
    assert.equal(await notice.evaluate((d) => d.open), false);
    assert.deepEqual(errors, []);
    console.log(
      "PASS legal bundle: complete source license/notices in portable and isolated documents, preserved upstream texts, collapsed disclosure, narrow viewport and no runtime errors.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
