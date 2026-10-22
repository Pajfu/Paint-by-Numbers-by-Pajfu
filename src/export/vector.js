const xmlEscape = (s) =>
  String(s).replace(
    /[<>&"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c],
  );
function rf(r, preparedFacets = null) {
  const smoothing = r.smoothing === "adaptive" ? "strong" : r.smoothing;
  const initialNumbers =
    !r.numberById && !Object.keys(r.labelOverrides || {}).length;
  r.pal.forEach((p) => {
    p.id = p.id || "paint-" + hex(p.c).slice(1);
    p.l = p.l || lab(...p.c);
  });
  // Only internal synchronous callers may supply a just-built partition.
  r.a = preparedFacets || PBN.facets(r.cm, r.W, r.H, r.pri);
  if (r.fieldBudget)
    r.fieldBudget = {
      ...r.fieldBudget,
      actual: r.a.n,
      exceeded: r.a.n > r.fieldBudget.limit,
    };
  r.a.W = r.W;
  if (!r.numberById) {
    // Allocate short numbers to paints that occur in small, important details.
    // Existing project numbers are never changed by this initial assignment.
    r.numberById = PBN.initialPaintNumbers(r.a, r.pal);
  }
  r.numberById = PBN.stableNumbers(r.pal, r.numberById);
  r.num = {};
  r.pal.forEach((p, i) => (r.num[i] = r.numberById[p.id]));
  r.cnt = new Array(r.pal.length).fill(0);
  for (const c of r.cm) r.cnt[c]++;
  // Split fields can share a paint ID. Their legend entry and coverage stay one.
  const firstById = new Map();
  r.pal.forEach((p, i) => {
    if (!r.cnt[i]) return;
    if (firstById.has(p.id)) {
      r.cnt[firstById.get(p.id)] += r.cnt[i];
      r.cnt[i] = 0;
    } else firstById.set(p.id, i);
  });
  r.used = r.cnt
    .map((_, i) => i)
    .filter((i) => r.cnt[i])
    .sort((a, b) => r.num[a] - r.num[b]);
  r.geometry = PBN.geometry(r.a, r.W, r.H, ((r.toleranceMm || 0) * r.px) / 10, {
    protect: r.protect,
    freezeManualRaw: true,
  });
  const context = document.createElement("canvas").getContext("2d");
  const measure = (text, font) => {
    context.font = font + "px sans-serif";
    const m = context.measureText(text);
    return {
      width: m.width,
      height: Math.max(
        font,
        m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
      ),
    };
  };
  r.labels = PBN.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    measure,
    r.labelOverrides || {},
    r.minFontPt || 6,
  );
  if (initialNumbers) {
    const proposal = PBN.initialLabelNumbers(
      r.a,
      r.geometry,
      r.cm,
      r.pal,
      r.numberById,
      r.px,
      measure,
      r.minFontPt || 6,
      r.labels,
    );
    r.numberById = proposal.numberById;
    r.labels = proposal.labels;
    r.pal.forEach((p, i) => (r.num[i] = r.numberById[p.id]));
    r.used.sort((a, b) => r.num[a] - r.num[b]);
  }
  // Experimental long-run filtering must retain every label already readable
  // in the established strong mode, not just match the unresolved count.
  if (smoothing === "long") {
    const baseline = { ...r, smoothing: "strong" };
    rf(baseline);
    r.geometry = baseline.geometry;
    r.labels = baseline.labels;
  }
  r.smoothingStatus = "off";
  r.smoothingFallbackFields = 0;
  if (PBN.smoothingAmount(smoothing, 1) > 0) {
    const previouslyReadable = new Set(
      r.labels.filter((l) => !l.unresolved).map((l) => l.r),
    );
    const lockedFields = new Set();
    // Raster brush QA is not an exact measurement of displaced vector paths.
    // Keep narrow regions unchanged instead of claiming a new vector-width proof.
    const displacement =
      Math.SQRT2 *
      PBN.smoothingAmount(smoothing, ((r.toleranceMm || 0) * r.px) / 10);
    for (const f of r.a.fields)
      if (
        (2 * r.a.best[f.id] * 10) / r.px <=
        (r.brushMm || 1) + (2 * displacement * 10) / r.px
      )
        lockedFields.add(f.id);
    r.smoothingStatus = "labelFallback";
    for (let attempt = 0; attempt < 4; attempt++) {
      const candidate = PBN.geometry(
        r.a,
        r.W,
        r.H,
        ((r.toleranceMm || 0) * r.px) / 10,
        {
          smoothing,
          protect: r.protect,
          lockedFields,
          freezeManualRaw: true,
        },
      );
      const labels = PBN.labels(
        r.a,
        candidate,
        r.cm,
        r.num,
        r.px,
        measure,
        r.labelOverrides || {},
        r.minFontPt || 6,
      );
      const regressions = labels.filter(
        (l) => l.unresolved && previouslyReadable.has(l.r),
      );
      if (!regressions.length) {
        r.geometry = candidate;
        r.labels = labels;
        r.smoothingStatus = smoothing;
        break;
      }
      for (const label of regressions) lockedFields.add(label.r);
    }
    r.smoothingFallbackFields = lockedFields.size;
  }
  r.extraLabels =
    r.repeatLobeNumbers === true
      ? PBN.lobeLabels(
          r.a,
          r.geometry,
          r.labels,
          r.px,
          r.brushMm || 1,
          measure,
          r.minFontPt || 4.5,
        )
      : [];
  // One production QA policy, including projects saved with the old mode flag.
  const warningArea = +(r.settings?.["min-area-mm2"]?.value ?? 6.45);
  r.quality = PBN.quality(r.a, r.labels, r.px, r.brushMm || 1, {
    minAreaMm2: warningArea,
  });
  {
    const budget = PBN.physicalBudget(r.W, r.H, {
      px: r.px,
      minAreaMm2: warningArea,
      fieldsPerDm2: +(r.settings?.["fields-per-dm2"]?.value ?? 41),
      maxFacets: undefined,
    });
    r.quality.paintabilityBudget = {
      ...budget,
      actualFacets: r.a.n,
      overBudget: Math.max(0, r.a.n - budget.targetFacets),
    };
  }
  applyCachedAdaptive(r);
}
// Only synchronous view rendering may share this review. It never survives a
// render call, await, edit or project import, and is not serialized on a result.
let previewReview = null;
function withPreviewReview(r, render) {
  const previous = previewReview;
  if (previous?.result === r) return render();
  previewReview = { result: r };
  try {
    return render();
  } finally {
    previewReview = previous;
  }
}
function refreshProductionSemantics(r) {
  const review = previewReview?.result === r ? previewReview : null;
  if (review?.semantics) return;
  refreshSemanticWarnings(r);
  if (review) review.semantics = true;
}
function productionProblems(r) {
  const review = previewReview?.result === r ? previewReview : null;
  const diagnostic =
    review?.diagnostic || Paintability.diagnose(r, r.repairBlocked);
  r.paintabilityDiagnostic = diagnostic;
  if (review?.problems) return review.problems;
  const problems = diagnostic.fields
    .filter((f) => f.blocking.length)
    .map((f) => f.id);
  if (review) Object.assign(review, { diagnostic, problems });
  return problems;
}
function productionReady(r, silent = false) {
  // Export always gets independent fresh checks, even if invoked while a view
  // is rendering. No preview evidence may authorize an export.
  return withPreviewReview(null, () => productionReadiness(r, silent));
}
function productionReadiness(r, silent = false) {
  if (!r) return false;
  if (!resultMatchesFrame(r)) {
    if (!silent)
      msg(
        "Zdjęcie lub kadr zmieniły się. Wygeneruj wzór ponownie przed edycją lub eksportem.",
      );
    return false;
  }
  if (r.editorPending) {
    if (!silent)
      msg("Zakończ edycję, aby przeliczyć kontury i kontrolę wzoru.");
    return false;
  }
  refreshProductionSemantics(r);
  if (!r.geometry) rf(r);
  // Also enforce the invariant for loaded/edited projects that have not just
  // passed through prepareProduction. Automatic priority never bypasses it.
  const review = previewReview?.result === r ? previewReview : null;
  const microfields = review?.microfields || Paintability.microfieldMetrics(r);
  if (review) review.microfields = microfields;
  if (microfields.remainingHardMicrofields) {
    if (!silent)
      msg(
        `Eksport zablokowany: ${microfields.remainingHardMicrofields} mikropól poza ręczną ochroną. Uruchom ponowne przygotowanie pól.`,
      );
    return false;
  }
  if (r.quality.paintabilityBudget && !r.quality.widthMetricReliable) {
    if (!silent)
      msg(
        "Eksport zablokowany: za mała dokładność do oceny wybranego pędzla. Zwiększ rozdzielczość roboczą lub sprawdź rzeczywistą szerokość pędzla.",
      );
    return false;
  }
  const problems = productionProblems(r);
  const uncertainBrush =
    r.paintabilityDiagnostic.counts.brushMeasurementUncertain;
  if (problems.length && !silent)
    msg(
      uncertainBrush
        ? `Eksport zablokowany: pomiar pędzla pozostaje niepewny w ${uncertainBrush} polach. Nie są one automatycznie przemalowywane z powodu niepewnego pomiaru. Sprawdź zaznaczone pola; łącznie pól wymagających reakcji: ${problems.length}.`
        : `Eksport zablokowany: ${problems.length} pól nie mieści numeru lub jest niedostępne dla pędzla na całej powierzchni. Popraw pola zaznaczone w edytorze. Lokalne ostrzeżenia nie blokują eksportu.`,
    );
  if (problems.length) return false;
  if (r.fieldBudget && r.a.n > r.fieldBudget.limit) {
    const adjusted = PBN.expertFieldBudget(r.fieldBudget, r.a.n);
    if (!adjusted) {
      if (!silent)
        msg(
          `Własny limit pól nieosiągnięty: ${r.a.n} / ${r.fieldBudget.limit}. Zwiększ własny limit albo wybierz limit automatyczny.`,
        );
      return false;
    }
    const previousLevel = r.fieldBudget.difficulty ?? r.dt ?? 3;
    r.fieldBudget = adjusted;
    r.dt = 5;
    r.settings = { ...r.settings, dt: { ...r.settings?.dt, value: "5" } };
    if (r === R && +$("dt").value === previousLevel) {
      $("dt").value = "5";
      upd();
    }
  }
  return true;
}
function difficultyAdjustmentNotice(r) {
  const b = r?.fieldBudget,
    a = b?.adjustment;
  if (!a) return "";
  const requested = PBN.difficultyPreset(a.requestedDifficulty).label;
  return (
    (a.requestedDifficulty < 5
      ? `Nie udało się przygotować obrazu na poziomie „${requested}” w limicie ${a.requestedLimit} pól bez pogorszenia wyglądu. Zachowano obraz i automatycznie zmieniono poziom trudności na „Ekspercki”.`
      : `Obraz wymaga więcej pól niż pozwalał limit ${a.requestedLimit}. Zachowano obraz na poziomie „Ekspercki”.`) +
    ` Wynik: ${r.a.n} pól, limit ${b.limit}.` +
    (a.extraAllowance
      ? " Limit ekspercki dodatkowo dopasowano do tego obrazu."
      : "")
  );
}
async function prepareProduction(r) {
  if (!r._microResolving) {
    delete r.shapeRepairSearch;
    r._microResolving = true;
    try {
      const token = operation;
      rf(r);
      const worked = await runPaintabilityBatch(r, {}, "micro");
      checkOperation(token);
      r.cm.set(worked.cm);
      r.microfieldResolution = worked.step;
      if (worked.repairReferenceCM)
        r.repairReferenceCM = worked.repairReferenceCM;
      if (worked.step.repairState) r.repairState = worked.step.repairState;
      const result = await prepareProduction(r);
      // The inner preparation ends with fresh geometry after all mutations.
      r.finalMicrofields = Paintability.microfieldMetrics(r);
      await prepareAdaptiveContours(r, token);
      refreshSemanticWarnings(r);
      r.stats ||= {};
      const accountStarted = performance.now();
      r.stats.sourceBudget = PBN.sourceLedger(r, { reportOnly: true }).report();
      r.stats.finalSourceAccountMs = performance.now() - accountStarted;
      if (r.fieldBudget?.mode === "auto" && r.a.n > r.fieldBudget.limit)
        productionReady(r, true);
      // Keep a generated preview even when manual geometry prevents cleanup.
      // productionReady still rejects unresolved microfields for template export.
      return result;
    } finally {
      delete r._microResolving;
    }
  }
  {
    r.repairReferenceCM ||= r.cm.slice();
    const state = r.repairState || { pixels: 0, cost: 0, semanticCost: 0 },
      accepted = [],
      token = operation;
    for (const key of ["pixels", "cost", "semanticCost"]) state[key] ||= 0;
    let initial,
      needsRefresh = true,
      passes = 0,
      remainingShapeTrials = 128,
      stopReason = "emergencyCap";
    for (let pass = 0; pass < 512; pass++) {
      passes = pass + 1;
      checkOperation(token);
      if (needsRefresh) rf(r);
      needsRefresh = false;
      const diagnostic = Paintability.diagnose(r);
      initial ||= diagnostic;
      if (!diagnostic.blockingTotal || !diagnostic.brushKnown) {
        stopReason = diagnostic.blockingTotal ? "unknownBrush" : "complete";
        break;
      }
      msg(
        `Lokalna naprawa: ${diagnostic.blockingTotal} pól, przebieg ${pass + 1}…`,
      );
      await tick();
      checkOperation(token);
      const saved = {
        ...r,
        cm: r.cm.slice(),
        repairState: structuredClone(state),
      };
      const worked = await runPaintabilityBatch(r, state);
      checkOperation(token);
      r.cm.set(worked.cm);
      needsRefresh = true;
      Object.assign(state, worked.step.state);
      const step = worked.step;
      if (!step.accepted.length) {
        r.repairState = state;
        const shaped = await runPaintabilityBatch(r, state, "shape", {
          maxTrials: remainingShapeTrials,
        });
        checkOperation(token);
        remainingShapeTrials -= shaped.step.trials || 0;
        r.shapeRepairSearch = {
          trials: 128 - remainingShapeTrials,
          stopReason: shaped.step.stopReason,
          remainingFields: shaped.step.remainingFields,
        };
        (r.shapeRepairAttempts ||= []).push(...shaped.step.attempts);
        if (shaped.step.accepted) {
          r.cm.set(shaped.cm);
          Object.assign(state, shaped.step.state);
          r.labelOverrides = {};
          r.repairBlocked = {};
          r.repairCandidateRejections = {};
          if (
            shaped.step.stopReason !== "trialLimit" &&
            remainingShapeTrials > 0
          )
            continue;
        }
        r.repairBlocked = shaped.step.accepted ? {} : step.blocked;
        r.repairCandidateRejections = shaped.step.accepted
          ? {}
          : step.candidateRejections;
        stopReason =
          shaped.step.stopReason === "trialLimit" || remainingShapeTrials <= 0
            ? "shapeTrialLimit"
            : "noAdmissibleRepair";
        break;
      }
      const validated = Paintability.validateBatch(r, saved, step, rf);
      // validateBatch has just rebuilt the exact current map, also on rollback.
      // Reuse it only until a raster or label override changes again.
      needsRefresh = false;
      Object.assign(state, step.state);
      r.repairGeometryRejected =
        (r.repairGeometryRejected || 0) + validated.rejected.length;
      if (!validated.accepted.length) {
        if (
          (state.rejectedCandidates?.length || 0) >
          (saved.repairState.rejectedCandidates?.length || 0)
        )
          continue;
        stopReason = validated.reason || "fullGeometryRejected";
        break;
      }
      accepted.push(...validated.accepted);
      needsRefresh = Object.keys(r.labelOverrides || {}).length > 0;
      r.labelOverrides = {};
      r.repairBlocked = {};
      r.repairCandidateRejections = {};
    }
    if (!["complete", "unknownBrush"].includes(stopReason)) rf(r);
    const neckStarted = performance.now();
    r.neckRepair = {
      accepted: [],
      rejected: [],
      stopReason: "passLimit",
      topologyRejected: 0,
      fullValidations: 0,
    };
    for (let pass = 0; pass < 8; pass++) {
      if (r.repeatLobeNumbers === true) {
        r.neckRepair.stopReason = "repeatedLabelsRequested";
        break;
      }
      if (!r.quality.fields.some((f) => f.narrowNeck)) {
        r.neckRepair.stopReason = "complete";
        break;
      }
      const saved = { ...r, cm: r.cm.slice() };
      const worked = await runPaintabilityBatch(
        r,
        structuredClone(state),
        "neck",
      );
      checkOperation(token);
      r.neckRepair.rejected.push(...worked.step.rejected);
      r.neckRepair.topologyRejected += worked.step.stats?.topologyRejected || 0;
      r.neckRepair.fullValidations += worked.step.stats?.fullValidations || 0;
      const change = worked.step.accepted[0];
      if (!change) {
        r.neckRepair.stopReason = worked.step.searchLimit
          ? "searchLimit"
          : "noSafeRepair";
        break;
      }
      const trial = { ...r, cm: worked.cm, labelOverrides: {} };
      rf(trial);
      if (
        !Paintability.validateNeckRepair(
          saved,
          trial,
          change.field,
          change.operation === "split-neck",
          change.color,
        )
      ) {
        r.neckRepair.stopReason = "finalGeometryRejected";
        break;
      }
      r.cm.set(trial.cm);
      r.labelOverrides = {};
      Object.assign(state, worked.step.state);
      r.neckRepair.accepted.push(change);
      rf(r);
    }
    r.neckRepair.elapsedMs = performance.now() - neckStarted;
    r.neckRepair.remaining = r.quality.fields.filter(
      (f) => f.narrowNeck,
    ).length;
    if (!r.neckRepair.remaining) r.neckRepair.stopReason = "complete";
    // A single bounded advisory pass, with source evidence and fresh complete
    // validation. Warnings do not force cleanup or block an otherwise good image.
    const tailStarted = performance.now();
    r.tailRepair = { accepted: [], stopReason: "notNeeded" };
    if (
      r.sourceRGB &&
      r.quality.widthMetricReliable &&
      r.quality.fields.some((f) => f.terminalTail && f.semanticImportance < 3)
    ) {
      const worked = await runPaintabilityBatch(
        r,
        structuredClone(state),
        "tip",
      );
      checkOperation(token);
      if (worked.step.accepted.length) {
        const trial = { ...r, cm: worked.cm, labelOverrides: {} };
        rf(trial);
        const before = Paintability.diagnose(r),
          after = Paintability.diagnose(trial);
        const oldFailures = new Set(
          PBN.semanticContrastFailures(r.semanticEvidence, r.cm, r.pal),
        );
        const oldMicro = Paintability.microfieldMetrics(r),
          newMicro = Paintability.microfieldMetrics(trial);
        const missing = new Set(
          trial.labels.filter((l) => l.unresolved).map((l) => l.r),
        );
        if (
          after.blockingTotal <= before.blockingTotal &&
          newMicro.nonManualSingletons <= oldMicro.nonManualSingletons &&
          newMicro.remainingHardMicrofields <=
            oldMicro.remainingHardMicrofields &&
          !r.labels.some(
            (l) => !l.unresolved && missing.has(trial.a.id[r.a.pos[l.r]]),
          ) &&
          PBN.semanticContrastFailures(
            trial.semanticEvidence,
            trial.cm,
            trial.pal,
          ).every((i) => oldFailures.has(i))
        ) {
          r.cm.set(trial.cm);
          r.labelOverrides = {};
          Object.assign(state, worked.step.state);
          r.tailRepair.accepted = worked.step.accepted;
          r.tailRepair.stopReason = "accepted";
          rf(r);
        } else r.tailRepair.stopReason = "finalGeometryRejected";
      } else
        r.tailRepair.stopReason = worked.step.searchLimit
          ? "searchLimit"
          : "noSafeRepair";
    }
    r.tailRepair.elapsedMs = performance.now() - tailStarted;
    if (
      r.fieldBudget &&
      r.a.n > r.fieldBudget.limit &&
      !r.quality.unresolvedLabels &&
      !Object.keys(r.labelOverrides || {}).length &&
      !r.neckRepair?.accepted?.length &&
      !r.tailRepair?.accepted?.length
    ) {
      msg("Końcowa redukcja liczby pól…");
      await tick();
      checkOperation(token);
      const budgetStarted = performance.now(),
        worked = await runPaintabilityBatch(
          r,
          structuredClone(state),
          "budget",
        );
      checkOperation(token);
      const report = {
        ...worked.step,
        elapsedMs: performance.now() - budgetStarted,
      };
      delete report.state;
      if (worked.step.accepted) {
        const trial = { ...r, cm: worked.cm, labelOverrides: {} };
        rf(trial);
        if (Paintability.validFieldBudgetReduction(r, trial)) {
          Object.assign(r, trial);
          Object.assign(state, worked.step.state);
        } else {
          report.accepted = false;
          report.stopReason = "finalGeometryRejected";
        }
      }
      (r.stats ||= {}).finalFieldBudget = report;
    }
    delete state.rejectedSeeds;
    delete state.rejectedCandidates;
    for (const key of ["pixels", "cost", "semanticCost"])
      state[key] = Math.max(0, state[key]);
    r.repairState = state;
    r.paintabilityDiagnostic = Paintability.diagnose(r, r.repairBlocked);
    r.productionRepair = {
      passes,
      blockingBefore: initial?.blockingTotal || 0,
      blockingAfter: r.paintabilityDiagnostic.blockingTotal,
      initial,
      accepted,
      changedPixels: state.pixels || 0,
      changedFraction: (state.pixels || 0) / r.cm.length,
      remaining: r.paintabilityDiagnostic.blockingTotal,
      stopReason,
      candidateRejections: r.repairCandidateRejections || {},
      fullGeometryRejected: r.repairGeometryRejected || 0,
      shapeSearch: r.shapeRepairSearch,
    };
    return r;
  }
}
function renderFaceData(g) {
  return g.paths
    ? g.paths.map((p, i) => g.faceData?.[i] || PBN.pathData(p))
    : g.faceData;
}
function renderChainData(g) {
  return g.chains
    ? g.chains.map(
        (c, i) =>
          g.chainData?.[i] || "M" + c.points.map((p) => p.join(" ")).join("L"),
      )
    : g.chainData;
}
function drawResult(ctx, r, mode) {
  const fill = mode !== "tpl",
    labels = mode !== "done";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, r.W, r.H);
  if (fill)
    renderFaceData(r.geometry).forEach((data, i) => {
      ctx.fillStyle = hex(r.pal[r.a.fields[i].color].c);
      ctx.fill(new Path2D(data), "evenodd");
    });
  if (labels) {
    ctx.strokeStyle = "#444";
    ctx.lineWidth = 0.022 * r.px;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke(new Path2D(renderChainData(r.geometry).join("")));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of [...r.labels, ...(r.extraLabels || [])]) {
      if (l.unresolved) {
        continue;
      }
      ctx.font = l.font + "px sans-serif";
      ctx.fillStyle =
        fill && lum(r.pal[r.a.fields[l.r].color].c) < 140 ? "#fff" : "#222";
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(((l.angle || 0) * Math.PI) / 180);
      ctx.fillText(l.text, 0, 0);
      const mark = PBN.labelIndicator(l.text, l.font, l.angle);
      if (mark) ctx.fillRect(mark.x, mark.y, mark.width, mark.height);
      ctx.restore();
    }
    if (mode === "pv" && !r.editorPending)
      for (const id of productionProblems(r)) {
        ctx.fillStyle = "rgba(220,35,70,.35)";
        ctx.fill(
          new Path2D(
            r.geometry.faceData?.[id] || PBN.pathData(r.geometry.paths[id]),
          ),
          "evenodd",
        );
      }
  }
}
function paint(r, S, mode, fr) {
  if (!r.geometry) rf(r);
  const cv = document.createElement("canvas");
  cv.width = Math.round(r.W * S);
  cv.height = Math.round(r.H * S);
  const x = cv.getContext("2d");
  x.scale(cv.width / r.W, cv.height / r.H);
  drawResult(x, r, mode);
  if (fr) {
    const [w, h, fw, fh] = dm(r.size, r.land);
    frame(x, r.W, r.H, w, h, fw, fh, 1);
  }
  return cv;
}
function exportAttribution(r) {
  const attribution = ExportProvenance.describe(r, APP_VERSION);
  if (typeof APP_BUILD_ID === "string")
    attribution.software.build = APP_BUILD_ID;
  return attribution;
}
async function pngAttribution(blob, attribution, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Blob(ExportProvenance.pngParts(bytes, attribution, dpi), {
    type: "image/png",
  });
}
function svgDocument(r, fill = true, showLabels = true) {
  if (!r.geometry) rf(r);
  if (!productionReady(r, true))
    throw Error(
      "Eksport zablokowany: pola wymagają czytelnych numerów i miejsca na pędzel.",
    );
  return renderSVGDocument(r, fill, showLabels);
}
function renderSVGDocument(r, fill = true, showLabels = true) {
  const [w, h] = dm(r.size, r.land),
    unresolved = r.labels.filter((l) => l.unresolved);
  const cores = r.geometry.adaptive ? r.adaptiveState?.report.brushCores : null;
  const opening = r.geometry.adaptive
    ? r.adaptiveState?.report.brushOpening?.opening
    : null;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}cm" height="${h}cm" viewBox="0 0 ${r.W} ${r.H}"><title>Malowanie po numerach · Engine V2</title><desc>Każde pole ma numer wewnątrz konturu.</desc><metadata>${xmlEscape(JSON.stringify({ attribution: exportAttribution(r), engine: "2", seed: r.seed, quality: r.quality, vectorBrushCore: cores ? { method: cores.method, brushMm: cores.brushMm, scope: cores.scope, counts: cores.counts } : undefined, vectorBrushOpening: opening ? { method: opening.method, brushMm: opening.brushMm, scope: opening.scope, counts: opening.counts, inaccessibleFraction: opening.inaccessibleFraction } : undefined }))}</metadata><rect width="100%" height="100%" fill="white"/>`;
  if (fill)
    s +=
      '<g id="kolory">' +
      renderFaceData(r.geometry)
        .map(
          (data, i) =>
            `<path data-field="${i}" fill="${hex(r.pal[r.a.fields[i].color].c)}" fill-rule="evenodd" d="${data}"/>`,
        )
        .join("") +
      "</g>";
  if (showLabels) {
    s +=
      `<g id="kontury" fill="none" stroke="#444" stroke-width="${0.022 * r.px}" stroke-linejoin="round" stroke-linecap="round">` +
      renderChainData(r.geometry)
        .map((data) => `<path d="${data}"/>`)
        .join("") +
      '</g><g id="numery" font-family="sans-serif" text-anchor="middle" dominant-baseline="central">';
    for (const l of [...r.labels, ...(r.extraLabels || [])]) {
      if (!l.unresolved)
        s += PBN.numberLabelSVG(
          l,
          fill && lum(r.pal[r.a.fields[l.r].color].c) < 140 ? "white" : "#222",
        );
    }
    s += "</g>";
  }
  return s + "</svg>";
}
function svg(fill) {
  return svgDocument(R, !!fill);
}
async function pngDensity(blob, dpi, attribution = exportAttribution(R)) {
  return pngAttribution(blob, attribution, dpi);
}
let pngExportPending = false;
async function exportPNG(mode, name) {
  if (pngExportPending) return false;
  pngExportPending = true;
  try {
    return await writePNG(mode, name);
  } finally {
    pngExportPending = false;
  }
}
async function writePNG(mode, name) {
  if (!(await finishEditorEdits())) return false;
  if (!productionReady(R)) return false;
  const r = { ...R },
    dpi = pngExportDpi(mode, +$("dpi").value),
    attribution = exportAttribution(R);
  const blob = await renderPNGBlob(r, mode, dpi, attribution);
  dl(blob, `${r.size}-${name}.png`);
  const layout = pngDrawingLayout(r, mode);
  msg(
    `Gotowe: jeden pełny PNG, ${Math.round((layout.width * dpi) / 2.54 / r.px)} × ${Math.round((layout.height * dpi) / 2.54 / r.px)} px, ${dpi} DPI.`,
  );
  return true;
}
function pngExportDpi(mode, dpi) {
  return mode === "pntpal" ? Math.min(dpi, 150) : dpi;
}
async function renderPNGBlob(r, mode, dpi, attribution) {
  dpi = pngExportDpi(mode, dpi);
  const layout = pngDrawingLayout(r, mode),
    scale = dpi / 2.54 / r.px,
    width = Math.round(layout.width * scale),
    height = Math.round(layout.height * scale);
  // Bound the RGBA allocation before asking the browser for a large canvas.
  // Ordinary images keep the requested DPI. The separate reference sheet has
  // an explicitly advertised 150 DPI ceiling; neither output is tiled.
  if (
    !Number.isFinite(width * height) ||
    width < 1 ||
    height < 1 ||
    width > 32767 ||
    height > 32767 ||
    width * height > 100000000
  )
    throw Error(
      "Obraz przekracza limit pojedynczego PNG (100 mln pikseli lub 32767 px na bok). Zmniejsz DPI albo zapisz SVG, aby zachować rozmiar druku.",
    );
  msg(`Eksport jednego PNG: ${width} × ${height} px, ${dpi} DPI…`);
  await tick();
  const cv = document.createElement("canvas");
  try {
    cv.width = width;
    cv.height = height;
    const ctx = cv.getContext("2d");
    if (!ctx)
      throw Error("Brak pamięci na pełny PNG. Zmniejsz DPI albo zapisz SVG.");
    ctx.scale(width / layout.width, height / layout.height);
    drawPNGResult(ctx, r, mode, layout);
    const blob = await new Promise((resolve) =>
      cv.toBlob(resolve, "image/png"),
    );
    if (!blob)
      throw Error(
        "Nie udało się zapisać pełnego PNG. Zmniejsz DPI albo zapisz SVG.",
      );
    return await pngDensity(blob, dpi, attribution);
  } finally {
    cv.width = cv.height = 1;
  }
}
// An export set owns a private immutable drawing. QA is fresh at construction;
// no view/file cache authorizes it, and later live edits cannot change its files.
function createExportSession(r) {
  const ready = productionReady(r, true);
  if (!ready) return null;
  const drawing = structuredClone(
    Object.fromEntries(
      [
        "W",
        "H",
        "px",
        "size",
        "land",
        "pal",
        "num",
        "used",
        "labels",
        "extraLabels",
        "quality",
        "seed",
        "exportOrigin",
      ].map((k) => [k, r[k]]),
    ),
  );
  // Renderers need encoded paths, not raw grid chains, the fitting graph,
  // spatial indexes or baseline rings. Strings are immutable; own the arrays.
  drawing.geometry = {
    faceData: renderFaceData(r.geometry).slice(),
    chainData: renderChainData(r.geometry).slice(),
    adaptive: !!r.geometry.adaptive,
  };
  drawing.a = { fields: r.a.fields.map(({ color }) => ({ color })) };
  drawing.adaptiveState = r.adaptiveState
    ? {
        report: structuredClone({
          brushCores: r.adaptiveState.report.brushCores,
          brushOpening: r.adaptiveState.report.brushOpening,
        }),
      }
    : null;
  const attribution = exportAttribution(drawing);
  return {
    svg: (fill, labels) => renderSVGDocument(drawing, fill, labels),
    png: (mode, dpi) => renderPNGBlob(drawing, mode, dpi, attribution),
  };
}

function updateQuality() {
  if (!R) return;
  return withPreviewReview(R, renderQualityDetails);
}
function renderQualityDetails() {
  if (R.editorPending) {
    $("quality-detail").textContent = R.editorShapePending
      ? "Ręczne krawędzie są zapisane w mapie pól. To podgląd roboczy; po zakończeniu edycji przeliczymy wygładzenie, numery i kontrolę malowalności. Program nie naprawia automatycznie ręcznego kształtu."
      : "Podgląd roboczy zachowuje wygładzone granice sprzed serii zmian. Po zakończeniu edycji połączymy pola tego samego koloru i przeliczymy numery, kontury oraz kontrolę malowalności. Ręczne kolory pozostaną zachowane.";
    updateProblemInspector();
    renderQualitySummary(R);
    return;
  }
  refreshProductionSemantics(R);
  productionReadiness(R, true);
  const q = R.quality;
  const problems = productionProblems(R);
  const vector = R.geometry.adaptive
    ? R.adaptiveState?.report.brushOpening?.opening
    : null;
  $("quality-detail").textContent =
    (R.fieldBudget
      ? `Limit ${R.fieldBudget.mode === "auto" ? "automatyczny" : "własny"}: ${R.fieldBudget.limit} · ${R.a.n > R.fieldBudget.limit ? "PRZEKROCZONY — eksport zablokowany" : "osiągnięty"}${R.fieldBudget.mode === "auto" ? ` (${R.fieldBudget.areaDm2.toFixed(1)} dm², rozpoznane obiekty: ${R.fieldBudget.subjects}; poziom: ${PBN.difficultyPreset(R.fieldBudget.difficulty).label})` : ""} · `
      : "") +
    `Pola: ${q.facets} · numery w polach: ${(q.labelCoverage * 100).toFixed(1)}% · ${problems.length ? problems.length + " pól do poprawy (czerwone w edytorze); eksport zablokowany" : "numery mieszczą się w polach; sprawdź ocenę pędzla"}${R.generationTiming?.totalMs ? ` · ostatnie generowanie: ${(R.generationTiming.totalMs / 1000).toFixed(1)} s (całość)` : ` · ${R.stats?.totalMs || 0} ms (rdzeń)`}` +
    (R.smoothing === "adaptive"
      ? R.smoothingStatus === "adaptive"
        ? ` · adaptacyjne kontury: ${R.adaptiveState.report.accepted} nowych granic, ${R.adaptiveState.report.fallback} zachowanych; ${Math.round(R.adaptiveState.report.timings.applicationMs)} ms · miejsce na pędzel ${R.adaptiveState.report.brushCores.brushMm} mm w finalnym konturze: ${R.adaptiveState.report.brushCores.counts.fits} / ${R.adaptiveState.report.brushCores.fields.length} pól; bez potwierdzonego miejsca: ${R.adaptiveState.report.brushCores.counts.tooNarrow}, pomiar niepewny: ${R.adaptiveState.report.brushCores.counts.uncertain}`
        : ` · zachowano mocny kontur${R.adaptiveError ? ": " + R.adaptiveError : "; przelicz adaptacyjne kontury po edycji"}`
      : PBN.smoothingAmount(R.smoothing, 1) > 0
        ? R.smoothingStatus === "labelFallback"
          ? " · zachowano dotychczasowy kontur dla czytelności numerów"
          : ` · wygładzanie: ${{ gentle: "łagodne", medium: "średnie", strong: "mocne", long: "dłuższe odcinki — testowe" }[R.smoothing]}; pola z zachowanym konturem dla numeru lub pędzla: ${R.smoothingFallbackFields || 0}`
        : "") +
    (R.paintabilityDiagnostic
      ? ` · całe pola niemalowalne: ${R.paintabilityDiagnostic.counts.wholeFieldUnpaintable}${R.paintabilityDiagnostic.counts.brushMeasurementUncertain ? ` · niepewny pomiar pędzla: ${R.paintabilityDiagnostic.counts.brushMeasurementUncertain}` : ""} · ręczna ochrona: ${R.paintabilityDiagnostic.counts.manualProtectionConflict} · przebiegi naprawy: ${R.productionRepair?.passes || 0} · zatrzymanie: ${R.productionRepair?.stopReason || "—"} · brak numeru: ${R.paintabilityDiagnostic.counts.unresolvedLabel}, bez bezpiecznego scalenia: ${R.paintabilityDiagnostic.counts.noSafeMerge}, limit zmian: ${R.paintabilityDiagnostic.counts.changeBudgetExceeded}${vector ? "" : ` · uwagi do sprawdzenia (bez blokady): ${R.paintabilityDiagnostic.warningOnlyTotal}; mała powierzchnia: ${R.paintabilityDiagnostic.counts.belowMinArea}, za wąskie: ${R.paintabilityDiagnostic.counts.brushTooNarrow}, niedostępne fragmenty: ${R.paintabilityDiagnostic.counts.brushInaccessible}, przewężenia: ${R.paintabilityDiagnostic.counts.narrowNeck} (przyczyny mogą się nakładać)`}`
      : "") +
    (vector
      ? ` · ocena finalnych krzywych (uwagi bez blokady): trudne pola ${vector.counts.inaccessibleWarnings}, cienkie fragmenty ${vector.counts.thinFragments}, przewężenia ${vector.counts.narrowNecks}${vector.inaccessibleFraction ? `; udział trudno dostępnej powierzchni: ${(vector.inaccessibleFraction.lower * 100).toFixed(1)}–${(vector.inaccessibleFraction.upper * 100).toFixed(1)}%` : `; niepełny pomiar: ${vector.counts.unknown} pól`}`
      : q.widthMetricReliable
        ? ` · szacowana powierzchnia trudno dostępna dla pędzla: ${(q.brushInaccessibleFraction * 100).toFixed(1)}%${q.brushSamplingScale > 1 ? " (pomocnicza siatka ×" + q.brushSamplingScale + ")" : ""}`
        : " · ocena pędzla wymaga większej dokładności konturów (co najmniej 2 px na szerokość pędzla)") +
    (R.finalMicrofields?.remainingHardMicrofields
      ? ` · mikropola wymagające korekty: ${R.finalMicrofields.remainingHardMicrofields} (podgląd dostępny)`
      : "") +
    (R.finalMicrofields?.manualConflicts
      ? ` · konflikty mikropól z ręczną ochroną: ${R.finalMicrofields.manualConflicts}`
      : "") +
    (R.productionRepair?.shapeSearch?.stopReason === "trialLimit"
      ? " · osiągnięto limit prób lokalnej naprawy; pozostałe pola wymagają edycji, eksport szablonu wymaga pełnego QA"
      : "") +
    (R.semanticWarnings?.length ? " · " + R.semanticWarnings.join(" ") : "");
  $("editor-tools").hidden = tab !== "pv";
  renderQualitySummary(R);
  updateProblemInspector();
}
