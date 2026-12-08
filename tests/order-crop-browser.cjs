const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  { execFileSync } = require("node:child_process");

(async () => {
  const out = path.resolve("benchmark/outputs/optimization-review/order-crop");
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
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  const open = async () => {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    // Native OPFS, including actual close/restart. The OS picker needs a person.
    await context.addInitScript(() => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(
          "crop-orders",
        );
    });
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  };
  const setting = (p, file, label) => ({
    selectOption: async (value) => {
      await p
        .getByRole("button", {
          name: `Wybierz zamówienie: 1001 / ${file}`,
          exact: true,
        })
        .click();
      return p
        .getByRole("combobox", {
          name: `${label}: 1001 / ${file}`,
          exact: true,
        })
        .selectOption(value);
    },
  });
  const crop = async (p, file) => {
    await p
      .getByRole("button", {
        name: `Wybierz zamówienie: 1001 / ${file}`,
        exact: true,
      })
      .click();
    await p
      .getByRole("button", { name: `Ustaw kadr: 1001 / ${file}`, exact: true })
      .click();
    await p.waitForFunction(() => !!orderCropSession?.image);
    assert(await p.locator("#order-crop").isVisible());
  };
  const save = async (p) => {
    await p.locator("#orders-save").click();
    await p.waitForFunction(() => !orderPreparation.busy);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisane zamówienia: 1/,
    );
  };
  try {
    let p = await open();
    const svg = (w, h) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#dcaa50"/><rect width="30%" height="100%" fill="#142846"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 4}" fill="#aa1e3c"/></svg>`;
    await p.evaluate(
      async (images) => {
        const root = await (
            await navigator.storage.getDirectory()
          ).getDirectoryHandle("crop-orders", { create: true }),
          order = await root.getDirectoryHandle("1001", { create: true });
        for (const [name, text] of images) {
          const s = await (
            await order.getFileHandle(name, { create: true })
          ).createWritable();
          await s.write(text);
          await s.close();
        }
      },
      [
        ["wide.svg", svg(360, 180)],
        ["tall.svg", svg(180, 360)],
      ],
    );

    // Freeze the pre-extraction crop transform as a pixel-equivalence oracle.
    const old = execFileSync("git", ["show", "2afe7a2:src/app/setup.js"], {
        encoding: "utf8",
      }).replace(/\r\n/g, "\n"),
      from = old.indexOf(
        "  const r = rot % 2,",
        old.indexOf("function tf(keep)"),
      ),
      body =
        old.slice(from, old.indexOf("\n  if (!keep)", from)) + "\nreturn img;";
    await p.evaluate(
      async ({ body, svg }) => {
        const source = new Image();
        source.src = URL.createObjectURL(
          new Blob([svg], { type: "image/svg+xml" }),
        );
        await source.decode();
        const legacy = new Function(
          "orig",
          "rot",
          "fx",
          "fy",
          "$",
          "let img;\n" + body,
        );
        for (let rot = 0; rot < 4; rot++)
          for (const flipX of [false, true])
            for (const flipY of [false, true])
              for (const angle of [-20, 0, 7.5]) {
                const a = legacy(source, rot, +flipX, +flipY, () => ({
                    value: angle,
                  })),
                  b = transformCropImage(source, { rot, flipX, flipY, angle });
                if (a.toDataURL() !== b.toDataURL())
                  throw Error("Shared transform changed normal crop pixels");
              }
        URL.revokeObjectURL(source.src);
      },
      { body, svg: svg(4200, 2100) },
    );

    // Real editable painting, including an uncommitted color change.
    await p.locator("#fi").setInputFiles({
      name: "painting.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(svg(240, 180)),
    });
    await p.waitForFunction(() => !!img);
    await p.evaluate(async () => {
      $("sc").value = "none";
      $("dt").value = "3";
      $("nc").value = "21";
      await exclusive(gen);
      if (!R) throw Error("Normal generation failed");
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      window.cropPainting = {
        R,
        img,
        orig,
        orig0,
        hist,
        redoStack,
        geometry: R.geometry,
        controls: JSON.stringify(captureInput()),
        cr: crKey(),
        imgSeq,
        cm: JSON.stringify(R.cm),
        pending: R.editorPending,
        svg: JSON.stringify(R.pal),
        preview: $("pv").toDataURL(),
      };
      window.cropBuildCalls = 0;
      const original = build;
      build = (...args) => {
        cropBuildCalls++;
        return original(...args);
      };
    });
    await p.locator("#open-orders").click();
    await p.locator("#orders-choose").click();
    await p.waitForFunction(() => !orderPreparation.busy);
    for (const file of ["wide.svg", "tall.svg"])
      await setting(p, file, "Płótno").selectOption("45x65");
    // Explicit client orientation overrides the wide photo's automatic choice.
    await setting(p, "wide.svg", "Orientacja").selectOption("portrait");
    await crop(p, "wide.svg");
    assert.equal(await p.evaluate(() => orderCropSession.landscape), false);
    await p.locator('[data-crop-action="right"]').click();
    await p.locator('[data-crop-action="flipX"]').click();
    await p.locator('[data-crop="zoom"]').fill("1.8");
    await p.locator('[data-crop="angle"]').fill("7.5");
    await p.locator('[data-crop="background"]').fill("#aaccee");
    const box = await p.locator("#order-crop-canvas").boundingBox();
    await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6);
    await p.mouse.up();
    await p.screenshot({ path: path.join(out, "desktop.png") });
    await p.locator("#order-crop-confirm").click();
    await p.waitForFunction(() => !orderCropSession);
    await crop(p, "tall.svg");
    assert.equal(await p.evaluate(() => orderCropSession.landscape), false);
    assert.equal(await p.locator('[data-crop="zoom"]').inputValue(), "1");
    await p.locator('[data-crop-action="right"]').click();
    assert.equal(await p.evaluate(() => orderCropSession.landscape), true);
    await p.locator('[data-crop="zoom"]').fill("1.3");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          $("order-crop").scrollWidth <= $("order-crop").clientWidth,
      ),
    );
    await p.screenshot({ path: path.join(out, "mobile.png") });
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.locator("#order-crop-confirm").click();
    await p.waitForFunction(() => !orderCropSession);
    const records = await p.evaluate(() =>
      orderPreparation.folder.orders[0].items.map((r) => r.crop),
    );
    assert.equal(records[1].view.z, 1.8); // natural sort: tall, wide
    assert.notEqual(records[1].view.x, 0.5);
    await crop(p, "wide.svg");
    assert.equal(await p.locator('[data-crop="zoom"]').inputValue(), "1.8");
    await p.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(
        new File(
          ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'],
          "dropped.svg",
          { type: "image/svg+xml" },
        ),
      );
      $("order-crop-canvas").dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: dt,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await p.locator('[data-crop="zoom"]').fill("2.7");
    await p.keyboard.press("Escape");
    assert.deepEqual(
      await p.evaluate(() =>
        orderPreparation.folder.orders[0].items.map((r) => r.crop),
      ),
      records,
    );
    await save(p);
    // Cancel a delayed source read and open the other image. The late result
    // must neither publish pixels nor overwrite the new dialog's state.
    await p.evaluate(() => {
      window.nativeDigest = OrderFolders.digest;
      let first = true;
      OrderFolders.digest = async (...args) => {
        if (first) {
          first = false;
          await new Promise((r) => (window.resumeCropRead = r));
        }
        return nativeDigest(...args);
      };
    });
    await p
      .getByRole("button", {
        name: "Wybierz zamówienie: 1001 / wide.svg",
        exact: true,
      })
      .click();
    await p
      .getByRole("button", { name: "Ustaw kadr: 1001 / wide.svg", exact: true })
      .click();
    await p.waitForFunction(() => !!window.resumeCropRead);
    await p.locator("#order-crop-cancel").click();
    await crop(p, "tall.svg");
    await p.evaluate(() => {
      resumeCropRead();
      OrderFolders.digest = nativeDigest;
    });
    assert.equal(
      await p.locator("#order-crop-title").innerText(),
      "Kadr: 1001 / tall.svg",
    );
    await p.locator("#order-crop-cancel").click();
    assert(
      await p.evaluate(() => {
        const s = cropPainting;
        return (
          R === s.R &&
          img === s.img &&
          orig === s.orig &&
          orig0 === s.orig0 &&
          hist === s.hist &&
          redoStack === s.redoStack &&
          R.geometry === s.geometry &&
          imgSeq === s.imgSeq &&
          JSON.stringify(captureInput()) === s.controls &&
          crKey() === s.cr &&
          JSON.stringify(R.cm) === s.cm &&
          R.editorPending === s.pending &&
          JSON.stringify(R.pal) === s.svg &&
          cropBuildCalls === 0
        );
      }),
    );
    await p.locator("#orders-normal").click();
    assert(
      await p.evaluate(
        () =>
          R === cropPainting.R && $("pv").toDataURL() === cropPainting.preview,
      ),
    );
    await context.close();
    p = await open();
    await p.locator("#start-advanced > summary").click();
    await p.locator("#start-orders").click();
    await p.locator("#orders-choose").click();
    await p.waitForFunction(() => !orderPreparation.busy);
    assert.deepEqual(
      await p.evaluate(() =>
        orderPreparation.folder.orders[0].items.map((r) => r.crop),
      ),
      records,
    );
    assert.equal(await p.locator(".order-status.cropped").count(), 2);
    await crop(p, "wide.svg");
    assert.equal(await p.locator('[data-crop="angle"]').inputValue(), "7.5");
    await p.locator("#order-crop-cancel").click();
    await setting(p, "wide.svg", "Profil").selectOption("2000");
    assert.equal(await p.locator(".order-status.cropped").count(), 2);
    await setting(p, "wide.svg", "Płótno").selectOption("55x75");
    assert.equal(await p.locator(".order-status.cropped").count(), 1);
    await save(p);
    // A source modified after scanning must not receive approval from old pixels.
    await crop(p, "tall.svg");
    await p.evaluate(async () => {
      const row = orderPreparation.folder.orders[0].items.find(
          (r) => r.name === "tall.svg",
        ),
        w = await row.fileHandle.createWritable();
      await w.write("changed source");
      await w.close();
    });
    await p.locator("#order-crop-confirm").click();
    await p.waitForFunction(() =>
      $("order-crop-message").textContent.includes("Nie zatwierdzono"),
    );
    assert.deepEqual(
      await p.evaluate(() => orderPreparation.folder.orders[0].items[0].crop),
      records[0],
    );
    await p.locator("#order-crop-cancel").click();
    await p
      .getByRole("button", {
        name: "Wybierz zamówienie: 1001 / tall.svg",
        exact: true,
      })
      .click();
    await p
      .getByRole("button", { name: "Ustaw kadr: 1001 / tall.svg", exact: true })
      .click();
    await p.waitForFunction(() =>
      $("order-crop-message").textContent.includes("zmieniło"),
    );
    assert(await p.locator("#order-crop-confirm").isDisabled());
    await p.locator("#order-crop-cancel").click();
    assert.deepEqual(errors, []);
    console.log(
      "PASS order crop: native persistence/restart, independent transforms, auto/explicit orientation, drag, cancel, invalidation, unchanged open draft/history/pixels, legacy transform pixel equality, mobile.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
