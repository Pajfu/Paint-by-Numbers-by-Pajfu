// Shared exact exports for generated and manually edited orders.
// Each publication owns an immutable rendering session, validated once.
async function exportOrderResult(
  input,
  emit,
  {
    check = () => {},
    startedAt = performance.now(),
    analysis = null,
    edited = false,
    regenerated = false,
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
  {
    const session = createExportSession(R),
      ready = !!session,
      status = ready ? "generated" : "review",
      exportStart = performance.now();
    await emit(
      "oryginal." + input.name.split(".").at(-1).toLowerCase(),
      input.file,
    );
    check();
    if (input.variant === "ai") {
      await emit("zrodlo-ai.png", input.preparedFile);
      await emit("wejscie-ai.png", input.aiInputFile);
    }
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
      ...(input.variant === "ai" ? { variant: "ai" } : {}),
      publicationId: input.outputVersion,
    });
    await emit("projekt.pbn", projectBlob(project));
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
          new Blob([session.svg(fill, labels)], { type: "image/svg+xml" }),
        );
      }
      // Same PNG renderer, size limit and DPI as manual export; the private
      // session cannot be changed by live edits between asynchronous writes.
      for (const [mode, name] of [
        ["done", "ukonczony"],
        ["pnt", "ponumerowany"],
        ["pntpal", "ponumerowany-paleta"],
        ["tpl", "szablon"],
      ]) {
        check();
        const download = await session.png(mode, +$("dpi").value);
        check();
        await emit(name + ".png", download);
      }
      await emit("paleta.png", await png(sheet(R)));
    }
    check();
    const timings = {
      scope: edited
        ? regenerated
          ? "Od rozpoczęcia zapisu ponownie wygenerowanego podglądu do raportu, z finalizacją i eksportami; czas wcześniejszej generacji osobno w generation, bez końcowego commit metadanych."
          : "Od rozpoczęcia zapisu poprawek do raportu, z finalizacją i eksportami; bez końcowego commit metadanych."
        : "Od wczytania zdjęcia do przygotowania raportu, z zapisami eksportów; bez końcowej publikacji metadanych.",
      analysis,
      mode: edited
        ? regenerated
          ? "editor-regeneration"
          : "manual-edit"
        : "generation",
      finalizationMs,
      exportQueueWaitMs,
      previousGeneration:
        edited && !regenerated ? R.generationTiming : undefined,
      generation: edited && !regenerated ? null : R.generationTiming,
      coreStages: edited && !regenerated ? undefined : R.stats?.stageTimings,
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
        ...(input.variant === "ai"
          ? { variant: "ai", aiPreparation: input.aiPreparation }
          : {}),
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
          numberedPaletteDpi: pngExportDpi("pntpal", +$("dpi").value),
          excludedColors: [...excl].sort(),
          minFontPt: R.minFontPt,
          brushMm: R.brushMm,
        },
        timings,
        quality: R.quality,
        paintability: R.paintabilityDiagnostic,
        semanticWarnings: R.semanticWarnings,
        semanticQA: R.semanticQA,
        sourceChangeBudget: PBN.sourceLedger(R, { reportOnly: true }).report(),
        unresolved: R.labels.filter((l) => l.unresolved),
        fields: R.a.n,
        contourTimings: R.adaptiveState?.report.timings,
      }),
    );
    check();
    return {
      status,
      timings,
      attribution,
      paletteFingerprint: PaletteLibrary.fingerprint(lists[li].p),
    };
  }
}
