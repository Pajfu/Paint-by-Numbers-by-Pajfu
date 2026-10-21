// The optional bridge is injected only when HTML is served from loopback.
// Neither credentials nor a configurable remote API URL are stored here.
const orderAI = { status: null };
async function aiBridgeRequest(route, body, signal) {
  const bridge = globalThis.PBN_AI_BRIDGE;
  if (
    !bridge ||
    location.origin !== bridge.url ||
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(bridge.url)
  )
    throw Error(
      "Uruchom Uruchom-AI.cmd i otwórz wskazany lokalny adres. Zwykły HTML działa bez API.",
    );
  const response = await fetch(bridge.url + route, {
    method: body ? "POST" : "GET",
    headers: {
      "X-PBN-Token": bridge.token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.error || "Nie udało się połączyć z łącznikiem AI.");
  orderAI.status = {
    configured: result.configured,
    calls: result.calls,
    maxCalls: result.maxCalls,
  };
  return result;
}
function showAIStatus(message) {
  $("orders-ai-status").textContent = message;
}
async function checkOrderAI() {
  try {
    const s = await aiBridgeRequest("/api/status");
    showAIStatus(
      (s.configured
        ? "Łącznik działa, klucz podany — dostęp do modelu wymaga próby API"
        : "Brak klucza API w łączniku") +
        ` · Próby tej sesji: ${s.calls}/${s.maxCalls}.`,
    );
    $("orders-ai-budget").value = s.maxCalls;
  } catch (e) {
    showAIStatus(e.message);
  }
}
$("orders-ai-check").onclick = checkOrderAI;
$("orders-ai-budget-save").onclick = async () => {
  try {
    if (operationBusy || orderPreparation.busy) return;
    await aiBridgeRequest("/api/budget", {
      maxCalls: +$("orders-ai-budget").value,
    });
    await checkOrderAI();
  } catch (e) {
    showAIStatus(e.message);
  }
};
try {
  $("orders-ai-estimate").value = localStorage.getItem("pbn-ai-estimate") || "";
} catch (_) {}
$("orders-ai-estimate").onchange = () => {
  const n = +$("orders-ai-estimate").value;
  if (Number.isFinite(n) && n >= 0 && n <= 100)
    try {
      localStorage.setItem("pbn-ai-estimate", String(n));
    } catch (_) {}
};
function orderAIQueueEstimate(entries) {
  const count = entries.filter((e) => e.row.variant === "ai").length,
    estimate = +$("orders-ai-estimate").value;
  return count
    ? `Warianty AI: ${count}. Istniejące przygotowane obrazy będą użyte ponownie. Maksymalnie ${count} nowych prób; ` +
        (estimate > 0
          ? `orientacyjnie do ${(count * estimate).toFixed(2)} USD według wpisanej stawki (nie jest to gwarancja ceny).`
          : "koszt zależy od modelu i aktualnego cennika API.")
    : "Bez nowych wywołań API.";
}
async function prepareOrderAI(order, variant, token, progress = () => {}) {
  const row = OrderFolders.sourceRow(variant),
    controller = new AbortController(),
    check = () => checkOperation(token),
    cancel = () => controller.abort(),
    recipeText = OrderFolders.aiIdentity(row),
    recipeHash = await projectDigest(recipeText);
  check();
  const current = async () => {
    check();
    if (
      OrderFolders.aiIdentity(row) !== recipeText ||
      (await OrderFolders.digest(await row.fileHandle.getFile())) !==
        row.source.sha256
    )
      throw Error(
        "Zdjęcie, kadr lub ustawienia AI zmieniły się. Nie użyto spóźnionego wyniku.",
      );
    check();
  };
  const read = async (p) => {
    let dir = order.handle;
    const parts = p.split("/");
    for (const part of parts.slice(0, -1))
      dir = await dir.getDirectoryHandle(part);
    return (await dir.getFileHandle(parts.at(-1))).getFile();
  };
  await current();
  if (row.aiPreparation?.recipeHash === recipeHash) {
    OrderFolders.validateAIPreparation(row.aiPreparation);
    const p = row.aiPreparation;
    if (
      (await OrderFolders.digest(await read(p.path))) !== p.sha256 ||
      (await OrderFolders.digest(await read(p.inputPath))) !== p.inputSha256
    )
      throw Error(
        "Zapisane przygotowanie AI jest uszkodzone. Sprawdź pliki lub wybierz nową próbę AI.",
      );
    progress(
      "AI: używam wcześniej zapisanego obrazu — bez opłaty za nowe żądanie.",
    );
    return p;
  }
  cancellationListeners.add(cancel);
  let source, transformed, canvas;
  try {
    const bridgeStatus = await aiBridgeRequest(
      "/api/status",
      null,
      controller.signal,
    );
    if (bridgeStatus.revision !== AIRecipe.revision)
      throw Error(
        "Łącznik ma inną wersję przygotowania AI. Uruchom aktualny łącznik.",
      );
    progress("AI: przygotowanie zatwierdzonego kadru…");
    const url = URL.createObjectURL(await row.fileHandle.getFile());
    try {
      source = new Image();
      source.src = url;
      await source.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    await current();
    const c = row.crop,
      [w, h] = dm(row.settings.size, c.landscape),
      [width, height] = AIRecipe.dimensions(w, h);
    transformed = transformCropImage(source, c.transform);
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = c.background;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(
      transformed,
      ...cropRectangle(transformed.width, transformed.height, w, h, c.view),
      0,
      0,
      width,
      height,
    );
    const input = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!input) throw Error("Nie udało się przygotować kadru AI.");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(input);
    });
    await current();
    progress(
      "AI: przygotowanie zdjęcia przez OpenAI — oczekiwanie na odpowiedź…",
    );
    const response = await aiBridgeRequest(
      "/api/prepare",
      {
        image: data,
        width,
        height,
        ...AIRecipe.options(OrderFolders.aiOptions(row.settings)),
      },
      controller.signal,
    );
    await current();
    if (
      typeof response.image !== "string" ||
      !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(response.image) ||
      response.width !== width ||
      response.height !== height ||
      response.revision !== AIRecipe.revision ||
      response.model !==
        AIRecipe.options(OrderFolders.aiOptions(row.settings)).model ||
      response.quality !==
        AIRecipe.options(OrderFolders.aiOptions(row.settings)).quality ||
      response.attempt !== (row.settings.aiAttempt || 0)
    )
      throw Error("Łącznik zwrócił nieprawidłowy obraz.");
    const bytes = Uint8Array.from(atob(response.image.split(",")[1]), (c) =>
        c.charCodeAt(0),
      ),
      prepared = new Blob([bytes], { type: "image/png" });
    if ((await OrderFolders.digest(prepared)) !== response.sha256)
      throw Error("Nieprawidłowa suma przygotowanego zdjęcia.");
    const preparedURL = URL.createObjectURL(prepared);
    try {
      const image = new Image();
      image.src = preparedURL;
      await image.decode();
      if (image.naturalWidth !== width || image.naturalHeight !== height)
        throw Error("Nieprawidłowe wymiary wyniku AI.");
    } finally {
      URL.revokeObjectURL(preparedURL);
    }
    const record = {
      version: 1,
      recipeHash,
      sha256: response.sha256,
      inputSha256: await OrderFolders.digest(input),
      path: `.pbn-ai/${recipeHash}/prepared.png`,
      inputPath: `.pbn-ai/${recipeHash}/input.png`,
      createdAt: response.createdAt,
      model: response.model,
      quality: response.quality,
      attempt: response.attempt,
      revision: AIRecipe.revision,
      width,
      height,
      elapsedMs: response.elapsedMs,
      usage: response.usage,
      requestId: response.requestId,
      prompt: AIRecipe.prompt,
    };
    OrderFolders.validateAIPreparation(record);
    await withOrderOutputLock(order, async () => {
      await current();
      const dir = await (
        await order.handle.getDirectoryHandle(".pbn-ai", { create: true })
      ).getDirectoryHandle(recipeHash, { create: true });
      for (const [name, blob] of [
        ["input.png", input],
        ["prepared.png", prepared],
        [
          "metadata.json",
          new Blob([JSON.stringify(record, null, 2)], {
            type: "application/json",
          }),
        ],
      ]) {
        try {
          const f = await (await dir.getFileHandle(name)).getFile();
          if (
            f.size &&
            (await OrderFolders.digest(f)) !== (await OrderFolders.digest(blob))
          )
            throw Error(
              "Istniejące przygotowanie AI jest inne. Zachowano je bez nadpisania.",
            );
          if (f.size) continue;
        } catch (e) {
          if (e.name !== "NotFoundError") throw e;
        }
        const stream = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable({ mode: "exclusive" });
        try {
          await stream.write(blob);
          await current();
          await stream.close();
        } catch (e) {
          await stream.abort();
          throw e;
        }
      }
      const previous = row.aiPreparation;
      row.aiPreparation = record;
      try {
        await OrderFolders.save(order, {
          onlyRow: row,
          check,
          beforeCommit: current,
        });
      } catch (e) {
        row.aiPreparation = previous;
        throw e;
      }
    });
    progress("AI: zdjęcie zapisane. Rozpoczynanie analizy PBN…");
    return record;
  } finally {
    cancellationListeners.delete(cancel);
    if (canvas) canvas.width = canvas.height = 1;
    if (transformed) transformed.width = transformed.height = 1;
  }
}
