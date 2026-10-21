const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  sharp = require("sharp"),
  { createAIBridge } = require("../scripts/ai-bridge.cjs"),
  recipe = require("../src/automation/ai-recipe.js"),
  { createOrderFolders } = require("../src/automation/order-folders.js");

async function fixture(t, config = {}) {
  await fs.mkdir("benchmark/outputs", { recursive: true });
  const cacheDir = await fs.mkdtemp(
      path.resolve("benchmark/outputs/cloudflare-ai-"),
    ),
    requests = [],
    token = "cf-test-secret-not-real",
    account = "ab".repeat(16),
    input = await sharp({
      create: { width: 496, height: 496, channels: 3, background: "#c6a37b" },
    })
      .withMetadata()
      .png()
      .toBuffer(),
    output = await sharp(input).resize(512, 512).png().toBuffer();
  const bridge = await createAIBridge({
    port: 0,
    cacheDir,
    apiKey: "openai-test-not-real",
    cloudflareToken: token,
    cloudflareAccountId: account,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (config.respond) return config.respond(url, options, output);
      return new Response(
        JSON.stringify({
          success: true,
          result: { image: output.toString("base64") },
        }),
        { headers: { "cf-ray": "mock-ray" } },
      );
    },
    ...config.bridge,
  });
  t.after(() => bridge.close());
  const request = (route, body) =>
    fetch(bridge.origin + route, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: bridge.origin,
        "X-PBN-Token": bridge.token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const body = {
    ...recipe.options({ provider: "cloudflare" }),
    width: 512,
    height: 512,
    image: "data:image/png;base64," + input.toString("base64"),
  };
  return { bridge, request, body, cacheDir, requests, token, account, output };
}

test("Cloudflare uses fixed multipart editing endpoint, stripped reference, independent identity and persistent deduplication", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.request("/api/prepare", f.body),
    f.request("/api/prepare", f.body),
  ]);
  for (const r of responses)
    assert.equal(r.status, 200, await r.clone().text());
  const a = await responses[0].json();
  assert.equal(f.requests.length, 1);
  const { url, options } = f.requests[0];
  assert.equal(
    url,
    `https://api.cloudflare.com/client/v4/accounts/${f.account}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
  );
  assert.equal(options.headers.Authorization, "Bearer " + f.token);
  assert.equal(
    options.headers["Content-Type"],
    undefined,
    "fetch must construct the multipart boundary",
  );
  assert(options.body instanceof FormData);
  assert.equal(options.body.get("width"), "512");
  assert.equal(options.body.get("height"), "512");
  assert.equal(options.body.get("prompt"), recipe.prompt);
  assert.equal(options.body.get("quality"), null);
  assert.equal(options.body.get("steps"), null);
  const reference = options.body.get("input_image_0"),
    info = await sharp(Buffer.from(await reference.arrayBuffer())).metadata();
  assert.equal(reference.type, "image/png");
  assert.equal(info.width, 496);
  assert.equal(info.height, 496);
  assert.equal(info.exif, undefined);
  assert.equal(a.provider, "cloudflare");
  assert.equal(a.quality, "fixed");
  assert.equal(a.inputWidth, 496);
  assert.equal(a.width, 512);
  assert.equal(a.requestId, "mock-ray");
  assert((await (await f.request("/api/prepare", f.body)).json()).cached);
  assert.equal(f.requests.length, 1);
  const publicText =
    (await (await fetch(f.bridge.origin)).text()) +
    JSON.stringify(await (await f.request("/api/status")).json());
  const saved = (await fs.readdir(f.cacheDir)).filter((p) =>
    p.endsWith(".json"),
  );
  const all =
    publicText +
    (
      await Promise.all(
        saved.map((p) => fs.readFile(path.join(f.cacheDir, p), "utf8")),
      )
    ).join();
  for (const secret of [f.token, f.account, "openai-test-not-real"])
    assert(!all.includes(secret));
});

test("Cloudflare cannot silently use OpenAI credentials or unvalidated account/model/input geometry", async (t) => {
  const f = await fixture(t, {
    bridge: { cloudflareToken: "", cloudflareAccountId: "invalid/../../" },
  });
  assert.equal((await f.request("/api/prepare", f.body)).status, 400);
  assert.equal(f.requests.length, 0);
  const status = await (await f.request("/api/status")).json();
  assert(status.providers.openai.configured);
  assert(!status.providers.cloudflare.configured);
  const g = await fixture(t);
  for (const patch of [
    { provider: "arbitrary" },
    { model: "https://evil.example" },
    { quality: "high" },
    { width: 16 },
    { height: 17 },
  ])
    assert.equal(
      (await g.request("/api/prepare", { ...g.body, ...patch })).status,
      400,
    );
  assert.equal(g.requests.length, 0);
});

test("Cloudflare quota, malformed success and unsafe upstream errors never retry or fall back to a paid provider", async (t) => {
  for (const response of [
    () => new Response("{}", { status: 429 }),
    () =>
      new Response(
        JSON.stringify({
          success: false,
          errors: [{ message: "upstream secret" }],
        }),
      ),
    () => {
      throw Error(
        "cf-test-secret-not-real openai-test-not-real cf-test-secret-not-real",
      );
    },
  ]) {
    const f = await fixture(t, { respond: response });
    const r = await f.request("/api/prepare", f.body),
      text = await r.text();
    assert.equal(r.status, 400);
    assert(!text.includes(f.token));
    assert(!text.includes("openai-test-not-real"));
    assert.equal((await f.request("/api/prepare", f.body)).status, 400);
    assert.equal(f.requests.length, 1);
    assert(
      f.requests.every((r) => r.url.startsWith("https://api.cloudflare.com/")),
    );
  }
});

test("Cloudflare selection invalidates only AI settings, keeps legacy OpenAI identities, and preserves physical reference proportions", () => {
  const model = createOrderFolders(["45x55"]),
    row = {
      settings: {
        size: "45x55",
        orientation: "landscape",
        profile: "1024",
        difficulty: 3,
      },
    },
    original = model.settingsKey(row.settings),
    ai = model.variantRow(row, "ai"),
    oldKey = model.settingsKey(ai.settings),
    legacyRecipe = JSON.stringify([
      recipe.revision,
      "source",
      "crop",
      {
        model: recipe.models[0],
        quality: "high",
        attempt: 0,
        revision: recipe.revision,
      },
      recipe.prompt,
    ]);
  assert.equal(recipe.identity("source", "crop", {}), legacyRecipe);
  assert.equal(
    recipe.identity("source", "crop", { provider: "openai" }),
    legacyRecipe,
  );
  model.updateSettings(row, "aiProvider", "cloudflare");
  assert.equal(model.settingsKey(row.settings), original);
  assert.notEqual(model.settingsKey(ai.settings), oldKey);
  assert.equal(row.settings.aiQuality, "fixed");
  assert.throws(() => model.updateSettings(row, "aiModel", recipe.models[0]));
  model.updateSettings(row, "aiProvider", "openai");
  assert.equal(model.settingsKey(ai.settings), oldKey);
  for (const [w, h] of [
    [45, 45],
    [45, 55],
    [45, 65],
    [55, 75],
    [65, 65],
    [65, 85],
  ])
    for (const [x, y] of [
      [w, h],
      [h, w],
    ]) {
      const output = recipe.dimensions(x, y),
        input = recipe.inputDimensions(...output, { provider: "cloudflare" });
      assert(Math.max(...input) <= 496);
      assert.equal(input[0] / input[1], x / y);
      assert.deepEqual(recipe.inputDimensions(...output, {}), output);
    }
});
