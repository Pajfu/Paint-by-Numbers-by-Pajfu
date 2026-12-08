const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { createSyntheticImage } = require("./helpers/synthetic-image.cjs");

(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-dashboard",
  );
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    folderName = "dashboard-" + Date.now(),
    errors = [],
    html = fs.readFileSync("malowanie-po-numerach.html"),
    fixtureImages = new Map(),
    server = http.createServer((req, res) => {
      if (req.url === "/") {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(html);
      }
      const name = /^\/(cats-01|dogs-01|landscapes-01)\.jpg$/.exec(
        req.url,
      )?.[1];
      if (!name) return res.writeHead(404).end();
      res.setHeader("Content-Type", "image/jpeg");
      res.end(fixtureImages.get(name));
    });
  for (const name of ["cats-01", "dogs-01", "landscapes-01"]) {
    fixtureImages.set(
      name,
      fs.readFileSync(await createSyntheticImage(name + ".jpg")),
    );
  }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      headless: true,
      channel: process.env.PBN_BROWSER || "msedge",
      viewport: { width: 1500, height: 1000 },
    });
    // Only the OS picker is substituted; all reads/writes are real native OPFS.
    await context.addInitScript((folderName) => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(folderName);
    }, folderName);
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  }
  const idle = (p) => p.waitForFunction(() => !orderPreparation.busy);
  const choose = (p, order, file) =>
    p
      .getByRole("button", {
        name: `Wybierz zamówienie: ${order} / ${file}`,
        exact: true,
      })
      .click();
  const setting = (p, order, file, label) =>
    p.getByRole("combobox", {
      name: `${label}: ${order} / ${file}`,
      exact: true,
    });
  const shot = async (p, name) => {
    await p
      .locator(".order-thumbnail img")
      .evaluateAll((imgs) =>
        Promise.all(imgs.map((i) => i.decode().catch(() => {}))),
      );
    await p.screenshot({ path: path.join(out, name), fullPage: true });
  };
  try {
    let p = await open();
    await p.evaluate(async (folderName) => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(folderName, { create: true });
      async function write(dir, name, data) {
        const w = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable();
        await w.write(data);
        await w.close();
      }
      for (const [id, name] of [
        ["1048", "cats-01"],
        ["1049", "dogs-01"],
        ["1050", "landscapes-01"],
      ]) {
        const dir = await root.getDirectoryHandle(id, { create: true });
        await write(
          dir,
          name + ".jpg",
          await (await fetch("/" + name + ".jpg")).blob(),
        );
        if (id === "1048") await write(dir, "broken.jpg", "broken-image-bytes");
      }
      const folder = await OrderFolders.scan(root);
      for (const order of folder.orders) {
        for (const row of order.items) row.settings.size = "45x65";
        await OrderFolders.save(order);
      }
      window.savedBroken = structuredClone(
        folder.orders[0].document.items.find((r) => r.file === "broken.jpg"),
      );
      window.unchangedPainting = JSON.stringify({
        project: projectData(),
        hist,
        redoStack,
      });
      window.engineCalls = 0;
      const original = build;
      build = (...args) => {
        engineCalls++;
        return original(...args);
      };
    }, folderName);
    await p.locator("#start-advanced > summary").click();
    await p.locator("#start-orders").click();
    await p.locator("#orders-choose").click();
    await idle(p);
    await p.waitForFunction(
      () =>
        orderPreparation.folder.orders[0].items.find(
          (r) => r.name === "broken.jpg",
        ).error,
    );
    assert.equal(await p.locator(".order-item:visible").count(), 4);
    assert.match(
      await p.locator('[data-order-filter="review"]').innerText(),
      /1/,
    );
    await choose(p, "1048", "cats-01.jpg");
    await setting(p, "1048", "cats-01.jpg", "Płótno").selectOption("55x75");
    await setting(p, "1048", "cats-01.jpg", "Orientacja").selectOption(
      "landscape",
    );
    await setting(p, "1048", "cats-01.jpg", "Profil").focus();
    await setting(p, "1048", "cats-01.jpg", "Profil").selectOption("2000");
    assert.equal(
      await p.locator("#orders-inspector-content select").count(),
      8,
    );
    assert.equal(
      await p.locator("#orders-inspector-content select:visible").count(),
      6,
    );
    assert.equal(
      await p.evaluate(
        () =>
          document.activeElement ===
          document.querySelector(
            '#orders-inspector-content [data-setting="profile"]',
          ),
      ),
      true,
    );
    await shot(p, "dark.png");
    await p.locator("#orders-save").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisane zamówienia: 1/,
    );
    assert.match(await p.locator("#orders-message").innerText(), /broken.jpg/);
    assert.equal(
      await p.locator(".order-item.selected .order-filename").innerText(),
      "cats-01.jpg",
    );
    const disk = await p.evaluate(async () => {
      const order = orderPreparation.folder.orders[0],
        doc = JSON.parse(
          await (
            await (
              await order.handle.getFileHandle(OrderFolders.metadataName)
            ).getFile()
          ).text(),
        );
      return {
        healthy: doc.items.find((r) => r.file === "cats-01.jpg").settings,
        broken:
          JSON.stringify(doc.items.find((r) => r.file === "broken.jpg")) ===
          JSON.stringify(savedBroken),
        bytes: await (
          await (await order.handle.getFileHandle("broken.jpg")).getFile()
        ).text(),
        painting:
          JSON.stringify({ project: projectData(), hist, redoStack }) ===
          unchangedPainting,
        engineCalls,
      };
    });
    assert.deepEqual(disk.healthy, {
      size: "55x75",
      orientation: "landscape",
      profile: "2000",
      difficulty: 3,
    });
    assert(disk.broken && disk.painting);
    assert.equal(disk.engineCalls, 0);
    assert.equal(disk.bytes, "broken-image-bytes");
    assert(await p.locator("#orders-save").isDisabled());
    // Filtering must never leave the inspector editing another (hidden) photo.
    await p.locator('[data-order-filter="review"]').click();
    assert.equal(await p.locator(".order-item:visible").count(), 1);
    assert.match(
      await p.locator("#orders-inspector-title").innerText(),
      /broken.jpg/,
    );
    assert(await setting(p, "1048", "broken.jpg", "Płótno").isDisabled());
    await p.locator('[data-order-filter="ready"]').click();
    assert(await p.locator("#orders-filter-empty").isVisible());
    assert.equal(
      await p.locator("#orders-inspector-content select").count(),
      0,
    );
    await p.locator('[data-order-filter="all"]').click();
    await p
      .getByRole("button", {
        name: "Główne działanie: 1050 / landscapes-01.jpg",
        exact: true,
      })
      .click();
    await p.waitForFunction(() => !!orderCropSession?.image);
    assert.equal(
      await p.locator("#order-crop-title").innerText(),
      "Kadr: 1050 / landscapes-01.jpg",
    );
    await p.locator("#order-crop-cancel").click();
    await choose(p, "1049", "dogs-01.jpg");
    assert.equal(
      await setting(p, "1049", "dogs-01.jpg", "Płótno").inputValue(),
      "45x65",
    );
    await p.locator("#orders-theme").click();
    assert.equal(
      await p.locator("body").getAttribute("data-orders-theme"),
      "light",
    );
    await shot(p, "light.png");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await shot(p, "mobile.png");
    await context.close();
    p = await open();
    assert.equal(
      await p.locator("body").getAttribute("data-orders-theme"),
      "light",
    );
    await p.locator("#orders-choose").click();
    await idle(p);
    await p.waitForFunction(
      () =>
        orderPreparation.folder.orders[0].items.find(
          (r) => r.name === "broken.jpg",
        ).error,
    );
    await choose(p, "1048", "cats-01.jpg");
    assert.equal(
      await setting(p, "1048", "cats-01.jpg", "Płótno").inputValue(),
      "55x75",
    );
    assert.equal(
      await setting(p, "1048", "cats-01.jpg", "Profil").inputValue(),
      "2000",
    );
    assert(await p.locator("#orders-save").isDisabled());
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/order-dashboard-results.json",
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(html)
            .digest("hex"),
          browser: context.browser().version(),
          scope:
            "Native OPFS, OS picker substituted; actual browser restart. Public local corpus is used only for input thumbnails, not generation or photo-quality comparison.",
          checks: {
            partialSaveWithBrokenSibling: true,
            priorBrokenRecordPreserved: disk.broken,
            originalBrokenBytesPreserved: disk.bytes === "broken-image-bytes",
            operatorProjectUnchanged: disk.painting,
            engineCallsDuringPreparation: disk.engineCalls,
            filtersAndInspectorOwnership: true,
            primaryActionOpensCorrectCrop: true,
            singleLiveInspectorAndFocusPreserved: true,
            savedSettingsAndThemeSurviveRestart: true,
            mobileNoHorizontalOverflow: true,
          },
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS order dashboard: native partial save/restart with broken sibling, preserved prior record/source/operator state, no engine calls, filters/counts/selection, one live inspector, focus, dark/light persistence, mobile.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
