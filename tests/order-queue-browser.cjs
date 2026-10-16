const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve("benchmark/outputs/optimization-review/order-queue");
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    errors = [],
    server = http.createServer((req, res) => {
      if (req.url !== "/") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(fs.readFileSync("malowanie-po-numerach.html"));
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(
      () =>
        (window.showDirectoryPicker = async () =>
          (await navigator.storage.getDirectory()).getDirectoryHandle(
            "queue-orders",
          )),
    );
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  }
  const idle = (p) =>
    p.waitForFunction(() => !operationBusy && !orderPreparation.busy, null, {
      timeout: 180000,
    });
  async function choose(p) {
    await p.locator("#orders-choose").click();
    await idle(p);
  }
  async function prepare(p) {
    await p.locator("#orders-queue").click();
    assert(await p.locator("#order-queue").isVisible());
  }
  async function instrument(p, pause) {
    await p.evaluate((pause) => {
      window.nativeCreateRunner = createOrderRunner;
      createOrderRunner = async (...args) => {
        const runner = await nativeCreateRunner(...args),
          frame = document.querySelector("iframe");
        frame.contentWindow.eval('$("sc").value="none";');
        const run = runner.api.run;
        runner.api.run = (input, ...rest) => {
          if (pause && input.name === "03-b.svg")
            frame.contentWindow.eval(
              'suggestSettings=async()=>{msg("Test zatrzymania kolejki");await cancellable(new Promise(()=>{}));};',
            );
          return run(input, ...rest);
        };
        return runner;
      };
      if (pause) {
        const execute = executeOrderPhoto;
        executeOrderPhoto = async (order, row, ...args) => {
          const outcome = await execute(order, row, ...args);
          if (row.name === "01-a.svg") {
            const w = await (
              await order.handle.getFileHandle("02-bad.svg")
            ).createWritable();
            await w.write(
              '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="green"/></svg>',
            );
            await w.close();
          }
          return outcome;
        };
      }
    }, pause);
  }
  try {
    let p = await open();
    const wide =
        '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#deb55f"/><rect width="300" height="600" fill="#24365d"/><circle cx="650" cy="300" r="170" fill="#ad3545"/></svg>',
      tall =
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#a8bbcb"/><rect width="600" height="300" fill="#22385d"/><circle cx="320" cy="600" r="170" fill="#66554a"/></svg>';
    // Keep a real open draft while the queue uses its isolated generators.
    await p.locator("#fi").setInputFiles({
      name: "open.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(wide),
    });
    await p.waitForFunction(() => !!img);
    await p.evaluate(async () => {
      $("sc").value = "none";
      $("dt").value = "3";
      $("nc").value = "21";
      await exclusive(gen);
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      window.beforeQueue = {
        R,
        geometry: R.geometry,
        hist,
        redoStack,
        project: JSON.stringify(projectData()),
      };
    });
    await p.evaluate(
      async ({ wide, tall }) => {
        const root = await (
            await navigator.storage.getDirectory()
          ).getDirectoryHandle("queue-orders", { create: true }),
          dir = await root.getDirectoryHandle("1001", { create: true });
        const write = async (d, name, text) => {
          const w = await (
            await d.getFileHandle(name, { create: true })
          ).createWritable();
          await w.write(text);
          await w.close();
        };
        for (const name of [
          "00-existing.svg",
          "01-a.svg",
          "02-bad.svg",
          "03-b.svg",
          "05-no-crop.svg",
        ])
          await write(dir, name, name === "03-b.svg" ? tall : wide);
        const secondDir = await root.getDirectoryHandle("1002", {
          create: true,
        });
        await write(secondDir, "04-pending.svg", wide);
        const folder = await OrderFolders.scan(root),
          order = folder.orders[0];
        for (const row of folder.orders.flatMap((o) => o.items)) {
          const portrait = row.name === "03-b.svg";
          row.settings = {
            size: "45x55",
            orientation: portrait ? "portrait" : "landscape",
            profile: portrait ? "2000" : "1024",
            difficulty: portrait ? 5 : 3,
          };
          if (row.name === "05-no-crop.svg") continue;
          row.crop = {
            version: 1,
            sourceSha256: row.source.sha256,
            size: row.settings.size,
            orientation: row.settings.orientation,
            landscape: !portrait,
            sourceWidth: portrait ? 600 : 900,
            sourceHeight: portrait ? 900 : 600,
            view: {
              x: portrait ? 0.45 : 0.6,
              y: portrait ? 0.6 : 0.45,
              z: portrait ? 1.05 : 1.1,
            },
            transform: { rot: 0, flipX: portrait, flipY: false, angle: 0 },
            background: "#ffffff",
            approvedAt: new Date().toISOString(),
          };
        }
        // A saved-marker fixture tests default skipping; it is not a QA result.
        const old = order.items[0],
          results = await dir.getDirectoryHandle("wyniki", { create: true }),
          previous = await results.getDirectoryHandle("previous", {
            create: true,
          });
        await write(
          previous,
          "projekt.pbn",
          "preserved manual corrections fixture",
        );
        old.result = {
          status: "generated",
          sourceSha256: old.source.sha256,
          settingsKey: OrderFolders.settingsKey(old.settings),
          cropKey: OrderFolders.cropKey(old.crop),
          generatedAt: new Date().toISOString(),
          approvedAt: new Date().toISOString(),
          files: ["wyniki/previous/projekt.pbn"],
        };
        for (const o of folder.orders) await OrderFolders.save(o);
      },
      { wide, tall },
    );
    await p.locator("#open-orders").click();
    await choose(p);
    await instrument(p, true);
    await prepare(p);
    const select = (name) =>
      p.getByRole("checkbox", {
        name: `Przetwórz: ${name === "04-pending.svg" ? "1002" : "1001"} / ${name}`,
        exact: true,
      });
    assert(!(await select("00-existing.svg").isChecked()));
    assert(await select("01-a.svg").isChecked());
    assert(await select("03-b.svg").isChecked());
    assert(await select("05-no-crop.svg").isDisabled());
    await select("00-existing.svg").check();
    assert.match(
      await p.locator("#order-queue-selection").innerText(),
      /Nowe wersje wcześniejszych wyników: 1/,
    );
    await select("00-existing.svg").uncheck();
    await p.screenshot({ path: path.join(out, "preflight.png") });
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          $("order-queue").scrollWidth <= $("order-queue").clientWidth,
      ),
    );
    assert(
      await p.evaluate(
        () =>
          $("order-queue-start").getBoundingClientRect().bottom <=
          $("order-queue").getBoundingClientRect().bottom,
      ),
    );
    await p.screenshot({ path: path.join(out, "preflight-mobile.png") });
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.locator("#order-queue-start").click();
    await p.waitForFunction(
      () =>
        $("orders-message").textContent.includes("Test zatrzymania kolejki"),
      null,
      { timeout: 180000 },
    );
    assert(await p.locator(".order-generate-button").first().isDisabled());
    await p.locator("#cancel-job").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-queue-results").innerText(),
      /Wygenerowane: 1.*Błędy: 1.*Niewykonane: 2/,
    );
    const first = await p.evaluate(() => ({
      result: orderPreparation.folder.orders[0].items.find(
        (r) => r.name === "01-a.svg",
      ).result,
      untouched:
        JSON.stringify(projectData()) === beforeQueue.project &&
        R === beforeQueue.R &&
        R.geometry === beforeQueue.geometry &&
        hist === beforeQueue.hist &&
        redoStack === beforeQueue.redoStack,
    }));
    assert(first.untouched);
    assert.equal(await p.locator("iframe").count(), 0);
    await context.close();
    p = await open();
    assert.equal(
      await p.locator("body").getAttribute("data-stage"),
      "automation",
    );
    await choose(p);
    await instrument(p, false);
    await prepare(p);
    assert(!(await select("00-existing.svg").isChecked()));
    assert(!(await select("01-a.svg").isChecked()));
    assert(await select("02-bad.svg").isDisabled());
    assert(await select("03-b.svg").isChecked());
    assert(await select("04-pending.svg").isChecked());
    await p.locator("#order-queue-start").click();
    await idle(p);
    assert.match(
      await p.locator("#orders-queue-results").innerText(),
      /Wygenerowane: 2.*Błędy: 0.*Niewykonane: 0/,
    );
    const completed = await p.evaluate(async () => {
      const order = orderPreparation.folder.orders[0],
        read = async (row, name) => {
          let d = orderPreparation.folder.orders.find((o) =>
            o.items.includes(row),
          ).handle;
          const parts = row.result.files
            .find((f) => f.endsWith("/" + name))
            .split("/");
          for (const n of parts.slice(0, -1)) d = await d.getDirectoryHandle(n);
          return JSON.parse(
            await (
              await (await d.getFileHandle(parts.at(-1))).getFile()
            ).text(),
          );
        },
        a = order.items.find((r) => r.name === "01-a.svg"),
        b = order.items.find((r) => r.name === "03-b.svg"),
        c = orderPreparation.folder.orders[1].items.find(
          (r) => r.name === "04-pending.svg",
        ),
        previous = await (
          await (
            await order.handle.getDirectoryHandle("wyniki")
          ).getDirectoryHandle("previous")
        ).getFileHandle("projekt.pbn");
      return {
        a: a.result,
        b: await read(b, "projekt.pbn"),
        c: await read(c, "projekt.pbn"),
        original: await (await previous.getFile()).text(),
        timings: [
          (await read(b, "raport.json")).timings,
          (await read(c, "raport.json")).timings,
        ],
      };
    });
    assert.deepEqual(completed.a, first.result);
    assert.equal(completed.original, "preserved manual corrections fixture");
    assert.deepEqual(completed.b.crop, { x: 0.45, y: 0.6, z: 1.05 });
    assert.deepEqual(completed.c.crop, { x: 0.6, y: 0.45, z: 1.1 });
    assert.equal(completed.b.controls.land.checked, false);
    assert.equal(completed.c.controls.land.checked, true);
    assert.equal(completed.b.controls["production-profile"].value, "2000");
    assert.equal(completed.c.controls["production-profile"].value, "1024");
    await p.screenshot({ path: path.join(out, "resumed.png"), fullPage: true });
    await prepare(p);
    assert(await p.locator("#order-queue-start").isDisabled());
    await p.locator("#order-queue-cancel").click();
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(out, "timings.json"),
      JSON.stringify(
        {
          scope: "Synthetic queue integration, no speedup/photo-quality claim",
          timings: completed.timings,
        },
        null,
        2,
      ),
    );
    console.log(
      "PASS order queue: real sequential generators/native versioned files, explicit skip/rerun preflight/mobile, error in same order, cancellation, actual browser restart/resume, independent crops/settings and untouched open draft/previous corrections.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
