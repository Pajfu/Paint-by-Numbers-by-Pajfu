const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");

(async () => {
  const root = path.resolve(__dirname, ".."),
    out = path.join(
      root,
      "benchmark/outputs/optimization-review/order-preparation",
    );
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    folderName = "orders-" + Date.now(),
    errors = [];
  const html = fs.readFileSync(path.join(root, "malowanie-po-numerach.html"));
  const server = http.createServer((req, res) => {
    if (req.url !== "/") {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  const open = async () => {
    context = await chromium.launchPersistentContext(profile, {
      headless: true,
      channel: process.env.PBN_BROWSER || "msedge",
      viewport: { width: 1500, height: 1000 },
    });
    // OS folder selection needs a person. Return a real native OPFS handle to
    // exercise actual directory traversal and transactional writable streams.
    await context.addInitScript((folderName) => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(folderName);
    }, folderName);
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  };
  const idle = (p) => p.waitForFunction(() => !orderPreparation.busy);
  const setting = (p, order, image, label) => {
    const target = async () => {
      await p
        .getByRole("button", {
          name: `Wybierz zamówienie: ${order} / ${image}`,
          exact: true,
        })
        .click();
      return p.getByRole("combobox", {
        name: `${label}: ${order} / ${image}`,
        exact: true,
      });
    };
    return {
      selectOption: async (value) => (await target()).selectOption(value),
      inputValue: async () => (await target()).inputValue(),
      isDisabled: async () => (await target()).isDisabled(),
    };
  };
  try {
    let p = await open();
    await p.evaluate(async (folderName) => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(folderName, { create: true });
      const write = async (dir, name, text) => {
        const s = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable();
        await s.write(text);
        await s.close();
      };
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="160"><rect width="220" height="160" fill="#d6bd83"/><circle cx="110" cy="80" r="48" fill="#486653"/></svg>';
      for (const [order, names] of [
        ["1001", ["portret.svg", "drugie.svg"]],
        ["1002", ["pies.svg"]],
        ["1003", ["foto.svg"]],
      ]) {
        const dir = await root.getDirectoryHandle(order, { create: true });
        for (const name of names) await write(dir, name, svg);
      }
      await write(root, "loose.png", "ignored-root-image");
      const broken = await root.getDirectoryHandle("1003");
      await write(broken, ".pbn-zamowienie.json", "{invalid");
      window.ordersOriginalControls = JSON.stringify(captureInput().controls);
      window.ordersBuildCalls = 0;
      const original = build;
      build = (...args) => {
        ordersBuildCalls++;
        return original(...args);
      };
    }, folderName);
    await p.locator("#start-advanced > summary").click();
    await p.locator("#start-orders").click();
    assert.equal(
      await p.locator("body").getAttribute("data-stage"),
      "automation",
    );
    await p.locator("#orders-choose").click();
    await idle(p);
    assert.equal(await p.locator(".order-card").count(), 3);
    assert.equal(await p.locator(".order-item").count(), 4);
    assert.match(
      await p.locator("#orders-list").innerText(),
      /Zdjęcia pominięte w folderze nadrzędnym: 1/,
    );
    assert(await setting(p, "1003", "foto.svg", "Płótno").isDisabled());
    await setting(p, "1001", "portret.svg", "Płótno").selectOption("55x75");
    await setting(p, "1001", "portret.svg", "Orientacja").selectOption(
      "landscape",
    );
    await setting(p, "1001", "portret.svg", "Profil").selectOption("2000");
    await setting(p, "1001", "portret.svg", "Trudność").selectOption("5");
    await setting(p, "1001", "drugie.svg", "Płótno").selectOption("45x45");
    await setting(p, "1002", "pies.svg", "Płótno").selectOption("45x65");
    await p.locator("#orders-save").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisane zamówienia: 2/,
    );
    assert(
      await p.evaluate(
        () =>
          ordersBuildCalls === 0 &&
          JSON.stringify(captureInput().controls) === ordersOriginalControls,
      ),
    );
    // Confirm the actual files, not a JS cache or localStorage substitute.
    const saved = await p.evaluate(async (folderName) => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle(folderName),
        order = await root.getDirectoryHandle("1001");
      return {
        metadata: JSON.parse(
          await (
            await (await order.getFileHandle(".pbn-zamowienie.json")).getFile()
          ).text(),
        ),
        broken: await (
          await (
            await (
              await root.getDirectoryHandle("1003")
            ).getFileHandle(".pbn-zamowienie.json")
          ).getFile()
        ).text(),
        original: await (
          await (await order.getFileHandle("portret.svg")).getFile()
        ).text(),
      };
    }, folderName);
    assert.equal(
      saved.metadata.items[0].settings.size === "55x75" ||
        saved.metadata.items[1].settings.size === "55x75",
      true,
    );
    assert.equal(saved.broken, "{invalid");
    assert.match(saved.original, /<svg/);
    await context.close();
    p = await open();
    assert.equal(
      await p.locator("body").getAttribute("data-stage"),
      "automation",
    );
    await p.locator("#orders-choose").click();
    await idle(p);
    assert.equal(
      await setting(p, "1001", "portret.svg", "Płótno").inputValue(),
      "55x75",
    );
    assert.equal(
      await setting(p, "1001", "portret.svg", "Orientacja").inputValue(),
      "landscape",
    );
    assert.equal(
      await setting(p, "1001", "portret.svg", "Profil").inputValue(),
      "2000",
    );
    assert.equal(
      await setting(p, "1001", "portret.svg", "Trudność").inputValue(),
      "5",
    );
    assert.equal(
      await setting(p, "1002", "pies.svg", "Płótno").inputValue(),
      "45x65",
    );
    assert(await p.locator("#orders-save").isDisabled());
    // Recorded-completion fixtures verify indicators, never production readiness.
    await p.evaluate(async (folderName) => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle(folderName);
      for (const id of ["1001", "1002"]) {
        const dir = await root.getDirectoryHandle(id),
          fh = await dir.getFileHandle(".pbn-zamowienie.json"),
          d = JSON.parse(await (await fh.getFile()).text()),
          results = await dir.getDirectoryHandle("wyniki", { create: true }),
          out = await (
            await results.getFileHandle("projekt.pbn", { create: true })
          ).createWritable();
        await out.write("recorded-completion-fixture");
        await out.close();
        const item = d.items[0];
        item.result = {
          sourceSha256: item.source.sha256,
          settingsKey: OrderFolders.settingsKey(item.settings),
          generatedAt: new Date().toISOString(),
          approvedAt: id === "1001" ? new Date().toISOString() : null,
          files: ["wyniki/projekt.pbn"],
        };
        const stream = await fh.createWritable();
        await stream.write(JSON.stringify(d));
        await stream.close();
      }
    }, folderName);
    await p.locator("#orders-refresh").click();
    await idle(p);
    assert.equal(await p.locator(".order-status.approved").count(), 1);
    assert.equal(await p.locator(".order-status.generated").count(), 1);
    await setting(p, "1001", "drugie.svg", "Trudność").selectOption("4");
    assert.equal(await p.locator(".order-status.stale").count(), 1);
    await setting(p, "1001", "drugie.svg", "Trudność").selectOption("3");
    // The fixture's first sorted image in 1001 is drugie.svg (difficulty 3).
    assert.equal(await p.locator(".order-status.approved").count(), 1);
    assert(await p.locator("#orders-save").isDisabled());
    await p.screenshot({ path: path.join(out, "desktop.png"), fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.screenshot({ path: path.join(out, "mobile.png"), fullPage: true });
    await p.setViewportSize({ width: 1500, height: 1000 });
    await p.evaluate(() => {
      window.originalOrderScan = OrderFolders.scan;
      OrderFolders.scan = async (...args) => {
        await new Promise((r) => setTimeout(r, 250));
        return originalOrderScan(...args);
      };
    });
    await p.locator("#orders-refresh").click();
    await p.locator("#orders-cancel").click();
    await idle(p);
    assert.match(await p.locator("#orders-message").innerText(), /anulowany/);
    assert.equal(await p.locator(".order-card").count(), 3);
    await p.evaluate(() => {
      OrderFolders.scan = originalOrderScan;
    });
    // A save error must leave the previous native file intact and be retryable.
    await setting(p, "1002", "pies.svg", "Trudność").selectOption("4");
    await p.evaluate(() => {
      window.nativeWritable = FileSystemFileHandle.prototype.createWritable;
      FileSystemFileHandle.prototype.createWritable = async () => {
        throw new DOMException("Denied", "NotAllowedError");
      };
    });
    await p.locator("#orders-save").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Nie zapisano: 1002/,
    );
    await p.evaluate(() => {
      FileSystemFileHandle.prototype.createWritable = nativeWritable;
    });
    await p.locator("#orders-save").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisane zamówienia: 1/,
    );
    // Readable names replace UUIDs, so path reservation must be exclusive even
    // when another tab tries to use the same order and second on the clock.
    const reservation = await p.evaluate(async () => {
      const order = orderPreparation.folder.orders.find(
          (o) => o.name === "1002",
        ),
        before = order.text,
        now = new Date(2026, 9, 17, 14, 35, 20),
        first = await reserveOrderOutputVersion(
          order,
          { name: "photo.jpg" },
          () => {},
          now,
        ),
        results = await order.handle.getDirectoryHandle("wyniki"),
        file = await first.dir.getFileHandle("keep.txt", { create: true }),
        writer = await file.createWritable();
      await writer.write("previous-result");
      await writer.close();
      window.nameReservationLock = await (
        await results.getFileHandle(".pbn-version-lock")
      ).createWritable({ mode: "exclusive" });
      return { version: first.version, before };
    });
    assert.equal(reservation.version, "1002-2026-10-17-14-35-20-photo-v001");
    const competing = await context.newPage();
    await competing.goto(url);
    const conflict = await competing.evaluate(async (folderName) => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle(folderName),
        handle = await root.getDirectoryHandle("1002");
      try {
        await reserveOrderOutputVersion(
          { name: "1002", handle },
          { name: "photo.jpg" },
        );
        return "unexpected reservation";
      } catch (e) {
        return e.message;
      }
    }, folderName);
    assert.match(conflict, /Inna karta/);
    await p.evaluate(async () => {
      await nameReservationLock.abort();
    });
    const retried = await competing.evaluate(async (folderName) => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle(folderName),
        order = { name: "1002", handle: await root.getDirectoryHandle("1002") };
      let checks = 0,
        canceled = false;
      try {
        await reserveOrderOutputVersion(order, { name: "photo.jpg" }, () => {
          if (++checks === 3) throw Error("cancel reservation");
        });
      } catch (e) {
        canceled = e.message === "cancel reservation";
      }
      const next = await reserveOrderOutputVersion(
          order,
          { name: "photo.jpg" },
          () => {},
          new Date(2026, 9, 17, 14, 35, 20),
        ),
        results = await order.handle.getDirectoryHandle("wyniki"),
        original = await results.getDirectoryHandle(
          "1002-2026-10-17-14-35-20-photo-v001",
        );
      return {
        canceled,
        version: next.version,
        original: await (
          await (await original.getFileHandle("keep.txt")).getFile()
        ).text(),
        metadata: await (
          await (
            await order.handle.getFileHandle(OrderFolders.metadataName)
          ).getFile()
        ).text(),
      };
    }, folderName);
    assert(retried.canceled);
    assert.equal(retried.version, "1002-2026-10-17-14-35-20-photo-v002");
    assert.equal(retried.original, "previous-result");
    assert.equal(retried.metadata, reservation.before);
    await competing.close();
    await p.evaluate(() => {
      window.showDirectoryPicker = async () => {
        throw new DOMException("Canceled", "AbortError");
      };
    });
    await p.locator("#orders-choose").click();
    assert.equal(await p.locator(".order-card").count(), 3);
    await p.locator("#orders-normal").click();
    assert.equal(await p.locator("body").getAttribute("data-stage"), "start");
    assert(await p.locator("#upload-image").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS order preparation: native OPFS read/write and real browser restart, multi-order settings, preserved originals/invalid metadata, completion/stale indicators, no engine calls, cancel, save failure/retry, mobile and normal mode; readable output names, cross-tab exclusive reservation, cancel/retry, preserved prior files and metadata.",
    );
  } finally {
    await context?.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
