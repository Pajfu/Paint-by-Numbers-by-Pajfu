// The exact bundled application runs in its own document/realm. An in-memory
// preferences store prevents startup or palette writes affecting the operator.
function isolatedOrderDocument() {
  const source = [...document.scripts].find((s) =>
      s.textContent.includes("// Source: app/setup.js"),
    ).textContent,
    prefix = `window.PBN_ORDER_RUNNER=true;const localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};const sessionStorage=localStorage;\n`;
  return APP_TEMPLATE.replace(
    "<!-- APP_SCRIPTS -->",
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
    async run(input, emit, progress) {
      if (started) throw Error("Generator pozycji został już wykorzystany.");
      started = true;
      const startedAt = performance.now(),
        check = () => {
          if (cancelled) throw Error("Anulowano generowanie zamówienia.");
        },
        oldMessage = msg;
      msg = (text) => {
        oldMessage(text);
        if (!cancelled) progress(text);
      };
      const png = async (canvas) => {
        try {
          const blob = await new Promise((resolve) =>
            canvas.toBlob(resolve, "image/png"),
          );
          check();
          if (!blob) throw Error("Nie udało się przygotować PNG.");
          return blob;
        } finally {
          canvas.width = canvas.height = 1;
        }
      };
      const json = (value) =>
        new Blob([JSON.stringify(value, null, 2)], {
          type: "application/json",
        });
      check();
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
      const ready = productionReady(R, true),
        status = ready ? "generated" : "review",
        exportStart = performance.now();
      await emit(
        "oryginal." + input.name.split(".").at(-1).toLowerCase(),
        input.file,
      );
      check();
      await emit(
        "podglad.png",
        await png(paint(R, Math.min(1, 1400 / Math.max(R.W, R.H)), "done")),
      );
      await emit("projekt.pbn", json(projectData()));
      await emit(
        "paleta.json",
        json({
          format: "pbn-palette",
          version: 1,
          colors: R.pal.map((p) => ({
            id: p.id,
            c: p.c,
            name: p.name || "",
            code: p.code || "",
            on: p.on,
          })),
        }),
      );
      if (ready) {
        for (const [name, fill, labels] of [
          ["ukonczony", true, false],
          ["ponumerowany", true, true],
          ["szablon", false, true],
        ]) {
          check();
          await emit(
            name + ".svg",
            new Blob([svgDocument(R, fill, labels)], { type: "image/svg+xml" }),
          );
        }
        // Reuse the real PNG exporter, including fresh QA, size limit and DPI.
        // Its download callback is a synchronous capture, never a browser save.
        let download;
        dl = (blob) => {
          download = blob;
        };
        for (const [mode, name] of [
          ["done", "ukonczony"],
          ["pnt", "ponumerowany"],
          ["tpl", "szablon"],
        ]) {
          check();
          download = null;
          if (!(await writePNG(mode, name)) || !download)
            throw Error("Eksport PNG został zablokowany.");
          check();
          await emit(name + ".png", download);
          download = null;
        }
        await emit("paleta.png", await png(sheet(R)));
      }
      check();
      const timings = {
        scope:
          "Od wczytania zdjęcia do przygotowania raportu, z zapisami eksportów; bez końcowej publikacji metadanych.",
        analysis: sugCache.v.timing,
        generation: R.generationTiming,
        coreStages: R.stats?.stageTimings,
        exportsAndWritesMs: performance.now() - exportStart,
        totalMs: performance.now() - startedAt,
      };
      await emit(
        "raport.json",
        json({
          format: "pbn-order-report",
          version: 1,
          status,
          requested: input.settings,
          effective: {
            difficulty: R.dt,
            colors: +$("nc").value,
            usedColors: R.used.length,
            size: R.size,
            landscape: R.land,
            smoothing: R.smoothing,
            toleranceMm: R.toleranceMm,
            dpi: +$("dpi").value,
            minFontPt: R.minFontPt,
            brushMm: R.brushMm,
          },
          timings,
          quality: R.quality,
          paintability: R.paintabilityDiagnostic,
          semanticWarnings: R.semanticWarnings,
          semanticQA: R.semanticQA,
          sourceChangeBudget: PBN.sourceLedger(R).report(),
          unresolved: R.labels.filter((l) => l.unresolved),
          fields: R.a.n,
          contourTimings: R.adaptiveState?.report.timings,
        }),
      );
      check();
      return { status, timings };
    },
  };
}
