const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-parallel",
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
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(() => {
      // Exercise two slots on CI too; these are explicit test hardware hints.
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
      Object.defineProperty(navigator, "deviceMemory", { get: () => 8 });
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(
          "parallel-orders",
        );
    });
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  }
  const idle = (p) =>
    p.waitForFunction(() => !operationBusy && !orderPreparation.busy, null, {
      timeout: 180000,
    });
  const toggle = (p) =>
    p.getByRole("switch", { name: "Generuj dwa obrazy jednocześnie" });
  async function options(p) {
    await p
      .locator(".orders-help > summary")
      .filter({ hasText: "Ustawienia automatyzacji" })
      .click();
  }
  async function choose(p) {
    await p.locator("#orders-choose").click();
    await idle(p);
  }
  async function start(p, rerun = false) {
    await p.locator("#orders-queue").click();
    if (rerun)
      for (const c of await p.locator("#order-queue-list input").all())
        await c.check();
    await p.locator("#order-queue-start").click();
  }
  try {
    let p = await open();
    await p.evaluate(() => openOrderPreparation());
    await options(p);
    assert(!(await toggle(p).isChecked()));
    await toggle(p).check();
    await context.close();
    p = await open();
    await options(p);
    assert(await toggle(p).isChecked());
    await toggle(p).uncheck();
    await context.close();
    p = await open();
    await options(p);
    assert(!(await toggle(p).isChecked()));
    await toggle(p).check();
    await p.evaluate(async () => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("parallel-orders", { create: true }),
        svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="600" height="450" fill="#cfb467"/><circle cx="350" cy="200" r="120" fill="#3f6655"/></svg>';
      for (const [id, names] of [
        ["1001", ["a.svg", "b.svg"]],
        ["1002", ["c.svg"]],
      ]) {
        const dir = await root.getDirectoryHandle(id, { create: true });
        for (const name of names) {
          const w = await (
            await dir.getFileHandle(name, { create: true })
          ).createWritable();
          await w.write(svg);
          await w.close();
        }
      }
      for (const order of (await OrderFolders.scan(root)).orders) {
        for (const row of order.items) {
          row.settings = {
            size: "45x55",
            orientation: "landscape",
            profile: "1024",
            difficulty: 3,
          };
          row.crop = {
            version: 1,
            sourceSha256: row.source.sha256,
            size: "45x55",
            orientation: "landscape",
            landscape: true,
            sourceWidth: 600,
            sourceHeight: 450,
            view: { x: 0.5, y: 0.5, z: 1 },
            transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
            background: "#ffffff",
            approvedAt: new Date().toISOString(),
          };
        }
        await OrderFolders.save(order);
      }
      window.parentBefore = JSON.stringify({
        project: projectData(),
        hist,
        redoStack,
      });
      window.peak = 0;
      window.active = 0;
      window.exportsActive = 0;
      window.exportsPeak = 0;
      window.workerCaps = [];
      window.parallelPause = false;
      const create = createOrderRunner;
      createOrderRunner = async (...args) => {
        const runner = await create(...args),
          frame = [...document.querySelectorAll("iframe")].find(
            (f) => f.contentWindow.pbnOrderRunner === runner.api,
          );
        frame.contentWindow.eval('$("sc").value="none";');
        if (parallelPause)
          frame.contentWindow.eval(
            'suggestSettings=async()=>{msg("Test dwóch aktywnych zadań");await cancellable(new Promise(()=>{}));};',
          );
        const run = runner.api.run;
        runner.api.run = async (input, emit, progress, resources) => {
          active++;
          peak = Math.max(peak, active);
          workerCaps.push(resources.fitWorkers);
          const gate = resources.withExport;
          try {
            return await run(input, emit, progress, {
              ...resources,
              withExport: (work, check) =>
                gate(async () => {
                  exportsActive++;
                  exportsPeak = Math.max(exportsPeak, exportsActive);
                  try {
                    return await work();
                  } finally {
                    exportsActive--;
                  }
                }, check),
            });
          } finally {
            active--;
          }
        };
        return runner;
      };
    });
    await choose(p);
    await start(p);
    await idle(p);
    const result = await p.evaluate(async () => {
      const folder = await OrderFolders.scan(orderPreparation.folder.root);
      return {
        generated: orderQueueSummary.generated,
        errors: orderQueueSummary.errors.map((e) => e.message),
        maxActive: orderQueueSummary.maxActive,
        peak,
        exportsPeak,
        workerCaps,
        frames: document.querySelectorAll("iframe").length,
        saved: folder.orders.flatMap((o) =>
          o.items.map((r) => OrderFolders.state(r).key),
        ),
        versions: folder.orders.flatMap((o) =>
          o.items.map((r) => r.result?.files[0].split("/")[1]),
        ),
        parent:
          parentBefore ===
          JSON.stringify({ project: projectData(), hist, redoStack }),
        timings: orderQueueSummary.completed.map((c) => ({
          elapsedMs: c.elapsedMs,
          timings: c.outcome.timings,
        })),
      };
    });
    assert.deepEqual(result.errors, []);
    assert.equal(result.generated, 3);
    assert.equal(result.peak, 2);
    assert.equal(result.maxActive, 2);
    assert.equal(result.exportsPeak, 1);
    assert(result.workerCaps.every((n) => n === 3));
    assert.deepEqual(result.saved, ["generated", "generated", "generated"]);
    assert.equal(new Set(result.versions).size, 3);
    assert(result.versions.every((v) => /-(a|b|c)-v001$/.test(v)));
    assert(result.parent);
    assert(
      await p.evaluate(() =>
        orderQueueSummary.completed.every(
          (c) =>
            Object.getPrototypeOf(c.outcome.timings) === Object.prototype &&
            Object.getPrototypeOf(c.outcome.timings.generation) ===
              Object.prototype,
        ),
      ),
    );
    assert.equal(result.frames, 0);
    const previous = await p.evaluate(() =>
      JSON.stringify(
        orderPreparation.folder.orders.map((o) => o.items.map((r) => r.result)),
      ),
    );
    await p.evaluate(() => {
      parallelPause = true;
    });
    await start(p, true);
    await p.waitForFunction(
      () =>
        active === 2 &&
        [...orderPreparation.jobs.values()].every((j) =>
          j.message.includes("Test dwóch"),
        ),
    );
    assert.equal(
      await p.locator("#orders-active-jobs .order-active-job").count(),
      2,
    );
    assert.equal(
      await p
        .locator("#task-progress #orders-active-jobs .order-active-job:visible")
        .count(),
      2,
    );
    assert(await toggle(p).isDisabled());
    await p.screenshot({
      path: path.join(out, "two-active.png"),
      fullPage: true,
    });
    await p.locator("#cancel-job").click();
    await idle(p);
    const canceled = await p.evaluate(() => ({
      cancelled: orderQueueSummary.cancelled,
      generated: orderQueueSummary.generated,
      remaining: orderQueueSummary.remaining,
      previous: JSON.stringify(
        orderPreparation.folder.orders.map((o) => o.items.map((r) => r.result)),
      ),
      active,
      frames: document.querySelectorAll("iframe").length,
      jobs: orderPreparation.jobs.size,
    }));
    assert(canceled.cancelled);
    assert.equal(canceled.generated, 0);
    assert.equal(canceled.remaining, 3);
    assert.equal(canceled.previous, previous);
    assert.equal(canceled.active, 0);
    assert.equal(canceled.frames, 0);
    assert.equal(canceled.jobs, 0);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/order-parallel-results.json",
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(html)
            .digest("hex"),
          scope:
            "Synthetic real generation and native OPFS; explicit 8-thread/8-GB browser hints. Not a speedup or photo-quality measurement.",
          checks: {
            persistedTrueAndFalseAcrossRestart: true,
            ...result,
            cancellationDrainsBoth: true,
            previousMarkersPreserved: true,
          },
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS parallel orders: persisted on/off across real restart, two real isolated generators including same-order photos, one export at a time, worker budget, native independent commits, parent unchanged, both canceled/drained and pending photo not started.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
