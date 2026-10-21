// Loopback-only connector. API credentials never enter the application bundle,
// browser storage, project files, logs or order metadata. No automatic retries.
const http = require("node:http"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  sharp = require("sharp"),
  recipe = require("../src/automation/ai-recipe.js");
const digest = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");
async function bounded(stream, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > max) throw Error("Przekroczono limit rozmiaru danych AI.");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
const numericUsage = (v, depth = 0) => {
  if (depth > 3 || !v || typeof v !== "object" || Array.isArray(v)) return null;
  return Object.fromEntries(
    Object.entries(v)
      .slice(0, 30)
      .flatMap(([k, n]) =>
        /^[a-z_]{1,60}$/.test(k) &&
        ((Number.isFinite(n) && n >= 0) || (n && typeof n === "object"))
          ? [[k, typeof n === "number" ? n : numericUsage(n, depth + 1)]]
          : [],
      ),
  );
};
async function createAIBridge({
  root = path.resolve(__dirname, ".."),
  cacheDir = path.join(root, ".pbn-local/ai-cache"),
  apiKey = process.env.OPENAI_API_KEY,
  cloudflareToken = process.env.CLOUDFLARE_API_TOKEN,
  cloudflareAccountId = process.env.CLOUDFLARE_ACCOUNT_ID,
  fetchImpl = fetch,
  maxCalls = 5,
  port = 43127,
} = {}) {
  if (!Number.isInteger(maxCalls) || maxCalls < 1 || maxCalls > 100)
    throw Error("Limit wywołań musi wynosić 1–100.");
  const token = crypto.randomBytes(32).toString("hex"),
    active = new Map();
  let calls = 0,
    origin;
  const cloudflareReady =
    !!cloudflareToken && /^[a-f0-9]{32}$/i.test(cloudflareAccountId || "");
  const status = () => ({
    configured: !!apiKey || cloudflareReady,
    providers: {
      openai: { configured: !!apiKey },
      cloudflare: { configured: cloudflareReady },
    },
    calls,
    maxCalls,
    models: recipe.models,
    revision: recipe.revision,
  });
  async function requestImage(opts, clean, width, height) {
    const isCF = opts.provider === "cloudflare";
    let body, headers, url;
    if (isCF) {
      url = `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}/ai/run/${opts.model}`;
      body = new FormData();
      body.set("prompt", recipe.prompt);
      body.set("width", String(width));
      body.set("height", String(height));
      body.set(
        "input_image_0",
        new Blob([clean], { type: "image/png" }),
        "crop.png",
      );
      headers = { Authorization: "Bearer " + cloudflareToken };
    } else {
      url = "https://api.openai.com/v1/images/edits";
      headers = {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      };
      body = JSON.stringify({
        model: opts.model,
        quality: opts.quality,
        size: width + "x" + height,
        n: 1,
        output_format: "png",
        background: "opaque",
        prompt: recipe.prompt,
        images: [
          { image_url: "data:image/png;base64," + clean.toString("base64") },
        ],
      });
    }
    const response = await fetchImpl(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(240000),
    });
    if (!response.ok)
      throw Error(
        response.status === 401 || response.status === 403
          ? "Dostawca odrzucił klucz API lub uprawnienia konta."
          : response.status === 429
            ? "API zgłosiło limit wywołań lub środków. Nie ponowiono żądania."
            : "API nie ukończyło edycji (HTTP " +
              response.status +
              "). Nie ponowiono żądania.",
      );
    const data = JSON.parse(
      (await bounded(response.body, 60 * 1024 * 1024)).toString("utf8"),
    );
    if (isCF && data.success !== true)
      throw Error(
        "Cloudflare nie potwierdził wygenerowania obrazu. Nie ponowiono żądania.",
      );
    const b64 = isCF ? data.result?.image : data.data?.[0]?.b64_json;
    if (
      typeof b64 !== "string" ||
      !b64.length ||
      b64.length > 45e6 ||
      !/^[A-Za-z0-9+/=]+$/.test(b64)
    )
      throw Error("API nie zwróciło poprawnego obrazu.");
    return {
      raw: Buffer.from(b64, "base64"),
      usage: numericUsage(data.usage),
      requestId: (response.headers.get(isCF ? "cf-ray" : "x-request-id") || "")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .slice(0, 200),
    };
  }
  const put = async (key, value) => {
    await fs.mkdir(cacheDir, { recursive: true });
    const file = path.join(cacheDir, key + ".json"),
      temp = file + "." + crypto.randomUUID() + ".tmp";
    await fs.writeFile(temp, JSON.stringify(value));
    await fs.rename(temp, file);
  };
  async function prepare(body) {
    const opts = recipe.options(body),
      { width, height } = body,
      isCF = opts.provider === "cloudflare",
      [inputWidth, inputHeight] = recipe.inputDimensions(width, height, opts);
    if (
      ![width, height].every(
        (n) => Number.isInteger(n) && n >= 16 && n <= 1536 && n % 16 === 0,
      ) ||
      Math.max(width / height, height / width) > 3
    )
      throw Error("Nieprawidłowe wymiary przygotowanego kadru.");
    if (isCF && Math.min(width, height) < 256)
      throw Error(
        "Cloudflare wymaga co najmniej 256 px na każdym boku wyniku.",
      );
    if (
      typeof body.image !== "string" ||
      body.image.length > 20e6 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.image)
    )
      throw Error("Wymagany jest kadr PNG.");
    const input = Buffer.from(body.image.split(",")[1], "base64"),
      info = await sharp(input, { limitInputPixels: 1536 * 1536 }).metadata();
    if (
      info.format !== "png" ||
      info.width !== inputWidth ||
      info.height !== inputHeight
    )
      throw Error("Wymiary kadru nie odpowiadają plikowi PNG.");
    const clean = await sharp(input).png().toBuffer(),
      key = digest(
        JSON.stringify([opts, width, height, recipe.prompt, digest(clean)]),
      );
    const cached = async () => {
      try {
        const c = JSON.parse(
          await fs.readFile(path.join(cacheDir, key + ".json"), "utf8"),
        );
        if (c.state !== "ready") {
          if (active.has(key)) return active.get(key);
          throw Error(
            "Poprzednia próba tego kadru nie ma potwierdzonego wyniku. Nie ponowiono płatnego żądania. Użyj świadomie „Nowa próba AI” w ustawieniach.",
          );
        }
        let bytes;
        try {
          bytes = await fs.readFile(path.join(cacheDir, key + ".png"));
        } catch (_) {
          throw Error(
            "Brak zapisanego obrazu AI. Nie ponowiono płatnego żądania.",
          );
        }
        if (digest(bytes) !== c.sha256)
          throw Error("Uszkodzony zapis AI; zachowano go do sprawdzenia.");
        return {
          ...c,
          image: "data:image/png;base64," + bytes.toString("base64"),
          cached: true,
          ...status(),
        };
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
    };
    if (active.has(key)) return active.get(key);
    const previous = await cached();
    if (previous) return previous;
    // No await between the second in-flight check and ownership publication.
    if (active.has(key)) return active.get(key);
    const work = (async () => {
      if (isCF ? !cloudflareReady : !apiKey)
        throw Error(
          isCF
            ? "Brak tokena Cloudflare lub poprawnego Account ID w lokalnym łączniku. Źródłowy wariant działa bez klucza."
            : "Brak klucza API OpenAI w lokalnym łączniku. Źródłowy wariant działa bez klucza.",
        );
      if (calls >= maxCalls)
        throw Error("Osiągnięto limit wywołań tej sesji łącznika.");
      calls++;
      const started = Date.now();
      await put(key, {
        state: "started",
        key,
        startedAt: new Date(started).toISOString(),
      });
      try {
        const { raw, usage, requestId } = await requestImage(
            opts,
            clean,
            width,
            height,
          ),
          meta = await sharp(raw, { limitInputPixels: 16e6 }).metadata();
        if (
          !meta.width ||
          !meta.height ||
          Math.abs(meta.width / meta.height / (width / height) - 1) > 0.01
        )
          throw Error(
            "AI zmieniło proporcje obrazu. Wynik nie został użyty do generowania PBN.",
          );
        // Fit without distortion. Requested dimensions are fixed and known.
        const image = await sharp(raw)
          .resize(width, height, { fit: "contain", background: "#ffffff" })
          .png()
          .toBuffer();
        const result = {
          state: "ready",
          key,
          sha256: digest(image),
          ...opts,
          width,
          height,
          elapsedMs: Date.now() - started,
          createdAt: new Date().toISOString(),
          inputWidth,
          inputHeight,
          usage,
          requestId,
        };
        await fs.writeFile(path.join(cacheDir, key + ".png"), image);
        await put(key, result);
        return {
          ...result,
          image: "data:image/png;base64," + image.toString("base64"),
          cached: false,
          ...status(),
        };
      } catch (e) {
        await put(key, {
          state: "uncertain",
          key,
          failedAt: new Date().toISOString(),
        });
        e.jobKey = key;
        throw e;
      }
    })();
    active.set(key, work);
    try {
      return await work;
    } finally {
      active.delete(key);
    }
  }
  const server = http.createServer(async (req, res) => {
    const send = (code, value) => {
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.headers.host !== new URL(origin).host)
        return send(403, { error: "Nieprawidłowy host." });
      if (req.url === "/" && req.method === "GET") {
        const html = await fs.readFile(
          path.join(root, "malowanie-po-numerach.html"),
          "utf8",
        );
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
        });
        res.end(
          html.replace(
            "<head>",
            "<head><script>globalThis.PBN_AI_BRIDGE=" +
              JSON.stringify({ url: origin, token }) +
              ";</script>",
          ),
        );
        return;
      }
      if (
        req.headers["x-pbn-token"] !== token ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return send(403, { error: "Otwórz aplikację z lokalnego łącznika." });
      if (req.url === "/api/status" && req.method === "GET")
        return send(200, status());
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        return send(403, { error: "Niedozwolone żądanie." });
      const body = JSON.parse(
        (await bounded(req, 22 * 1024 * 1024)).toString("utf8"),
      );
      if (req.url === "/api/budget") {
        if (
          !Number.isInteger(body.maxCalls) ||
          body.maxCalls < 1 ||
          body.maxCalls > 100
        )
          throw Error("Limit wywołań musi wynosić 1–100.");
        maxCalls = body.maxCalls;
        return send(200, status());
      }
      if (req.url === "/api/prepare") return send(200, await prepare(body));
      send(404, { error: "Nieznana operacja." });
    } catch (e) {
      send(400, {
        error:
          e.name === "TimeoutError"
            ? "API przekroczyło czas oczekiwania. Stan płatnego żądania jest niepewny; brak automatycznego ponowienia."
            : [apiKey, cloudflareToken, cloudflareAccountId]
                .filter(Boolean)
                .reduce(
                  (message, secret) => message.split(secret).join("[redacted]"),
                  String(e.message),
                )
                .slice(0, 400),
        ...(e.jobKey ? { key: e.jobKey } : {}),
      });
    }
  });
  server.requestTimeout = 300000;
  server.headersTimeout = 15000;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  origin = "http://127.0.0.1:" + server.address().port;
  return {
    server,
    origin,
    token,
    status,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeIdleConnections();
      }),
  };
}
module.exports = { createAIBridge };
if (require.main === module)
  createAIBridge()
    .then((bridge) => {
      if (process.argv.includes("--open") && process.platform === "win32")
        require("node:child_process").execFile(
          "rundll32.exe",
          ["url.dll,FileProtocolHandler", bridge.origin],
          { windowsHide: true },
          () => {},
        );
      console.log(
        "Otwórz aplikację: " +
          bridge.origin +
          "\n" +
          (bridge.status().configured
            ? "Klucz API skonfigurowany. Limit: 5 prób; zmienisz go w ustawieniach aplikacji."
            : "Brak danych API OpenAI/Cloudflare. Zwykłe generowanie i istniejące zapisane obrazy pozostają dostępne.") +
          "\nZatrzymanie: Ctrl+C. Klucz nie jest zapisywany na dysku.",
      );
    })
    .catch((e) => {
      console.error(
        e.code === "EADDRINUSE"
          ? "Łącznik jest już uruchomiony na porcie 43127."
          : "Nie udało się uruchomić łącznika: " + e.message,
      );
      process.exitCode = 1;
    });
