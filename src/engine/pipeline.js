function selectBudgetCandidate(r, candidate) {
  if (candidate) {
    if (
      !(candidate.cm instanceof Uint8Array) ||
      candidate.cm.length !== r.cm.length
    )
      throw Error("Invalid budget candidate map");
    const started = performance.now(),
      trial = {
        ...r,
        cm: candidate.cm,
        numberById: undefined,
        num: undefined,
        fieldBudget: structuredClone(r.fieldBudget),
      };
    // Recheck source accounting from the maps, never trust candidate metadata.
    // Projects without source data retain the legacy synthetic/QA path.
    const hasSource = !!(r.sourceRGB || r.sourceLabs),
      accountingBase = {
        ...r,
        originalCM: r.originalCM || r.repairReferenceCM || r.cm,
      },
      sourceBefore = hasSource
        ? PBN.sourceLedger(accountingBase, { reportOnly: true }).report()
        : null,
      sourceAfter = hasSource
        ? PBN.sourceLedger(
            { ...accountingBase, cm: trial.cm },
            { reportOnly: true },
          ).report()
        : null,
      sourceAdmissible =
        !hasSource || PBN.sourceAccountAdmissible(sourceBefore, sourceAfter);
    const report = {
      ...r.fieldBudget.numberAware,
      baselineUnresolved: r.quality.unresolvedLabels,
      candidateUnresolved: null,
      sourceAdmissible,
      selected: false,
    };
    const reject = (reason) => {
      r.fieldBudget.numberAware = {
        ...report,
        preflightRejection: reason,
        labelCheckMs: performance.now() - started,
      };
    };
    if (candidate.cm.every((v, i) => v === r.cm[i])) {
      report.candidateUnresolved = r.quality.unresolvedLabels;
      reject("unchanged");
      return;
    }
    if (!sourceAdmissible) {
      reject("sourceBudget");
      return;
    }
    // Count components and manual contacts before building paths/glyphs.
    // These exact necessary rejections do not replace final glyph/geometry QA.
    const preflight = PBN.facets(candidate.cm, r.W, r.H, r.pri);
    report.candidateFields = preflight.n;
    if (preflight.n > r.a.n) {
      reject("fieldCount");
      return;
    }
    const locked = new Set(),
      lockedTrial = new Set();
    for (let p = 0; p < r.cm.length; p++)
      if (r.protect?.[p]) {
        locked.add(r.a.id[p]);
        lockedTrial.add(preflight.id[p]);
      }
    let manualConflict = false;
    for (let p = 0; p < r.cm.length && !manualConflict; p++)
      if (
        (locked.has(r.a.id[p]) && r.cm[p] !== trial.cm[p]) ||
        (lockedTrial.has(preflight.id[p]) && !locked.has(r.a.id[p]))
      )
        manualConflict = true;
    if (manualConflict) {
      reject("manualProtection");
      return;
    }
    rf(trial);
    refreshSemanticWarnings(r);
    refreshSemanticWarnings(trial);
    const readable = new Set(
        r.labels.filter((l) => !l.unresolved).map((l) => l.r),
      ),
      missing = new Set(
        trial.labels.filter((l) => l.unresolved).map((l) => l.r),
      );
    let importantLost = false;
    for (let p = 0; p < r.cm.length && !importantLost; p++)
      if (
        (r.pri[p] >= 3 || r.protect?.[p]) &&
        readable.has(r.a.id[p]) &&
        missing.has(trial.a.id[p])
      )
        importantLost = true;
    const blockers = (v) =>
        v.quality.fields
          .filter(
            (f) =>
              Paintability.blockingReasons(
                f,
                v.brushMm || 1,
                v.a.fields[f.id].area,
              ).length,
          )
          .map((f) => f.id),
      beforeBlocking = blockers(r),
      afterBlocking = blockers(trial),
      beforeSet = new Set(beforeBlocking),
      afterSet = new Set(afterBlocking);
    // A global improvement cannot hide a newly unpaintable important feature.
    // Automatic semantics protect its usable structure, not every microfield.
    for (let p = 0; p < r.cm.length && !importantLost; p++)
      if (
        r.pri[p] >= 3 &&
        !beforeSet.has(r.a.id[p]) &&
        afterSet.has(trial.a.id[p])
      )
        importantLost = true;
    const decision = PBN.evaluateRegionChange({
        manualConflict,
        featurePreserved:
          !importantLost &&
          trial.semanticWarnings.every((w) => r.semanticWarnings.includes(w)),
        blockingBefore: beforeBlocking,
        blockingAfter: afterBlocking,
        sourceBudget: { admissible: sourceAdmissible },
      }),
      accepted =
        decision.admissible &&
        trial.a.n <= r.a.n &&
        trial.quality.unresolvedLabels < r.quality.unresolvedLabels;
    Object.assign(report, {
      candidateUnresolved: trial.quality.unresolvedLabels,
      blockingBefore: beforeBlocking.length,
      blockingAfter: afterBlocking.length,
      labelCheckMs: performance.now() - started,
      selected: accepted,
      importantRegression: importantLost,
    });
    if (accepted) {
      if (sourceAfter) {
        trial.stats = { ...r.stats, sourceBudget: sourceAfter };
        // Legacy source-bearing projects may lack the original assignment.
        // Keep this reference so later optional edits cannot reset the account.
        if (!trial.originalCM)
          trial.originalCM = accountingBase.originalCM.slice();
      }
      trial.fieldBudget.reduced = candidate.reduced;
      Object.assign(r, trial);
    }
    r.fieldBudget.numberAware = report;
  }
}
function captureGlyphFootprints(colors, minFontPt, px) {
  if (
    !Number.isInteger(colors) ||
    colors < 1 ||
    colors > 250 ||
    !Number.isFinite(minFontPt) ||
    !Number.isFinite(px) ||
    px <= 0
  )
    throw Error("Nieprawidłowe parametry numerów.");
  const font = (Math.min(12, Math.max(4, minFontPt)) / 72) * 2.54 * px,
    ctx = document.createElement("canvas").getContext("2d");
  ctx.font = font + "px sans-serif";
  const measure = (text) => {
    const m = ctx.measureText(text);
    return {
      width: m.width,
      height: Math.max(
        font,
        m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
      ),
    };
  };
  const footprints = [],
    pad = (0.3 * px) / 10;
  for (let n = 1; n <= colors; n++) {
    // Include the indicator needed by rotated 6/9 in the universal box.
    const m = PBN.labelMetrics(String(n), font, measure, 90);
    footprints.push({
      width: Math.ceil(m.width + pad + 1e-7),
      height: Math.ceil(m.height + pad + 1e-7),
    });
  }
  return footprints;
}
function captureGlyphFootprint(colors, minFontPt, px) {
  const boxes = captureGlyphFootprints(colors, minFontPt, px);
  return {
    width: Math.max(...boxes.map((b) => b.width)),
    height: Math.max(...boxes.map((b) => b.height)),
  };
}
async function build(seed, px, ov) {
  const snapshot = captureInput(),
    $ = (id) => snapshot.controls[id],
    pal = snapshot.pal,
    excl = new Set(snapshot.excluded),
    token = operation,
    frameKey = imgSeq + "|" + crKey();
  msg("Przygotowanie zdjęcia i rozpoznawanie obiektów…");
  await tick();
  const [w, h] = dm($("size").value, $("land").checked),
    W = Math.round(w * px),
    H = Math.round(h * px),
    N = W * H,
    d = ov ? ov.dt : +$("dt").value,
    nc0 = ov ? ov.nc : +$("nc").value,
    rng = rnd(seed),
    S0 = scn(),
    fd = S0.fd,
    ff = S0.ff,
    prepared = await prepareFrame(px, frameKey + "|" + px, token),
    cv = prepared.cv,
    dat = prepared.data;
  let fm = new Uint8Array(N),
    fe = new Uint8Array(N),
    nf = 0;
  const sel = { e: S0.e, n: S0.n, m: S0.m, g: S0.g, a: S0.a },
    anyH = sel.e || sel.n || sel.m || sel.g,
    any = anyH || sel.a;
  let needDark = false;
  // UWAGA: `sel.a` musi być odczytane bezwarunkowo. Nie zapisuj go wewnątrz `anyH || (...)`,
  // bo short-circuit `||` pominie odczyt checkboxa zwierząt, gdy dowolna cecha twarzy jest włączona.
  let bx = [],
    det = null;
  let animal = null,
    petFaceGuard = 0;
  if (fd || anyH) {
    det = await cancellable(
      detectFaceFeatures(
        cv,
        W,
        H,
        dat,
        imgSeq + "|" + crKey() + "|" + px + "|" + (sel.g ? 1 : 0),
        sel.g,
        token,
      ),
    ); // MediaPipe; null => fallback poniżej
    if (det) {
      fm = det.faceMask;
      nf = det.faces.length;
      bx = det.faces.map((f) => f.box);
    } else [fm, nf, bx] = await cancellable(faces(cv, W, H, dat, !S0.sureH)); // legacy: faces()/feat()/rfe()
    if (!fd) fm = new Uint8Array(N);
  }
  // Zwierzęta wykrywamy przed legacy feat(), żeby fałszywa "ludzka twarz" na pysku kota/psa
  // nie generowała eliptycznych masek i nie wpływała na segmentację.
  if (sel.a)
    animal = await cancellable(
      detectAnimals(
        cv,
        W,
        H,
        dat,
        imgSeq + "|" + crKey() + "|" + px + "|an" + anSure(),
      ),
    );
  if (det && animal && !S0.sureH) {
    det = filterPetFaceFeatures(det, animal, W, H);
    petFaceGuard = det.petFaceRejected || 0;
    fm = fd ? det.faceMask : new Uint8Array(N);
    nf = det.faces.length;
    bx = det.faces.map((f) => f.box);
  }
  if (!det && animal && bx.length) {
    const filtered = filterLegacyPetFaces(fm, bx, animal, W, H, S0.sureH);
    fm = filtered.mask;
    bx = filtered.boxes;
    petFaceGuard = filtered.rejected;
    if (nf > 0) nf = bx.length;
  }
  const on = [];
  pal.forEach((p, i) => p.on && !excl.has(hex(p.c)) && on.push(i));
  const free = $("free").checked,
    k = free ? nc0 : Math.min(nc0, on.length),
    PL = on.map((i) => pal[i].l),
    L = prepared.labs;
  if (anyH) {
    fe = feat(bx, W, H, det ? { e: false, n: false, m: false } : sel, L);
    if (det)
      for (let i = 0; i < N; i++) {
        const b = det.parts[i];
        if (sel.e && b & 63) fe[i] |= 1;
        if (sel.n && b & 192) fe[i] |= 2;
        if (sel.m && b & 1792) fe[i] |= 4;
      }
  }
  // priorytety znaczenia (wyżej = ważniejsze): 1 skóra, 2 futro, 3 łaty, 4 nos, 5 usta, 6 ucho, 7 oko, 9 nozdrza, 10 wargi/rozwarcie, 11 oprawki, 12 tęczówka, 13 nos zwierzęcia, 14 oko zwierzęcia, 15 źrenica. Syntetyczne HEAD/MUZZLE są tylko ROI/debugiem.
  needDark =
    any &&
    (S0.sureH ||
      S0.sureA ||
      bx.length > 0 ||
      !!(animal && animal.animals.length)); // ciemne akcenty/białe tylko gdy faktycznie jest obiekt (lub użytkownik tak wskazał)
  const pri = new Uint8Array(N),
    up = (i, p) => {
      if (p > pri[i]) pri[i] = p;
    };
  for (let i = 0; i < N; i++) if (fm[i]) pri[i] = 1;
  if (det)
    for (let i = 0; i < N; i++) {
      const b = det.parts[i];
      if (!b) continue;
      if (b & 8192) up(i, 8);
      if (b & 16384) up(i, 9);
      if (sel.e) {
        if (b & 48) up(i, 15);
        else if (b & 12) up(i, 12);
        else if (b & 3) up(i, 7);
      }
      if (sel.n) {
        if (b & 128) up(i, 9);
        else if (b & 64) up(i, 4);
      }
      if (sel.m) {
        if (b & 1024) up(i, 10);
        else if (b & 512) up(i, 5);
        else if (b & 256) up(i, 10);
      }
      if (sel.g) {
        if (b & 2048) up(i, 11);
        else if (b & 4096 && !pri[i]) pri[i] = 1;
      }
    }
  else
    for (let i = 0; i < N; i++) {
      if (fe[i] & 1) up(i, 7);
      if (fe[i] & 2) up(i, 4);
      if (fe[i] & 4) up(i, 5);
    }
  if (sel.a) {
    // animal policzone wcześniej, przed legacy feat(), aby odrzucić fałszywe twarze na zwierzętach
    if (animal)
      for (let i = 0; i < N; i++) {
        const b = animal.mask[i];
        if (!b) continue;
        if (!fm[i]) {
          if (b & ANB.AN) up(i, 2);
          if (b & ANB.MK) up(i, 3);
        }
        if (b & (ANB.CL | ANB.CR)) up(i, 6);
        if (b & ANB.NS) up(i, 13);
        if (b & (ANB.EL | ANB.ER)) up(i, 14);
      }
  } // oczy z konturów MediaPipe; nos/usta nadal przez feat()
  checkOperation(token);
  const semanticEvidence = createSemanticEvidence(det, animal, W, H, dat);
  const result = await runEngine(
    dat,
    W,
    H,
    {
      seed,
      colors: nc0,
      detail: d,
      difficulty: d,
      px,
      pri,
      semanticEvidence,
      faceDetails: ff,
      protect:
        R?.frameKey === frameKey && R.W === W && R.H === H ? R.protect : null,
      palette: free ? null : pal,
      excluded: [...excl],
      brushMm: +$("brush-mm").value,
      minFontPt: +$("min-font-pt").value || 4.5,
      glyphFootprint: captureGlyphFootprint(
        nc0,
        +$("min-font-pt").value || 4.5,
        px,
      ),
      glyphFootprints: ov
        ? undefined
        : captureGlyphFootprints(nc0, +$("min-font-pt").value || 4.5, px),
      maxFacets: 100000,
      fieldBudgetMode: $("field-budget-mode").value,
      fieldBudgetLimit: +$("max-facets").value,
      sceneFaces: nf,
      sceneAnimals: animal?.animals?.length || 0,
      minFacetPixels:
        $("production-profile").value === "physical"
          ? undefined
          : (ov?.recommendationFacetPixels ?? +$("min-facet-pixels").value),
    },
    prepared,
  );
  checkOperation(token);
  const cm = result.cm,
    P = result.pal;
  const output = {
    W,
    H,
    cm,
    fm,
    px,
    seed,
    frameKey,
    protect: result.protect,
    originalCM: result.originalCM,
    sourceRGB: result.sourceRGB,
    stats: result.stats,
    fieldBudget: result.fieldBudget,
    semanticEvidence,
    brushMm: +$("brush-mm").value,
    toleranceMm: +$("tolerance-mm").value,
    minFontPt: +$("min-font-pt").value,
    settings: snapshot.controls,
    pal: P,
    availablePalette: free
      ? []
      : pal.filter((p) => p.on && !excl.has(hex(p.c))),
    size: $("size").value,
    smoothing: $("smoothing").value,
    repeatLobeNumbers: $("repeat-lobe-numbers").checked,
    land: $("land").checked,
    nc: nc0,
    dt: d,
    nf,
    feat: [
      sel.e && "oczy",
      sel.n && "nos",
      sel.m && "usta",
      sel.g && "okulary",
      sel.a && "zwierzęta",
    ]
      .filter(Boolean)
      .join(", "),
    mode: [
      fd || anyH
        ? det
          ? det.mode
          : `Legacy fallback · MP:${mpInfo.stage}${mpFail ? " · " + mpFail : ""}${petFaceGuard ? ` · odrzucono ${petFaceGuard} fałszywą twarz na zwierzęciu` : ""}`
        : "",
      sel.a
        ? animal
          ? animal.mode
          : `standard segmentation (zwierzęta: ${anFail || "brak"})`
        : "",
    ]
      .filter(Boolean)
      .join(" | "),
    pri,
    dbg:
      !ov && $("detdbg").checked && (fd || any)
        ? dbgRender(cv, det, W, H, bx, animal, sel.a, {
            fm,
            fe,
            am: animal ? animal.mask : null,
            pri,
          })
        : null,
  };
  // The normal baseline already consolidates regions using actual glyphs.
  // Coarse recommendation/seed probes deliberately remain cheap and are not
  // production certificates; final preparation still validates their output.
  if (!ov) {
    rf(output);
    selectBudgetCandidate(output, result.budgetCandidate);
    const worked = await runPaintabilityBatch(output, {}, "consolidate");
    checkOperation(token);
    output.cm.set(worked.cm);
    output.repairReferenceCM = worked.repairReferenceCM;
    output.repairState = structuredClone(worked.step.state);
    output.stats.consolidation = worked.step;
    rf(output);
  }
  refreshSemanticWarnings(output);
  return output;
}
