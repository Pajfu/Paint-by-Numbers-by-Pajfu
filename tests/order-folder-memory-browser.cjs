const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-folder-memory",
  );
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    errors = [],
    html = fs.readFileSync("malowanie-po-numerach.html"),
    server = http.createServer((req, res) => {
      if (req.url !== "/") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(html);
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let context, p;
  async function open(permission = null, noDatabase = false) {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(
      ({ permission, noDatabase }) => {
        window.queryCalls =
          window.permissionRequests =
          window.pickerCalls =
          window.engineCalls =
            0;
        window.testPermission = permission;
        window.testRequest = "granted";
        window.pickerFolder = "restore-A";
        const query = FileSystemDirectoryHandle.prototype.queryPermission;
        FileSystemDirectoryHandle.prototype.queryPermission = function (
          options,
        ) {
          queryCalls++;
          return testPermission === null
            ? query.call(this, options)
            : Promise.resolve(testPermission);
        };
        FileSystemDirectoryHandle.prototype.requestPermission = function () {
          permissionRequests++;
          return Promise.resolve(testRequest);
        };
        window.showDirectoryPicker = async () => {
          pickerCalls++;
          if (window.cancelPicker)
            throw new DOMException("Canceled", "AbortError");
          return (await navigator.storage.getDirectory()).getDirectoryHandle(
            pickerFolder,
          );
        };
        if (noDatabase)
          Object.defineProperty(window, "indexedDB", {
            configurable: true,
            get() {
              throw Error("Database denied");
            },
          });
      },
      { permission, noDatabase },
    );
    p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.evaluate(() => {
      build = async () => {
        engineCalls++;
        throw Error("Unexpected generation");
      };
    });
  }
  const idle = () =>
      p.waitForFunction(
        () => !orderPreparation.busy && !rememberedOrderFolder.checking,
      ),
    restored = (name) =>
      p.waitForFunction(
        (name) =>
          orderPreparation.folder?.root.name === name && !orderPreparation.busy,
        name,
      ),
    enter = () => p.evaluate(() => openOrderPreparation());
  try {
    await open();
    await p.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      for (const name of ["restore-A", "restore-B"]) {
        const parent = await root.getDirectoryHandle(name, { create: true }),
          dir = await parent.getDirectoryHandle("TEST-01", { create: true }),
          w = await (
            await dir.getFileHandle("photo.svg", { create: true })
          ).createWritable();
        await w.write(
          '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#668866"/></svg>',
        );
        await w.close();
      }
    });
    await enter();
    await idle();
    await p.locator("#orders-choose").click();
    await restored("restore-A");
    await p.waitForFunction(
      () => rememberedOrderFolder.handle?.name === "restore-A",
    );
    const initial = await p.evaluate(async () => {
      await orderFolderStorage.load(); // Wait for the queued preference commit.
      const order = orderPreparation.folder.orders[0],
        row = order.items[0];
      row.settings = {
        size: "45x55",
        orientation: "auto",
        profile: "1024",
        difficulty: 4,
      };
      await OrderFolders.save(order);
      const h = await order.handle.getFileHandle("keep.txt", { create: true }),
        w = await h.createWritable();
      await w.write("Previous files must survive automatic restore");
      await w.close();
      return { source: row.source.sha256, metadata: order.text };
    });
    await context.close();
    await open();
    await restored("restore-A");
    assert.equal(await p.evaluate(() => permissionRequests), 0);
    assert.equal(await p.evaluate(() => pickerCalls), 0);
    assert.equal(
      await p.evaluate(
        () => orderPreparation.folder.orders[0].items[0].settings.difficulty,
      ),
      4,
    );
    const unchanged = await p.evaluate(async () => {
      const order = orderPreparation.folder.orders[0];
      return {
        source: order.items[0].source.sha256,
        metadata: order.text,
        kept: await (
          await (await order.handle.getFileHandle("keep.txt")).getFile()
        ).text(),
        engine: engineCalls,
      };
    });
    assert.equal(unchanged.source, initial.source);
    assert.equal(unchanged.metadata, initial.metadata);
    assert.match(unchanged.kept, /Previous files/);
    assert.equal(unchanged.engine, 0);
    // Leaving/re-entering preserves unsaved in-memory changes, without rescanning.
    await p.evaluate(() => {
      orderPreparation.folder.orders[0].items[0].settings.difficulty = 5;
    });
    await p.locator("#orders-normal").click();
    await enter();
    await idle();
    assert.equal(
      await p.evaluate(
        () => orderPreparation.folder.orders[0].items[0].settings.difficulty,
      ),
      5,
    );
    assert.equal(await p.evaluate(() => pickerCalls), 0);
    await p.screenshot({ path: path.join(out, "restored.png") });
    await context.close();
    await open("prompt");
    await idle();
    assert.equal(await p.evaluate(() => orderPreparation.folder), null);
    assert.equal(await p.evaluate(() => permissionRequests), 0);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Otwórz ostatni folder/,
    );
    await p.evaluate(() => (window.testRequest = "denied"));
    await p.locator("#orders-reopen").click();
    await idle();
    assert.equal(await p.evaluate(() => orderPreparation.folder), null);
    await p.evaluate(() => (window.testRequest = "granted"));
    await p.locator("#orders-reopen").click();
    await restored("restore-A");
    assert.equal(await p.evaluate(() => permissionRequests), 2);
    assert.equal(await p.evaluate(() => pickerCalls), 0);
    // A canceled picker/read must keep the previous remembered selection.
    await p.evaluate(() => (window.cancelPicker = true));
    await p.locator("#orders-choose").click();
    await idle();
    assert.equal(
      await p.evaluate(async () => (await orderFolderStorage.load()).name),
      "restore-A",
    );
    await p.evaluate(() => {
      window.cancelPicker = false;
      window.pickerFolder = "restore-B";
    });
    await p.locator("#orders-choose").click();
    await restored("restore-B");
    await p.waitForFunction(
      () => rememberedOrderFolder.handle?.name === "restore-B",
    );
    assert.equal(
      await p.evaluate(async () => (await orderFolderStorage.load()).name),
      "restore-B",
    );
    // A late startup load cannot replace a newer manual choice.
    await p.evaluate(() => {
      window.realLoad = orderFolderStorage.load;
      orderFolderStorage.load = () =>
        new Promise((r) => (window.releaseLateRestore = r));
      orderPreparation.folder = null;
      rememberedOrderFolder.loaded = false;
      rememberedOrderFolder.handle = null;
      void restoreLastOrderFolder();
    });
    await p.evaluate(() => (window.pickerFolder = "restore-A"));
    await p.locator("#orders-choose").click();
    await restored("restore-A");
    await p.evaluate(async () => {
      const old = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle("restore-B");
      releaseLateRestore(old);
      orderFolderStorage.load = realLoad;
    });
    await idle();
    assert.equal(
      await p.evaluate(() => orderPreparation.folder.root.name),
      "restore-A",
    );
    // Canceling restoration invalidates its pending completion too.
    await p.evaluate(() => {
      window.realLoad = orderFolderStorage.load;
      orderFolderStorage.load = () =>
        new Promise((r) => (window.releaseCanceledRestore = r));
      orderPreparation.folder = null;
      rememberedOrderFolder.loaded = false;
      void restoreLastOrderFolder();
    });
    await p.locator("#orders-cancel").click();
    await p.evaluate(async () => {
      releaseCanceledRestore(await realLoad());
      orderFolderStorage.load = realLoad;
    });
    await idle();
    assert.equal(await p.evaluate(() => orderPreparation.folder), null);
    // A deleted directory fails without clearing the saved handle or overwriting files.
    await p.evaluate(async () => {
      await (
        await navigator.storage.getDirectory()
      ).removeEntry("restore-A", { recursive: true });
    });
    await context.close();
    await open("granted");
    await idle();
    assert.equal(await p.evaluate(() => orderPreparation.folder), null);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Nie udało się odczytać folderu/,
    );
    await p.evaluate(() => (window.pickerFolder = "restore-B"));
    await p.locator("#orders-choose").click();
    await restored("restore-B");
    await p.waitForFunction(
      () => rememberedOrderFolder.handle?.name === "restore-B",
    );
    await p.locator("#orders-forget").click();
    await p.waitForFunction(() => !rememberedOrderFolder.handle);
    assert.equal(
      await p.evaluate(async () => await orderFolderStorage.load()),
      undefined,
    );
    assert.equal(
      await p.evaluate(() => orderPreparation.folder.root.name),
      "restore-B",
    );
    await context.close();
    await open();
    await idle();
    assert.equal(await p.evaluate(() => orderPreparation.folder), null);
    assert.equal(await p.evaluate(() => pickerCalls), 0);
    const localFile = await context.newPage();
    localFile.on("pageerror", (e) => errors.push(e.message));
    await localFile.goto(
      require("node:url").pathToFileURL(
        path.resolve("malowanie-po-numerach.html"),
      ).href,
    );
    assert(
      await localFile.evaluate(async () => {
        await orderFolderStorage.save("file-origin-storage-probe");
        const stored = await orderFolderStorage.load();
        await orderFolderStorage.clear();
        return (
          stored === "file-origin-storage-probe" &&
          (await orderFolderStorage.load()) === undefined
        );
      }),
    );
    await localFile.close();
    await context.close();
    await open(null, true);
    await idle();
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Nie udało się otworzyć ostatniego folderu/,
    );
    await p.evaluate(() => (window.pickerFolder = "restore-B"));
    await p.locator("#orders-choose").click();
    await restored("restore-B");
    await p.waitForFunction(() =>
      document
        .getElementById("orders-message")
        .textContent.includes("nie udało się go zapamiętać"),
    );
    assert.equal(await p.evaluate(() => engineCalls), 0);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/order-folder-memory-results.json",
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(html)
            .digest("hex"),
          scope:
            "Native IndexedDB and OPFS handles across browser restart. OS picker substituted; prompt/denied request responses injected. Not proof of persistent external-folder permission in the operator browser.",
          checks: {
            restartAutoRead: true,
            noAutomaticPermissionRequestOrGeneration: true,
            sourceMetadataAndDraftPreserved: true,
            explicitPermissionResume: true,
            deniedAndCanceledAccess: true,
            manualChoiceWinsLateRestore: true,
            cancelInvalidatesRestore: true,
            deletedDirectoryFallback: true,
            forgetLeavesOpenFolderAndFiles: true,
            unavailableIndexedDBDoesNotBlockManualFolder: true,
            fileOriginIndexedDBReadWrite: true,
          },
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS remembered folder: native IDB/OPFS and browser restart, granted auto-read, explicit prompt/denied, no generation, retained files/drafts, cancel/late-restore race, missing folder, forget and unavailable storage fallback.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
