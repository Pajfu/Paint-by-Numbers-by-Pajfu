const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");

(async () => {
  const root = path.resolve(__dirname, ".."),
    out = path.join(root, "benchmark/outputs/start-category"),
    url = pathToFileURL(path.join(root, "malowanie-po-numerach.html")).href,
    errors = [];
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-"));
  let context;
  const open = async () => {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    });
    const page = context.pages()[0];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    return page;
  };
  const isAutomation = (page) =>
    page.locator("#start-advanced").evaluate((e) => e.open);
  try {
    let page = await open();
    assert.equal(await isAutomation(page), false);
    await page.locator("#start-advanced > summary").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(
      () => localStorage.getItem("pbn-start-category") === "automation",
    );
    await page.reload();
    assert.equal(await isAutomation(page), true);
    await context.close();
    page = await open();
    assert.equal(await isAutomation(page), true);
    assert.equal(
      await page.locator("body").getAttribute("data-stage"),
      "automation",
    );
    await page.locator("#orders-normal").click();
    await page.locator("#start-advanced > summary").click();
    // Canceling the image picker must keep the category. Choosing an actual
    // image enters normal generation and must survive another browser restart.
    const chooser = page.waitForEvent("filechooser");
    await page.locator("#upload-image").click();
    await (await chooser).setFiles([]);
    assert.equal(await isAutomation(page), true);
    await page.locator("#fi").setInputFiles({
      name: "fixture.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#456"/></svg>',
      ),
    });
    await page.waitForFunction(
      () => !!img && document.body.dataset.stage === "crop",
    );
    await context.close();
    page = await open();
    assert.equal(await isAutomation(page), false);
    await page.locator("#start-advanced > summary").click();
    await page.waitForFunction(
      () => localStorage.getItem("pbn-start-category") === "automation",
    );
    await page.locator("#start-advanced > summary").click();
    await page.waitForFunction(
      () => localStorage.getItem("pbn-start-category") === "single",
    );
    await page.reload();
    assert.equal(await isAutomation(page), false);
    await page.evaluate(() =>
      localStorage.setItem("pbn-start-category", "invalid"),
    );
    await page.reload();
    assert.equal(await isAutomation(page), false);
    await context.close();
    // A restricted profile must still open and allow choosing the section.
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    });
    await context.addInitScript(() => {
      Storage.prototype.getItem = Storage.prototype.setItem = () => {
        throw new Error("Storage denied");
      };
    });
    page = context.pages()[0];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    assert.equal(await isAutomation(page), false);
    await page.locator("#start-advanced > summary").click();
    assert.equal(await isAutomation(page), true);
    assert(await page.locator("#upload-image").isVisible());
    await page.locator("#start-advanced > summary").click();
    assert.equal(await isAutomation(page), false);
    assert.deepEqual(errors, []);
    console.log(
      "PASS start category: reload and real browser restart, explicit normal/automation choice, image selection/cancel, invalid/unavailable storage.",
    );
  } finally {
    await context?.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
