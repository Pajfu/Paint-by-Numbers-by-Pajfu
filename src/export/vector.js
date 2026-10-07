const xmlEscape = (s) =>
  String(s).replace(
    /[<>&"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c],
  );
function rf(r) {
  r.pal.forEach((p) => {
    p.id = p.id || "paint-" + hex(p.c).slice(1);
    p.l = p.l || lab(...p.c);
  });
  r.a = PBN.facets(r.cm, r.W, r.H, r.pri);
  r.a.W = r.W;
  if (!r.numberById) {
    // Allocate short numbers to paints that occur in small, important details.
    // Existing project numbers are never changed by this initial assignment.
    const demand = new Map();
    for (const f of r.a.fields) {
      const id = r.pal[f.color].id;
      demand.set(
        id,
        (demand.get(id) || 0) +
          (f.priority >= 3 ? 20 : 1) / (1 + r.a.best[f.id] ** 2),
      );
    }
    const ids = [...new Set(r.pal.map((p) => p.id))].sort(
      (a, b) =>
        (demand.get(b) || 0) - (demand.get(a) || 0) || a.localeCompare(b),
    );
    r.numberById = Object.fromEntries(ids.map((id, i) => [id, i + 1]));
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
  r.geometry = PBN.geometry(r.a, r.W, r.H, ((r.toleranceMm || 0) * r.px) / 10);
  const context = document.createElement("canvas").getContext("2d");
  r.labels = PBN.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    (text, font) => {
      context.font = font + "px sans-serif";
      const m = context.measureText(text);
      return {
        width: m.width,
        height: Math.max(
          font,
          m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        ),
      };
    },
    r.labelOverrides || {},
    r.minFontPt || 6,
  );
  const physical = r.settings?.["paintability-mode"]?.value === "physical";
  r.quality = PBN.quality(
    r.a,
    r.labels,
    r.px,
    r.brushMm || 1,
    physical ? { minAreaMm2: +r.settings["min-area-mm2"].value } : {},
  );
  if (physical) {
    const budget = PBN.physicalBudget(r.W, r.H, {
      px: r.px,
      minAreaMm2: +r.settings["min-area-mm2"].value,
      fieldsPerDm2: +r.settings["fields-per-dm2"].value,
      maxFacets: undefined,
    });
    r.quality.paintabilityBudget = {
      ...budget,
      actualFacets: r.a.n,
      overBudget: Math.max(0, r.a.n - budget.targetFacets),
    };
  }
}
function productionProblems(r) {
  if (r.quality.paintabilityBudget) {
    r.paintabilityDiagnostic = Paintability.diagnose(r, r.repairBlocked);
    return r.paintabilityDiagnostic.fields
      .filter((f) => f.blocking.length)
      .map((f) => f.id);
  }
  const missing = new Set(r.labels.filter((l) => l.unresolved).map((l) => l.r));
  const radius = ((r.brushMm || 1) * r.px) / 20;
  for (const f of r.a.fields) if (r.a.best[f.id] < radius) missing.add(f.id);
  if (r.quality.paintabilityBudget)
    for (const f of r.quality.fields)
      if (f.belowMinArea || f.brushInaccessibleFraction > 0.15)
        missing.add(f.id);
  return [...missing];
}
function productionReady(r, silent = false) {
  if (!r) return false;
  if (!r.geometry) rf(r);
  // Also enforce the invariant for loaded/edited projects that have not just
  // passed through prepareProduction. Automatic priority never bypasses it.
  const microfields = Paintability.microfieldMetrics(r);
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
  if (problems.length && !silent)
    msg(
      `Eksport zablokowany: ${problems.length} pól nie mieści numeru lub jest niedostępne dla pędzla na całej powierzchni. Popraw pola zaznaczone w edytorze. Lokalne ostrzeżenia nie blokują eksportu.`,
    );
  return problems.length === 0;
}
async function prepareProduction(r) {
  if (!r._microResolving) {
    r._microResolving = true;
    try {
      const token = operation;
      rf(r);
      const worked = await runPaintabilityBatch(r, {}, "micro");
      checkOperation(token);
      r.cm.set(worked.cm);
      r.microfieldResolution = worked.step;
      const result = await prepareProduction(r);
      rf(r);
      r.finalMicrofields = Paintability.microfieldMetrics(r);
      // Keep a generated preview even when manual geometry prevents cleanup.
      // productionReady still rejects unresolved microfields for template export.
      return result;
    } finally {
      delete r._microResolving;
    }
  }
  if (r.settings?.["paintability-mode"]?.value === "physical") {
    // Obtain exactly the visual baseline users already get before physical QA.
    const mode = r.settings["paintability-mode"].value;
    try {
      r.settings["paintability-mode"].value = "legacy";
      if (!r.repairReferenceCM) await prepareProduction(r);
    } finally {
      r.settings["paintability-mode"].value = mode;
    }
    const baselineRepair = r.productionRepair;
    r.repairReferenceCM ||= r.cm.slice();
    const state = r.repairState || { pixels: 0, cost: 0, semanticCost: 0 },
      accepted = [],
      token = operation;
    for (const key of ["pixels", "cost", "semanticCost"]) state[key] ||= 0;
    let initial,
      stopReason = "roundLimit";
    for (let pass = 0; pass < 24; pass++) {
      checkOperation(token);
      rf(r);
      const diagnostic = Paintability.diagnose(r);
      initial ||= diagnostic;
      if (!diagnostic.blockingTotal || !diagnostic.brushKnown) {
        stopReason = diagnostic.blockingTotal ? "unknownBrush" : "complete";
        break;
      }
      msg(`Lokalna naprawa: ${diagnostic.total} pól, przebieg ${pass + 1}…`);
      await tick();
      checkOperation(token);
      const savedCM = r.cm.slice(),
        savedA = r.a,
        savedState = { ...state },
        readableAnchors = r.labels
          .filter((l) => !l.unresolved)
          .map((l) => r.a.pos[l.r]);
      const worked = await runPaintabilityBatch(r, state);
      checkOperation(token);
      r.cm.set(worked.cm);
      Object.assign(state, worked.step.state);
      const step = worked.step;
      if (!step.accepted.length) {
        const workedTip = await runPaintabilityBatch(r, state, "tip");
        checkOperation(token);
        r.cm.set(workedTip.cm);
        Object.assign(state, workedTip.step.state);
        const tip = workedTip.step;
        if (tip.accepted.length) {
          accepted.push(...tip.accepted);
          r.repairBlocked = {};
          continue;
        }
        r.repairBlocked = step.blocked;
        stopReason = tip.searchLimit
          ? "candidateSearchLimit"
          : "noAdmissibleRepair";
        break;
      }
      rf(r);
      const unresolved = new Set(
        r.labels.filter((l) => l.unresolved).map((l) => l.r),
      );
      const retained = [];
      const lostReadable = readableAnchors
        .filter((i) => unresolved.has(r.a.id[i]))
        .map((i) => savedA.id[i]);
      for (const change of step.accepted) {
        if (
          !unresolved.has(r.a.id[savedA.pos[change.field]]) &&
          !lostReadable.some((id) => change.affectedFields?.includes(id))
        ) {
          retained.push(change);
          continue;
        }
        for (
          let j = savedA.off[change.field];
          j < savedA.off[change.field + 1];
          j++
        ) {
          const i = savedA.od[j];
          r.cm[i] = savedCM[i];
        }
        state.pixels -= change.pixels;
        state.cost -= change.fidelityCost;
        state.semanticCost -= change.semanticCost;
        (state.rejectedSeeds ||= []).push(savedA.pos[change.field]);
        r.repairGeometryRejected = (r.repairGeometryRejected || 0) + 1;
      }
      if (retained.length !== step.accepted.length) rf(r);
      step.accepted = retained;
      const remainingUnresolved = new Set(
        r.labels.filter((l) => l.unresolved).map((l) => l.r),
      );
      if (readableAnchors.some((i) => remainingUnresolved.has(r.a.id[i]))) {
        // Shared contour junctions can differ from the isolated candidate crop.
        // The full export geometry is authoritative; never keep a new failure.
        r.cm.set(savedCM);
        Object.assign(state, savedState);
        rf(r);
        r.repairBlocked = Object.fromEntries(
          diagnostic.fields
            .filter((f) => f.reasons.length)
            .map((f) => [f.id, ["noSafeMerge"]]),
        );
        r.repairGeometryRejected =
          (r.repairGeometryRejected || 0) + step.accepted.length;
        stopReason = "fullGeometryRejected";
        break;
      }
      if (!step.accepted.length) {
        stopReason = "fullGeometryRejected";
        r.repairBlocked = Object.fromEntries(
          diagnostic.fields
            .filter((f) => f.reasons.length)
            .map((f) => [f.id, ["noSafeMerge"]]),
        );
        break;
      }
      accepted.push(...step.accepted);
      r.labelOverrides = {};
      r.repairBlocked = {};
    }
    rf(r);
    delete state.rejectedSeeds;
    for (const key of ["pixels", "cost", "semanticCost"])
      state[key] = Math.max(0, state[key]);
    r.repairState = state;
    r.paintabilityDiagnostic = Paintability.diagnose(r, r.repairBlocked);
    r.productionRepair = {
      baselineRepair,
      initial,
      accepted,
      changedPixels: state.pixels || 0,
      changedFraction: (state.pixels || 0) / r.cm.length,
      remaining: r.paintabilityDiagnostic.total,
      stopReason,
      fullGeometryRejected: r.repairGeometryRejected || 0,
    };
    return r;
  }
  const token = operation,
    before = r.cm.slice();
  let merged = 0,
    rounds = 0;
  for (; rounds < 24; rounds++) {
    checkOperation(token);
    rf(r);
    const failed = productionProblems(r);
    if (!failed.length) break;
    msg(
      `Dopasowanie pól do numerów: ${failed.length} do sprawdzenia, przebieg ${rounds + 1}…`,
    );
    await tick();
    checkOperation(token);
    const step = PBN.mergeUnreadable(
      r.cm,
      r.a,
      r.pal,
      failed,
      r.protect,
      Infinity,
      Math.max(0, r.cm.length * 0.08 - (r._repairPixels || 0)),
      r.pri,
      r.originalCM || before,
      r.quality.paintabilityBudget
        ? {
            px: r.px,
            brushMm: r.brushMm || 1,
            minAreaMm2: r.quality.paintabilityBudget.minAreaMm2,
          }
        : null,
    );
    if (!step.merged) break;
    merged += step.merged;
    r._repairPixels = (r._repairPixels || 0) + step.pixels;
    r.labelOverrides = {};
  }
  rf(r);
  let changedPixels = 0;
  for (let i = 0; i < before.length; i++)
    if (before[i] !== r.cm[i]) changedPixels++;
  r.productionRepair = {
    merged,
    rounds,
    changedPixels,
    changedFraction: changedPixels / before.length,
    remaining: productionProblems(r).length,
  };
  delete r._repairPixels;
  return r;
}
function drawResult(ctx, r, mode) {
  const fill = mode !== "tpl",
    labels = mode !== "done";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, r.W, r.H);
  if (fill)
    r.geometry.paths.forEach((loops, i) => {
      ctx.fillStyle = hex(r.pal[r.a.fields[i].color].c);
      ctx.fill(new Path2D(PBN.pathData(loops)), "evenodd");
    });
  if (labels) {
    ctx.strokeStyle = "#444";
    ctx.lineWidth = 0.022 * r.px;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const c of r.geometry.chains) {
      c.points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    }
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of r.labels) {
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
      ctx.restore();
    }
    if (mode === "pv")
      for (const id of productionProblems(r)) {
        ctx.fillStyle = "rgba(220,35,70,.35)";
        ctx.fill(new Path2D(PBN.pathData(r.geometry.paths[id])), "evenodd");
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
function svgDocument(r, fill = true, showLabels = true) {
  if (!r.geometry) rf(r);
  if (!productionReady(r, true))
    throw Error(
      "Eksport zablokowany: pola wymagają czytelnych numerów i miejsca na pędzel.",
    );
  const [w, h] = dm(r.size, r.land),
    unresolved = r.labels.filter((l) => l.unresolved);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}cm" height="${h}cm" viewBox="0 0 ${r.W} ${r.H}"><title>Malowanie po numerach · Engine V2</title><desc>Każde pole ma numer wewnątrz konturu.</desc><metadata>${xmlEscape(JSON.stringify({ engine: "2", seed: r.seed, quality: r.quality }))}</metadata><rect width="100%" height="100%" fill="white"/>`;
  if (fill)
    s +=
      '<g id="kolory">' +
      r.geometry.paths
        .map(
          (p, i) =>
            `<path data-field="${i}" fill="${hex(r.pal[r.a.fields[i].color].c)}" fill-rule="evenodd" d="${PBN.pathData(p)}"/>`,
        )
        .join("") +
      "</g>";
  if (showLabels) {
    s +=
      `<g id="kontury" fill="none" stroke="#444" stroke-width="${0.022 * r.px}" stroke-linejoin="round" stroke-linecap="round">` +
      r.geometry.chains
        .map(
          (c) => `<path d="M${c.points.map((p) => p.join(" ")).join("L")}"/>`,
        )
        .join("") +
      '</g><g id="numery" font-family="sans-serif" text-anchor="middle" dominant-baseline="central">';
    for (const l of r.labels) {
      if (!l.unresolved)
        s += `<text x="${l.x}" y="${l.y}" transform="rotate(${l.angle || 0} ${l.x} ${l.y})" font-size="${l.font}" fill="${fill && lum(r.pal[r.a.fields[l.r].color].c) < 140 ? "white" : "#222"}">${l.text}</text>`;
    }
    s += "</g>";
  }
  return s + "</svg>";
}
function svg(fill) {
  return svgDocument(R, !!fill);
}
async function pngDensity(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer()),
    parts = [bytes.subarray(0, 8)],
    chunk = new Uint8Array(21),
    view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  view.setUint32(8, Math.round(dpi / 0.0254));
  view.setUint32(12, Math.round(dpi / 0.0254));
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let b = 0; b < 8; b++)
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  for (let i = 8; i < bytes.length;) {
    const n = new DataView(bytes.buffer, bytes.byteOffset + i, 4).getUint32(0),
      type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (type !== "pHYs") parts.push(bytes.subarray(i, i + n + 12));
    if (type === "IHDR") parts.push(chunk);
    i += n + 12;
  }
  return new Blob(parts, { type: "image/png" });
}
async function exportPNG(mode, name) {
  if (!productionReady(R)) return false;
  const r = R,
    dpi = +$("dpi").value,
    scale = dpi / 2.54 / r.px,
    width = Math.round(r.W * scale),
    height = Math.round(r.H * scale),
    tile = 4096,
    cols = Math.ceil(width / tile),
    rows = Math.ceil(height / tile);
  msg(
    `Eksport: ${width} × ${height} px, ${dpi} DPI, ${cols * rows} części. Rozmiar druku ustaw według manifestu.`,
  );
  await tick();
  const manifest = {
    dpi,
    width,
    height,
    canvasCm: dm(r.size, r.land).slice(0, 2),
    tiles: [],
  };
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const cv = document.createElement("canvas");
      cv.width = Math.min(tile, width - x * tile);
      cv.height = Math.min(tile, height - y * tile);
      const ctx = cv.getContext("2d");
      ctx.translate(-x * tile, -y * tile);
      ctx.scale(width / r.W, height / r.H);
      drawResult(ctx, r, mode);
      const file = `${r.size}-${name}-${y + 1}-${x + 1}.png`;
      const blob = await new Promise((resolve) => cv.toBlob(resolve));
      if (!blob) throw Error("Nie udało się zakodować PNG.");
      dl(await pngDensity(blob, dpi), file);
      manifest.tiles.push({
        file,
        x: x * tile,
        y: y * tile,
        width: cv.width,
        height: cv.height,
      });
      await tick();
    }
  dl(
    new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }),
    `${r.size}-${name}-manifest.json`,
  );
  msg(
    `Gotowe: ${dpi} DPI, ${cols * rows} części PNG + manifest położenia. Do druku bez składania użyj SVG lub A4/A3.`,
  );
}
function updateQuality() {
  if (!R) return;
  const q = R.quality;
  $("quality").textContent =
    `Pola: ${q.facets} · numery w polach: ${(q.labelCoverage * 100).toFixed(1)}% · ${productionProblems(R).length ? productionProblems(R).length + " pól do poprawy (czerwone w edytorze); eksport zablokowany" : "numery mieszczą się w polach; sprawdź ocenę pędzla"} · ${R.stats?.totalMs || 0} ms (rdzeń)` +
    (q.paintabilityBudget
      ? ` · ostrzeżenia bez blokady: ${R.paintabilityDiagnostic.warningOnlyTotal} · orientacyjny cel: ${q.paintabilityBudget.targetFacets} pól (nie wymusza scaleń) · brak numeru: ${R.paintabilityDiagnostic.counts.unresolvedLabel}, mała powierzchnia: ${R.paintabilityDiagnostic.counts.belowMinArea}, za wąskie: ${R.paintabilityDiagnostic.counts.brushTooNarrow}, niedostępne fragmenty: ${R.paintabilityDiagnostic.counts.brushInaccessible}, bez bezpiecznego scalenia: ${R.paintabilityDiagnostic.counts.noSafeMerge}, limit zmian: ${R.paintabilityDiagnostic.counts.changeBudgetExceeded} (przyczyny mogą się nakładać)`
      : "") +
    (q.widthMetricReliable
      ? ` · szacowana powierzchnia trudno dostępna dla pędzla: ${(q.brushInaccessibleFraction * 100).toFixed(1)}%${q.brushSamplingScale > 1 ? " (pomocnicza siatka ×" + q.brushSamplingScale + ")" : ""}`
      : " · ocena pędzla wymaga większej dokładności konturów (co najmniej 2 px na szerokość pędzla)") +
    (R.finalMicrofields?.remainingHardMicrofields
      ? ` · mikropola wymagające korekty: ${R.finalMicrofields.remainingHardMicrofields} (podgląd dostępny)`
      : "") +
    (R.finalMicrofields?.manualConflicts
      ? ` · konflikty mikropól z ręczną ochroną: ${R.finalMicrofields.manualConflicts}`
      : "") +
    (R.semanticWarnings?.length ? " · " + R.semanticWarnings.join(" ") : "");
  $("editor-tools").hidden = false;
  updateProblemInspector();
}
