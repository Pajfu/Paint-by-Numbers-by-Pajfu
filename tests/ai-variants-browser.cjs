const { chromium } = require("playwright"),
  fs = require("node:fs"),
  fsp = require("node:fs/promises"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  sharp = require("sharp");
const { createAIBridge } = require("../scripts/ai-bridge.cjs");
async function run(provider) {
  const out = path.resolve("benchmark/outputs/ai-source-variants", provider);
  await fsp.mkdir(out, { recursive: true });
  const cache = await fsp.mkdtemp(path.join(out, "cache-"));
  let calls = 0;
  const bridge = await createAIBridge({
    port: 0,
    cacheDir: cache,
    apiKey: "mock-key-not-a-real-key",
    cloudflareToken: "mock-cloudflare-not-a-real-token",
    cloudflareAccountId: "ab".repeat(16),
    fetchImpl: async (url, options) => {
      calls++;
      const cf = provider === "cloudflare";
      assert.equal(
        url,
        cf
          ? "https://api.cloudflare.com/client/v4/accounts/" +
              "ab".repeat(16) +
              "/ai/run/@cf/black-forest-labs/flux-2-klein-4b"
          : "https://api.openai.com/v1/images/edits",
      );
      let input, width, height;
      if (cf) {
        assert(options.body instanceof FormData);
        input = Buffer.from(
          await options.body.get("input_image_0").arrayBuffer(),
        );
        width = +options.body.get("width");
        height = +options.body.get("height");
        const meta = await sharp(input).metadata();
        assert(meta.width < 512 && meta.height < 512);
      } else {
        const b = JSON.parse(options.body);
        input = Buffer.from(b.images[0].image_url.split(",")[1], "base64");
        [width, height] = b.size.split("x").map(Number);
      }
      const bytes = await sharp(input)
        .resize(width, height)
        .modulate({ saturation: 1.02 })
        .png()
        .toBuffer();
      return new Response(
        JSON.stringify(
          cf
            ? { success: true, result: { image: bytes.toString("base64") } }
            : {
                data: [{ b64_json: bytes.toString("base64") }],
                usage: { input_tokens: 10, output_tokens: 20 },
              },
        ),
        { headers: { "x-request-id": "mock-request", "cf-ray": "mock-ray" } },
      );
    },
  });
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(bridge.origin);
    const result = await p.evaluate(async (provider) => {
      const ensure = (c, m) => {
        if (!c) throw Error(m);
      };
      const real = createOrderRunner;
      createOrderRunner = async (check) => {
        const runner = await real(check),
          win = [...document.querySelectorAll("iframe")].at(-1).contentWindow;
        win.mpLoad = async () => null;
        win.anLoad = async () => null;
        win.document.getElementById("smoothing").value = "off";
        win.document.getElementById("dpi").value = "72";
        return runner;
      };
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("ai-variant-orders", { create: true }),
        dir = await root.getDirectoryHandle("DEMO-101", { create: true });
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ded1bd";
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = "#263244";
      ctx.fillRect(0, 0, 240, 512);
      const blob = await new Promise((r) => canvas.toBlob(r, "image/png")),
        w = await (
          await dir.getFileHandle("portret.png", { create: true })
        ).createWritable();
      await w.write(blob);
      await w.close();
      const folder = await OrderFolders.scan(root),
        order = folder.orders[0],
        row = order.items[0];
      row.settings = {
        size: "45x45",
        orientation: "portrait",
        profile: "1024",
        difficulty: 3,
        sourceMode: "both",
      };
      row.crop = {
        version: 1,
        sourceSha256: row.source.sha256,
        size: "45x45",
        orientation: "portrait",
        landscape: false,
        sourceWidth: 512,
        sourceHeight: 512,
        view: { x: 0.5, y: 0.5, z: 1 },
        transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
        background: "#ffffff",
        approvedAt: new Date().toISOString(),
      };
      order.dirty = true;
      await OrderFolders.save(order);
      orderPreparation.folder = folder;
      openOrderPreparation();
      renderOrderPreparation();
      selectOrderDashboardEntry(orderDashboard.entries[0]);
      ensure(
        document.querySelector('[data-setting="sourceMode"]').value === "both",
        "Variant choice not rendered",
      );
      const providerControl = document.querySelector(
        '[data-setting="aiProvider"]',
      );
      providerControl.value = provider;
      providerControl.dispatchEvent(new Event("change"));
      ensure(
        (row.settings.aiProvider || "openai") === provider,
        "Provider selection did not persist",
      );
      ensure(
        document.querySelector('[data-setting="aiModel"]').value ===
          AIRecipe.providers[provider].models[0],
        "Provider models not refreshed",
      );
      await generateOrderPhoto(order, row);
      ensure(
        row.result?.status === "generated",
        "Source result not published (" +
          row.result?.status +
          "): " +
          $("orders-message").textContent,
      );
      ensure(
        row.aiResult?.status === "generated",
        "AI result not published: " + $("orders-message").textContent,
      );
      const sourceMarker = JSON.stringify(row.result),
        ai = OrderFolders.variantRow(row, "ai");
      ensure(row.result.files[0].includes("-v001/"), "Source sequence changed");
      ensure(
        ai.result.files[0].includes("-ai-v001/"),
        "AI sequence not independent",
      );
      ensure(
        OrderQueue.plan(folder).every(
          (e) => e.category === "existing" && !e.selected,
        ),
        "Queue repeats completed variants",
      );
      const view = await OrderReview.inspect(order, ai);
      ensure(
        view.files.has("zrodlo-ai.png") && view.files.has("wejscie-ai.png"),
        "Missing prepared source evidence",
      );
      ensure(
        (view.manifest.aiPreparation.provider || "openai") === provider,
        "Export lost provider identity",
      );
      const sentImage = await createImageBitmap(
        view.files.get("wejscie-ai.png"),
      );
      ensure(
        sentImage.width === (provider === "cloudflare" ? 496 : 1536),
        "Export does not contain the actual API input",
      );
      sentImage.close();
      await OrderReview.approve(order, ai, view);
      ensure(
        JSON.stringify(row.result) === sourceMarker,
        "AI approval changed source result",
      );
      const file = view.files.get("projekt.pbn");
      await openProject(file);
      ensure(
        orderProjectOrigins.get(R).variant === "ai",
        "AI lineage lost on project import",
      );
      const pub = createOrderEditPublisher(
        OrderFolders,
        OrderReview,
        writeOrderResult,
        order,
        ai,
        await OrderReview.inspect(order, ai),
      );
      await pub.publish((input, emit) =>
        exportOrderResult(input, emit, { edited: true }),
      );
      ensure(
        ai.result.files[0].includes("-ai-v002/"),
        "AI edit did not increment its own version",
      );
      ensure(
        JSON.stringify(row.result) === sourceMarker,
        "AI edit changed source version",
      );
      const history = await OrderReview.history(order, ai);
      ensure(history.entries.length === 2, "AI history not preserved");
      const archived = await OrderReview.inspectHistorical(
        order,
        ai,
        history.entries[1].version,
      );
      ensure(!archived.canApprove, "Historical AI version can be approved");
      const oldBridge = globalThis.PBN_AI_BRIDGE;
      globalThis.PBN_AI_BRIDGE = undefined;
      await prepareOrderAI(order, ai, operation);
      globalThis.PBN_AI_BRIDGE = oldBridge;
      const rescanned = await OrderFolders.scan(root),
        saved = rescanned.orders[0].items[0];
      ensure(
        saved.aiPreparation && saved.aiResult && saved.result,
        "Variant state lost after folder reopening",
      );
      ensure(
        (saved.settings.aiProvider || "openai") === provider,
        "Provider setting lost after reopening",
      );
      ensure(
        (saved.aiPreparation.provider || "openai") === provider,
        "Preparation provider lost after reopening",
      );
      await openOrderReview(order, ai);
      setOrderReviewZoom(2);
      $("order-review-variant").value = "source";
      await $("order-review-variant").onchange();
      ensure(
        orderReviewSession.row === row && orderReviewSession.zoom === 2,
        "Variant switch lost zoom or source identity",
      );
      closeOrderReview();
      window.aiTest = { order, row };
      return {
        sourcePublished: true,
        aiPublished: true,
        independentVersionsAndApprovals: true,
        aiEditAndHistory: true,
        finalProjectRoundtrip: true,
        persistentFolderRoundtrip: true,
        cachedReuseWithoutBridge: true,
        comparisonZoom: true,
        sourceVersion: row.result.files[0].split("/")[1],
        aiVersion: ai.result.files[0].split("/")[1],
      };
    }, provider);
    assert.equal(calls, 1, "Cache reuse/edits triggered another paid request");
    assert.deepEqual(errors, []);
    await p.evaluate(() => {
      openOrderPreparation();
      renderOrderPreparation();
      selectOrderDashboardEntry(orderDashboard.entries[0]);
    });
    await p.screenshot({
      path: path.join(out, "automation-mock.png"),
      fullPage: true,
    });
    // The remote service fails, but an already completed source stays published.
    p.once("dialog", (d) => d.accept());
    const failure = await p.evaluate(async () => {
      const { order, row } = aiTest,
        previous = JSON.stringify(row.result);
      row.settings.aiAttempt = 1;
      order.dirty = true;
      globalThis.PBN_AI_BRIDGE = undefined;
      await generateOrderPhoto(order, OrderFolders.variantRow(row, "ai"));
      return {
        sourcePreserved: previous === JSON.stringify(row.result),
        message: $("orders-message").textContent,
      };
    });
    assert(failure.sourcePreserved);
    assert.match(failure.message, /łącznik|Uruchom/);
    assert.equal(calls, 1);
    // A late or canceled response must never publish a preparation for a new frame.
    async function race(kind) {
      let release, started;
      const seen = new Promise((resolve) => (started = resolve));
      await p.route("**/api/prepare", async (route) => {
        started();
        await new Promise(
          (resolve) =>
            (release = async () => {
              try {
                await route.fulfill({
                  status: 200,
                  contentType: "application/json",
                  body: "{}",
                });
              } catch (_) {}
              resolve();
            }),
        );
      });
      const pending = p.evaluate(
        async ({ connection, kind }) => {
          globalThis.PBN_AI_BRIDGE = connection;
          const { order, row } = aiTest;
          row.crop.view.x = 0.5;
          row.settings.aiAttempt = kind === "late" ? 2 : 3;
          const before = JSON.stringify(row.aiPreparation);
          let error = "";
          try {
            await prepareOrderAI(
              order,
              OrderFolders.variantRow(row, "ai"),
              operation,
            );
          } catch (e) {
            error = e.message;
          }
          return {
            unchanged: before === JSON.stringify(row.aiPreparation),
            error,
          };
        },
        { connection: { url: bridge.origin, token: bridge.token }, kind },
      );
      await seen;
      if (kind === "late")
        await p.evaluate(() => (aiTest.row.crop.view.x = 0.4));
      else await p.evaluate(() => cancelOperation());
      await release();
      const value = await pending;
      await p.unroute("**/api/prepare");
      assert(value.unchanged);
      assert(value.error);
      return value;
    }
    const late = await race("late");
    assert.match(late.error, /zmieniły/);
    const cancelled = await race("cancel");
    fs.writeFileSync(
      path.join(out, "results.json"),
      JSON.stringify(
        {
          scope:
            "Synthetic image; mocked paid API and model loading; real loopback HTTP, browser filesystem, analysis, generator, QA, exports, project/editor and review.",
          provider,
          realPaidCalls: 0,
          mockCalls: calls,
          ...result,
          failure,
          lateResponse: late,
          cancelledResponse: cancelled,
        },
        null,
        2,
      ),
    );
    console.log(
      `PASS ${provider} AI variants: real browser/OPFS/HTTP/PBN/export/AI-edit/approval/cache/reopen/compare; mocked API, no remote calls.`,
    );
  } finally {
    await browser.close();
    await bridge.close();
  }
}
(async () => {
  await run("openai");
  await run("cloudflare");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
