const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  sharp = require("sharp");
const { createAIBridge } = require("../scripts/ai-bridge.cjs");
const recipe = require("../src/automation/ai-recipe.js");
async function fixture(
  t,
  { key = "secret-test-never-printed", maxCalls = 5, provider } = {},
) {
  await fs.mkdir(path.resolve("benchmark/outputs"), { recursive: true });
  const dir = await fs.mkdtemp(
    path.resolve("benchmark/outputs/ai-bridge-test-"),
  );
  const image = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "#c6a37b" },
  })
    .png()
    .toBuffer();
  let calls = 0,
    requests = [];
  const bridge = await createAIBridge({
    port: 0,
    cacheDir: dir,
    apiKey: key,
    maxCalls,
    fetchImpl: async (url, options) => {
      calls++;
      requests.push({
        url,
        body: JSON.parse(options.body),
        authorization: options.headers.Authorization,
      });
      if (provider) return provider(url, options);
      await new Promise((r) => setTimeout(r, 20));
      return new Response(
        JSON.stringify({
          data: [{ b64_json: image.toString("base64") }],
          usage: {
            input_tokens: 12,
            output_tokens: 25,
            secret: "never copy arbitrary strings",
          },
        }),
        {
          headers: {
            "Content-Type": "application/json",
            "x-request-id": "req_test",
          },
        },
      );
    },
  });
  t.after(() => bridge.close());
  const request = (route, body, headers = {}) =>
    fetch(bridge.origin + route, {
      method: body ? "POST" : "GET",
      headers: {
        Origin: bridge.origin,
        "X-PBN-Token": bridge.token,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const body = {
    image: "data:image/png;base64," + image.toString("base64"),
    width: 32,
    height: 32,
    model: recipe.models[0],
    quality: "high",
  };
  return { bridge, request, body, dir, calls: () => calls, requests };
}
test("Loopback connector exposes no API key and rejects foreign origins, missing capability and unknown hosts", async (t) => {
  const f = await fixture(t),
    html = await (await fetch(f.bridge.origin)).text();
  assert(!html.includes("secret-test-never-printed"));
  assert(html.includes("PBN_AI_BRIDGE"));
  assert.equal((await fetch(f.bridge.origin + "/api/status")).status, 403);
  assert.equal(
    (await f.request("/api/status", null, { Origin: "https://evil.example" }))
      .status,
    403,
  );
  const hostStatus = await new Promise((resolve, reject) => {
    const r = require("node:http").get(
      f.bridge.origin + "/api/status",
      { headers: { Host: "evil.example", "X-PBN-Token": f.bridge.token } },
      (s) => {
        s.resume();
        resolve(s.statusCode);
      },
    );
    r.on("error", reject);
  });
  assert.equal(hostStatus, 403);
  const s = await (await f.request("/api/status")).json();
  assert(s.configured);
  assert.equal(f.calls(), 0);
  assert(!JSON.stringify(s).includes("secret-test"));
});
test("No configured API key makes zero network calls and preserves ordinary application availability", async (t) => {
  const f = await fixture(t, { key: "" });
  const r = await f.request("/api/prepare", f.body);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Brak klucza/);
  assert.equal(f.calls(), 0);
  assert.equal((await fetch(f.bridge.origin)).status, 200);
});
test("Concurrent preparation and cache reuse perform one paid request with the documented JSON image edit schema", async (t) => {
  const f = await fixture(t);
  const responses = await Promise.all([
    f.request("/api/prepare", f.body),
    f.request("/api/prepare", f.body),
  ]);
  const [a, b] = await Promise.all(responses.map((r) => r.json()));
  assert.equal(f.calls(), 1);
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.state, "ready");
  assert.equal(a.usage.secret, undefined);
  assert.equal(f.requests[0].url, "https://api.openai.com/v1/images/edits");
  assert.equal(f.requests[0].body.n, 1);
  assert.equal(f.requests[0].body.size, "32x32");
  assert(
    f.requests[0].body.images[0].image_url.startsWith("data:image/png;base64,"),
  );
  assert(!("input_fidelity" in f.requests[0].body));
  const c = await (await f.request("/api/prepare", f.body)).json();
  assert(c.cached);
  assert.equal(f.calls(), 1);
  const metadata = await fs.readFile(path.join(f.dir, a.key + ".json"), "utf8");
  assert(!metadata.includes("secret-test"));
  assert(!metadata.includes("data:image"));
});
test("Attempt nonce requires an explicit new preparation and session budget never resets through UI updates", async (t) => {
  const f = await fixture(t, { maxCalls: 1 });
  assert.equal((await f.request("/api/prepare", f.body)).status, 200);
  assert.equal(
    (await f.request("/api/prepare", { ...f.body, attempt: 1 })).status,
    400,
  );
  assert.equal(f.calls(), 1);
  await f.request("/api/budget", { maxCalls: 2 });
  assert.equal(
    (await f.request("/api/prepare", { ...f.body, attempt: 1 })).status,
    200,
  );
  assert.equal(f.calls(), 2);
  const s = await (await f.request("/api/status")).json();
  assert.equal(s.calls, 2);
});
test("Uncertain and HTTP-failed attempts never automatically resubmit, including after connector restart", async (t) => {
  const f = await fixture(t, {
    provider: async () => new Response("{}", { status: 429 }),
  });
  assert.equal((await f.request("/api/prepare", f.body)).status, 400);
  assert.equal((await f.request("/api/prepare", f.body)).status, 400);
  assert.equal(f.calls(), 1);
  let calls = 0;
  const other = await createAIBridge({
    port: 0,
    cacheDir: f.dir,
    apiKey: "key",
    fetchImpl: async () => {
      calls++;
      throw Error("should not call");
    },
  });
  t.after(() => other.close());
  const r = await fetch(other.origin + "/api/prepare", {
    method: "POST",
    headers: {
      Origin: other.origin,
      "X-PBN-Token": other.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(f.body),
  });
  assert.equal(r.status, 400);
  assert.equal(calls, 0);
});
test("Missing cached image and malformed inputs cannot trigger extra calls or path traversal", async (t) => {
  const f = await fixture(t);
  const a = await (await f.request("/api/prepare", f.body)).json();
  await fs.unlink(path.join(f.dir, a.key + ".png"));
  assert.equal((await f.request("/api/prepare", f.body)).status, 400);
  assert.equal(f.calls(), 1);
  for (const patch of [
    { model: "other" },
    { width: 35 },
    { attempt: -1 },
    { image: "https://evil.example/input.png" },
    { height: 999999 },
  ])
    assert.equal(
      (await f.request("/api/prepare", { ...f.body, ...patch })).status,
      400,
    );
  assert.equal(f.calls(), 1);
});
test("AI output changing the frame aspect is rejected without publishing a ready cache", async (t) => {
  const wrong = await sharp({
    create: { width: 64, height: 32, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const f = await fixture(t, {
    provider: async () =>
      new Response(
        JSON.stringify({ data: [{ b64_json: wrong.toString("base64") }] }),
      ),
  });
  const r = await f.request("/api/prepare", f.body);
  assert.match((await r.json()).error, /proporcje/);
  assert.equal((await f.request("/api/prepare", f.body)).status, 400);
  assert.equal(f.calls(), 1);
});
test("A canceled local wait retains the eventual paid response for a later request without double billing", async (t) => {
  let begin, release;
  const started = new Promise((r) => (begin = r)),
    gate = new Promise((r) => (release = r));
  const image = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const f = await fixture(t, {
    provider: async () => {
      begin();
      await gate;
      return new Response(
        JSON.stringify({ data: [{ b64_json: image.toString("base64") }] }),
      );
    },
  });
  const controller = new AbortController();
  const pending = fetch(f.bridge.origin + "/api/prepare", {
    method: "POST",
    headers: {
      Origin: f.bridge.origin,
      "X-PBN-Token": f.bridge.token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(f.body),
    signal: controller.signal,
  });
  pending.catch(() => {});
  await started;
  controller.abort();
  await assert.rejects(pending);
  release();
  const r = await (await f.request("/api/prepare", f.body)).json();
  assert.equal(r.state, "ready");
  assert.equal(f.calls(), 1);
});
