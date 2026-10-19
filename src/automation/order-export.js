// Shared exact exports for generated and manually edited orders.
// Downloads are captured only for this operation and always restored.
async function exportOrderResult(
  input,
  emit,
  {
    check = () => {},
    startedAt = performance.now(),
    analysis = null,
    edited = false,
    finalizationMs = null,
    exportQueueWaitMs = 0,
  } = {},
) {
  const attribution = exportAttribution(R);
  const png = async (canvas) => {
    try {
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      check();
      if (!blob) throw Error("Nie udało się przygotować PNG.");
      return await pngAttribution(blob, attribution);
    } finally {
      canvas.width = canvas.height = 1;
    }
  };
  const json = (value) =>
    new Blob([JSON.stringify(value, null, 2)], {
      type: "application/json",
    });
  const savedDownload = dl;
  try {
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
    const project = projectData();
    project.orderOrigin = copyOrderProjectOrigin({
      version: 1,
      kind: "published",
      orderId: input.orderId,
      photo: input.name,
      publicationId: input.outputVersion,
    });
    await emit("projekt.pbn", json(project));
    await emit(
      "paleta.json",
      json({
        format: "pbn-palette",
        version: 1,
        attribution,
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
      scope: edited
        ? "Od rozpoczęcia zapisu poprawek do raportu, z finalizacją i eksportami; bez końcowego commit metadanych."
        : "Od wczytania zdjęcia do przygotowania raportu, z zapisami eksportów; bez końcowej publikacji metadanych.",
      analysis,
      mode: edited ? "manual-edit" : "generation",
      finalizationMs,
      exportQueueWaitMs,
      previousGeneration: edited ? R.generationTiming : undefined,
      generation: edited ? null : R.generationTiming,
      coreStages: edited ? undefined : R.stats?.stageTimings,
      exportsAndWritesMs: performance.now() - exportStart,
      totalMs: performance.now() - startedAt,
    };
    await emit(
      "raport.json",
      json({
        format: "pbn-order-report",
        version: 1,
        status,
        attribution,
        requested: input.settings,
        provenance: input.provenance,
        effective: {
          difficulty: R.dt,
          colors: +(R.settings?.nc?.value ?? $("nc").value),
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
    return { status, timings, attribution };
  } finally {
    dl = savedDownload;
  }
}
