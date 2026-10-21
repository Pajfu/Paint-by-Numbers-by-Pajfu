// The exact bundled application runs in its own document/realm. An in-memory
// preferences store prevents startup or palette writes affecting the operator.
let orderVisionRuntime = null;
const orderDetectorPool = createDetectorPool(async (kind) => {
  if (!orderVisionRuntime)
    orderVisionRuntime = (async () => {
      const ns = await import(MPC.lib),
        m = ns.FilesetResolver ? ns : ns.default;
      if (!m?.FilesetResolver || !m.FaceLandmarker || !m.ObjectDetector)
        throw Error("Nieprawidłowy moduł detekcji.");
      return { m, files: await m.FilesetResolver.forVisionTasks(MPC.wasm) };
    })().catch((error) => {
      orderVisionRuntime = null;
      throw error;
    });
  const { m, files } = await orderVisionRuntime;
  return (
    kind === "animal" ? m.ObjectDetector : m.FaceLandmarker
  ).createFromOptions(files, detectorOptions(kind, MPC));
});
function isolatedOrderDocument() {
  const source = [...document.scripts].find((s) =>
      s.textContent.includes("// Source: app/setup.js"),
    ).textContent,
    prefix = `window.PBN_ORDER_RUNNER=true;const localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};const sessionStorage=localStorage;\n`;
  return APP_TEMPLATE.replace(
    "<!-- APP_SCRIPTS -->",
    () =>
      "<script>" +
      (source.startsWith(prefix) ? source : prefix + source).replace(
        /<\/script/gi,
        "<\\/script",
      ) +
      "</script>",
  );
}
async function createOrderRunner(check) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;pointer-events:none";
  const ready = new Promise((resolve, reject) => {
    frame.onload = () => {
      try {
        check();
        if (!frame.contentWindow.pbnOrderRunner)
          throw Error("Nie udało się uruchomić generatora zamówienia.");
        resolve(frame.contentWindow.pbnOrderRunner);
      } catch (e) {
        reject(e);
      }
    };
  });
  frame.srcdoc = isolatedOrderDocument();
  document.body.append(frame);
  try {
    const api = await ready;
    return {
      api,
      dispose: () => {
        api.cancel();
        frame.remove();
      },
    };
  } catch (e) {
    frame.remove();
    throw e;
  }
}
if (window.PBN_ORDER_RUNNER) {
  let started = false,
    cancelled = false;
  window.pbnOrderRunner = {
    cancel() {
      cancelled = true;
      cancelOperation();
      for (const w of [...idleWorkers.values()]) discardWorker(w);
    },
    async run(input, emit, progress, resources = {}) {
      if (started) throw Error("Generator pozycji został już wykorzystany.");
      started = true;
      globalThis.PBN_ORDER_FIT_WORKERS = Number.isInteger(resources.fitWorkers)
        ? Math.max(1, Math.min(4, resources.fitWorkers))
        : 4;
      globalThis.PBN_ORDER_DETECTORS = resources.detectors || null;
      const startedAt = performance.now(),
        check = () => {
          if (cancelled) throw Error("Anulowano generowanie zamówienia.");
        },
        oldMessage = msg;
      msg = (text) => {
        oldMessage(text);
        if (!cancelled) progress(text);
      };
      check();
      if (resources.palette) {
        const selected = resources.palette;
        lists = [
          {
            id: String(selected.id),
            n: PaletteLibrary.name(selected.n),
            p: PaletteLibrary.colors(selected.p).map((p) => ({
              ...p,
              l: lab(...p.c),
            })),
          },
        ];
        if (!lists[0].p.some((p) => p.on))
          throw Error("Wybrana paleta nie ma włączonych kolorów.");
        li = 0;
        pal = lists[0].p;
        $("free").checked = false;
        rls();
        rp();
      }
      if (!OrderFolders.cropCurrent({ ...input, crop: input.crop }))
        throw Error("Nieaktualny kadr.");
      const url = URL.createObjectURL(input.file);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        orig = orig0 = image;
      } finally {
        URL.revokeObjectURL(url);
      }
      check();
      const c = input.crop;
      if (
        orig.naturalWidth !== c.sourceWidth ||
        orig.naturalHeight !== c.sourceHeight
      )
        throw Error("Wymiary zdjęcia nie pasują do zatwierdzonego kadru.");
      $("size").value = input.settings.size;
      $("land").checked = c.landscape;
      $("production-profile").value = input.settings.profile;
      $("production-profile").onchange();
      $("dt").value = String(input.settings.difficulty);
      $("ang").value = c.transform.angle;
      $("bg").value = c.background;
      rot = c.transform.rot;
      fx = +c.transform.flipX;
      fy = +c.transform.flipY;
      crop = structuredClone(c.view);
      tf(true);
      if (input.variant === "ai") {
        const preparedURL = URL.createObjectURL(input.preparedFile);
        try {
          const prepared = new Image();
          prepared.src = preparedURL;
          await prepared.decode();
          orig = prepared;
          img = prepared;
          rot = fx = fy = 0;
          $("ang").value = "0";
          crop = { x: 0.5, y: 0.5, z: 1 };
        } finally {
          URL.revokeObjectURL(preparedURL);
        }
        check();
      }
      recommendationOrientationManual = true;
      workflowView.cropKey = workflowFrameKey();
      const acceptedFrame = crKey();
      await exclusive(suggestSettings);
      check();
      if (!sugCache.v || crKey() !== acceptedFrame)
        throw Error("Analiza nie zakończyła się poprawnie lub zmieniła kadr.");
      await exclusive(gen);
      check();
      if (!R || crKey() !== acceptedFrame || R.frameKey !== workflowFrameKey())
        throw Error(
          "Generowanie nie zakończyło się poprawnie: " + $("st").textContent,
        );
      let exportQueueWaitMs = 0;
      const exportResult = () =>
        exportOrderResult(input, emit, {
          check,
          startedAt,
          analysis: sugCache.v.timing,
          exportQueueWaitMs,
        });
      if (resources.withExport) {
        msg("Oczekiwanie na zapis plików wyniku…");
        const queued = performance.now();
        return await resources.withExport(() => {
          exportQueueWaitMs = performance.now() - queued;
          return exportResult();
        }, check);
      }
      return await exportResult();
    },
  };
}
