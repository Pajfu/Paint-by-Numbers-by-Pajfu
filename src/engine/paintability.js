// Post-processing only: never changes quantization, working resolution or palette.
function createPaintability(P) {
  // Manual masks own pixels. Automatic tags describe features, not ownership.
  function microfieldMetrics(r, hardMinAreaMm2 = 2.75) {
    return microfieldMetricsFromFacets(
      r,
      P.facets(r.cm, r.W, r.H, r.pri),
      hardMinAreaMm2,
    );
  }
  // Internal only: caller must have just refreshed this exact map. The public
  // entry point still rebuilds facets, so edited/loaded maps cannot reuse stale IDs.
  function microfieldMetricsFromFacets(r, a, hardMinAreaMm2 = 2.75) {
    const threshold = hardMinAreaMm2 * (r.px / 10) ** 2;
    const m = {
      totalFields: a.n,
      singletons: 0,
      semanticSingletons: 0,
      ordinarySingletons: 0,
      nonManualSingletons: 0,
      hardMicrofields: 0,
      semanticHardMicrofields: 0,
      remainingHardMicrofields: 0,
      manualConflicts: 0,
    };
    for (const f of a.fields) {
      let manual = false;
      for (let j = a.off[f.id]; j < a.off[f.id + 1]; j++)
        manual ||= !!r.protect?.[a.od[j]];
      const hard = f.area === 1 || f.area < threshold;
      if (hard) {
        m.hardMicrofields++;
        if (f.priority >= 3) m.semanticHardMicrofields++;
        if (manual) m.manualConflicts++;
        else m.remainingHardMicrofields++;
      }
      if (f.area === 1) {
        m.singletons++;
        m[f.priority >= 3 ? "semanticSingletons" : "ordinarySingletons"]++;
        if (!manual) m.nonManualSingletons++;
      }
    }
    return m;
  }
  const featureInstances = P.featureInstances;
  // A light island inside a detected pupil is a candidate catchlight, not an
  // arbitrary semantic speck. Never infer this from the priority maximum alone.
  const isEyeHighlight = P.isEyeHighlight;
  // Private synchronous shape session. Never retained across edits/imports or
  // an accepted mutation; all proposals in one unchanged map share its account.
  let shapeSession = null;
  function touchesHardMicrofield(cm, W, H, changed, threshold) {
    const minimum = Math.max(2, Math.ceil(threshold)),
      large = new Set(),
      neighbors = (p) => [
        p % W ? p - 1 : -1,
        p % W < W - 1 ? p + 1 : -1,
        p >= W ? p - W : -1,
        p + W < W * H ? p + W : -1,
      ];
    // Any newly separated component must touch an edited cell. A bounded BFS
    // proves sufficient area without traversing a whole background component.
    for (const p of changed)
      for (const seed of [p, ...neighbors(p)]) {
        if (seed < 0 || large.has(seed)) continue;
        const color = cm[seed],
          seen = new Set([seed]),
          queue = [seed];
        let sufficient = seen.size >= minimum;
        for (let head = 0; head < queue.length && !sufficient; head++)
          for (const q of neighbors(queue[head])) {
            if (q < 0 || cm[q] !== color || seen.has(q)) continue;
            seen.add(q);
            queue.push(q);
            if (large.has(q) || seen.size >= minimum) {
              sufficient = true;
              break;
            }
          }
        if (!sufficient) return true;
        for (const q of seen) large.add(q);
      }
    return false;
  }
  function growSemanticMicrofield(
    r,
    part,
    features,
    measure,
    refresh,
    options = {},
  ) {
    const id = r.a.id[part.seed],
      f = r.a.fields[id],
      hard = 2.75 * (r.px / 10) ** 2;
    if (
      options.labelRepair &&
      shapeSession?.r === r &&
      shapeSession.trials >= shapeSession.maxTrials
    ) {
      shapeSession.exhausted = true;
      return null;
    }
    if (f.area >= hard && f.area > 1 && !options.labelRepair) return null;
    if (options.labelRepair && !r.quality.fields[id].unresolvedLabel)
      return null;
    const font = ((r.minFontPt || 4.5) / 72) * 2.54 * r.px,
      pad = (0.3 * r.px) / 10;
    const allowance = options.labelRepair ? 0 : 1;
    const cx = part.seed % r.W,
      cy = Math.floor(part.seed / r.W),
      original = r.originalCM || r.cm;
    const buildContext = () => {
      const protectedFields = new Set();
      for (let p = 0; p < r.cm.length; p++)
        if (r.protect?.[p]) protectedFields.add(r.a.id[p]);
      const referenceTotals = { pixels: 0, cost: 0, semanticCost: 0 },
        repairRef = r.repairReferenceCM || r.cm;
      if (options.labelRepair)
        for (let p = 0; p < r.cm.length; p++)
          if (r.cm[p] !== repairRef[p]) {
            const d = Math.sqrt(
              P.delta2(r.pal[repairRef[p]].l, r.pal[r.cm[p]].l),
            );
            referenceTotals.pixels++;
            referenceTotals.cost += d;
            referenceTotals.semanticCost += r.pri?.[p] >= 3 ? d * 4 : 0;
          }
      return {
        protectedFields,
        referenceTotals,
        repairRef,
        before: microfieldMetricsFromFacets(r, r.a),
        sourceAccount: P.sourceLedger(r),
        oldContrast: new Set(
          P.semanticContrastFailures(r.semanticEvidence, r.cm, r.pal),
        ),
        beforeTail: terminalTails(r),
        important: features.flatMap((v) => (v.supported ? v.parts : [])),
      };
    };
    const context =
      options.labelRepair && shapeSession?.r === r
        ? (shapeSession.context ||= buildContext())
        : buildContext();
    const {
      protectedFields,
      before,
      sourceAccount,
      oldContrast,
      beforeTail,
      important,
      repairRef,
      referenceTotals,
    } = context;
    if (protectedFields.has(id)) return null;
    const candidates = [];
    const offsets = options.labelRepair
      ? Array.from({ length: 25 }, (_, i) => [
          (i % 5) - 2,
          Math.floor(i / 5) - 2,
        ])
      : [
          [0, 0],
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ];
    for (const rotated of options.labelRepair ? [false, true] : [false])
      for (let extra = 0; extra < 3; extra++)
        for (const [dx, dy] of offsets) {
          const m = P.labelMetrics(
              String(r.num[f.color]),
              font,
              measure,
              rotated ? 90 : 0,
            ),
            w0 = Math.max(2, Math.ceil(m.width + pad + allowance)),
            h0 = Math.max(2, Math.ceil(m.height + pad + allowance)),
            w = (rotated ? h0 : w0) + extra,
            h = Math.max((rotated ? w0 : h0) + extra, Math.ceil(hard / w)),
            x0 = cx - Math.floor(w / 2) + dx,
            y0 = cy - Math.floor(h / 2) + dy;
          if (x0 < 1 || y0 < 1 || x0 + w >= r.W || y0 + h >= r.H) continue;
          const pixels = [];
          let cost = 0,
            safe = true;
          for (let y = y0; y < y0 + h; y++)
            for (let x = x0; x < x0 + w; x++) {
              const p = y * r.W + x;
              if (r.cm[p] === f.color) continue;
              if (
                protectedFields.has(r.a.id[p]) ||
                important.some((v) => v.seed === p && v.color !== f.color)
              ) {
                safe = false;
                break;
              }
              pixels.push(p);
              cost += Math.sqrt(
                P.delta2(r.pal[original[p]].l, r.pal[f.color].l),
              );
            }
          if (
            !safe ||
            !pixels.length ||
            (!pixels.includes(part.seed) &&
              !(cx >= x0 && cx < x0 + w && cy >= y0 && cy < y0 + h))
          )
            continue;
          // Local, bounded fidelity budget; high-contrast pupil expansion is allowed.
          if (
            cost * (10 / r.px) ** 2 > 500 ||
            pixels.length > Math.ceil(12 * (r.px / 10) ** 2)
          )
            continue;
          candidates.push({ pixels, cost });
          if (options.labelRepair) {
            const removed = [];
            for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
              const p = r.a.od[j],
                x = p % r.W,
                y = Math.floor(p / r.W);
              if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h) continue;
              if (p === part.seed || important.some((v) => v.seed === p)) {
                removed.length = 0;
                break;
              }
              const neighbors = [
                x ? p - 1 : -1,
                x + 1 < r.W ? p + 1 : -1,
                p - r.W,
                p + r.W,
              ].filter(
                (q) =>
                  q >= 0 &&
                  q < r.cm.length &&
                  r.cm[q] !== f.color &&
                  !protectedFields.has(r.a.id[q]),
              );
              if (!neighbors.length) {
                removed.length = 0;
                break;
              }
              const color = neighbors
                .map((q) => r.cm[q])
                .sort(
                  (a, b) =>
                    neighbors.filter((q) => r.cm[q] === b).length -
                      neighbors.filter((q) => r.cm[q] === a).length || a - b,
                )[0];
              removed.push({ p, color });
            }
            if (removed.length && removed.length <= Math.floor(f.area / 4))
              candidates.push({
                pixels,
                removed,
                cost:
                  cost +
                  removed.reduce(
                    (s, v) =>
                      s +
                      Math.sqrt(P.delta2(r.pal[f.color].l, r.pal[v.color].l)),
                    0,
                  ),
              });
          }
        }
    candidates.sort(
      (a, b) =>
        a.pixels.length +
          (a.removed?.length || 0) -
          (b.pixels.length + (b.removed?.length || 0)) || a.cost - b.cost,
    );
    if (options.diagnostics) options.diagnostics.candidates = candidates.length;
    const rejected = (reason) => {
      if (options.diagnostics)
        options.diagnostics[reason] = (options.diagnostics[reason] || 0) + 1;
    };
    const tried = new Set();
    let candidateIndex = 0;
    for (const c of candidates) {
      if (candidateIndex++ % 16 === 0)
        (options.onProgress || refresh.progress)?.(
          candidateIndex,
          candidates.length,
        );
      const key =
        c.pixels.join(",") +
        ";" +
        (c.removed || []).map((v) => v.p + ":" + v.color).join(",");
      if (tried.has(key)) continue;
      tried.add(key);
      const cm = r.cm.slice();
      for (const p of c.pixels) cm[p] = f.color;
      for (const v of c.removed || []) cm[v.p] = v.color;
      const trial = { ...r, cm };
      let trialFacets = null;
      const currentFacets = () =>
        (trialFacets ||= P.facets(cm, r.W, r.H, r.pri));
      if (options.labelRepair && before.remainingHardMicrofields === 0) {
        const edits = [
          ...new Set([...c.pixels, ...(c.removed || []).map((v) => v.p)]),
        ]
          .filter((p) => cm[p] !== r.cm[p])
          .sort((a, b) => a - b);
        // Reject early ONLY when cleanup provably cannot alter this proposal.
        // A new tiny donor remnant still takes the original cleanup/full QA path:
        // cleaning it could improve source loss and make the proposal admissible.
        if (
          !sourceAccount.previewMap(cm, edits).admissible &&
          !touchesHardMicrofield(cm, r.W, r.H, edits, hard)
        ) {
          rejected("sharedSourceBudgetPreflight");
          continue;
        }
      }
      if (options.labelRepair && shapeSession?.r === r) {
        if (shapeSession.trials >= shapeSession.maxTrials) {
          shapeSession.exhausted = true;
          break;
        }
        shapeSession.trials++;
      }
      // Growing a catchlight can leave a small tonal remnant in a donor.
      // Clean only new microfields, locking the catchlight and every anatomical
      // anchor; full donor/label checks below still decide whether to accept.
      if (
        options.labelRepair &&
        before.remainingHardMicrofields === 0 &&
        microfieldMetricsFromFacets(trial, currentFacets())
          .remainingHardMicrofields > 0
      ) {
        const protect = r.protect?.slice() || new Uint8Array(cm.length);
        for (const p of c.pixels) protect[p] = 1;
        protect[part.seed] = 1;
        for (const v of important) protect[v.seed] = 1;
        P.microfieldCleanup(cm, r.W, r.H, r.pal, {
          px: r.px,
          pri: r.pri,
          protect,
          originalCM: r.originalCM || r.cm,
          sourceRGB: r.sourceRGB,
          resolveHardMicrofields: true,
        });
        trialFacets = null;
      }
      const preliminary = microfieldMetricsFromFacets(trial, currentFacets());
      if (
        options.labelRepair &&
        (preliminary.remainingHardMicrofields >
          before.remainingHardMicrofields ||
          preliminary.nonManualSingletons > before.nonManualSingletons)
      ) {
        rejected("microfields");
        continue;
      }
      const changed = [];
      for (let p = 0; p < cm.length; p++)
        if (cm[p] !== r.cm[p]) changed.push(p);
      if (
        options.labelRepair &&
        changed.length > Math.ceil(12 * (r.px / 10) ** 2)
      )
        continue;
      if (options.labelRepair) {
        let { pixels, cost, semanticCost } = referenceTotals,
          localCost = 0;
        for (const p of changed) {
          const a = Math.sqrt(
              P.delta2(r.pal[repairRef[p]].l, r.pal[r.cm[p]].l),
            ),
            b = Math.sqrt(P.delta2(r.pal[repairRef[p]].l, r.pal[cm[p]].l));
          pixels +=
            Number(cm[p] !== repairRef[p]) - Number(r.cm[p] !== repairRef[p]);
          cost += b - a;
          semanticCost += r.pri?.[p] >= 3 ? (b - a) * 4 : 0;
          localCost += Math.sqrt(P.delta2(r.pal[r.cm[p]].l, r.pal[cm[p]].l));
        }
        // Necessary cheap rejection only; the accepted path still checks the
        // original complete sum after geometry. Slack protects rounding ties.
        const slack = 1e-8;
        if (
          pixels > Math.floor(cm.length * 0.08) ||
          cost > cm.length * 2.4 + slack ||
          semanticCost > cm.length * 1.2 + slack ||
          localCost > cm.length * 0.08 + slack ||
          localCost * (10 / r.px) ** 2 > 500 + slack
        ) {
          rejected("budgetPreflight");
          continue;
        }
      }
      if (
        options.labelRepair &&
        !sourceAccount.previewMap(cm, changed).admissible
      ) {
        rejected("sharedSourceBudget");
        continue;
      }
      if (
        P.semanticContrastFailures(trial.semanticEvidence, cm, trial.pal).some(
          (i) => !oldContrast.has(i),
        )
      ) {
        rejected("measuredFeature");
        continue;
      }
      // Optional native refresh contract: prepare exactly its usual geometry
      // and place the same glyphs for selected fields. Reject only conditions
      // that the complete validation below already rejects. Accepted trials
      // still refresh ALL labels/brush geometry and all neighboring boundaries.
      if (refresh.prepare && refresh.labels) {
        refresh.prepare(trial, currentFacets());
        const tid = trial.a.id[part.seed],
          selected = new Set([tid]),
          donors = new Map();
        let invalid = false;
        if (
          [...protectedFields].some(
            (id) =>
              trial.a.fields[trial.a.id[r.a.pos[id]]].area !==
              r.a.fields[id].area,
          )
        ) {
          rejected("preflightManualComponent");
          continue;
        }
        if (trial.a.fields[tid].area < hard) {
          rejected("preflightTargetArea");
          continue;
        }
        for (const donor of new Set(changed.map((p) => r.a.id[p]))) {
          const old = r.a.fields[donor],
            surviving = new Set();
          for (let j = r.a.off[donor]; j < r.a.off[donor + 1]; j++) {
            const p = r.a.od[j];
            if (cm[p] === old.color) surviving.add(trial.a.id[p]);
          }
          if (surviving.size > 1) {
            rejected("preflightSplitDonor");
            invalid = true;
            break;
          }
          donors.set(donor, surviving);
          for (const next of surviving) {
            if (trial.a.fields[next].area < hard) {
              rejected("preflightDonorArea");
              invalid = true;
              break;
            }
            if (options.labelRepair || !r.quality.fields[donor].unresolvedLabel)
              selected.add(next);
          }
          if (invalid) break;
        }
        if (invalid) continue;
        const selectedLabels = refresh.labels(trial, selected);
        if (selectedLabels.some((l) => l.unresolved)) {
          rejected("preflightLabel");
          continue;
        }
        if (
          refresh.quality &&
          (!options.labelRepair || options.eyeHighlightRepair)
        ) {
          // Brush measurements do not depend on placing unrelated numbers.
          // This is the SAME full raster brush algorithm, with selected glyphs;
          // its incomplete coverage is never published or used for export.
          const local = refresh.quality(trial, selectedLabels),
            target = local.fields[tid];
          if (
            options.labelRepair
              ? blockingReasons(
                  target,
                  r.brushMm || 1,
                  trial.a.fields[tid].area,
                ).length > 0
              : target.maxInscribedDiameterMm < (r.brushMm || 1) ||
                target.brushInaccessibleFraction > 0.15
          ) {
            rejected("preflightTargetBrush");
            continue;
          }
          for (const [donor, surviving] of donors)
            for (const next of surviving) {
              const nq = local.fields[next],
                oq = r.quality.fields[donor];
              if (
                options.labelRepair
                  ? blockingReasons(
                      nq,
                      r.brushMm || 1,
                      trial.a.fields[next].area,
                    ).length > 0
                  : nq.brushInaccessibleFraction >
                    (oq.brushInaccessibleFraction || 0) + 0.01
              ) {
                rejected("preflightDonorBrush");
                invalid = true;
                break;
              }
            }
          if (invalid) continue;
        }
      }
      refresh(trial);
      // A protected component may not be enlarged indirectly by bridging into
      // another component of the same paint, even without repainting its pixels.
      if (
        [...protectedFields].some(
          (id) =>
            trial.a.fields[trial.a.id[r.a.pos[id]]].area !==
            r.a.fields[id].area,
        )
      ) {
        rejected("manualComponent");
        continue;
      }
      const metrics = microfieldMetricsFromFacets(trial, trial.a),
        tid = trial.a.id[part.seed],
        q = trial.quality.fields[tid];
      if (
        trial.a.fields[tid].area < hard ||
        q.unresolvedLabel ||
        (options.labelRepair
          ? blockingReasons(q, r.brushMm || 1, trial.a.fields[tid].area)
              .length > 0
          : q.maxInscribedDiameterMm < (r.brushMm || 1) ||
            q.brushInaccessibleFraction > 0.15)
      ) {
        rejected("targetQuality");
        continue;
      }
      if (
        metrics.nonManualSingletons > before.nonManualSingletons ||
        (options.labelRepair
          ? metrics.remainingHardMicrofields > before.remainingHardMicrofields
          : metrics.remainingHardMicrofields >= before.remainingHardMicrofields)
      ) {
        rejected("microfields");
        continue;
      }
      if (important.some((v) => trial.cm[v.seed] !== v.color)) {
        rejected("featureAnchor");
        continue;
      }
      const touched = new Set(changed.map((p) => r.a.id[p]));
      let valid = true;
      for (const donor of touched) {
        const old = r.a.fields[donor],
          surviving = new Set();
        for (let j = r.a.off[donor]; j < r.a.off[donor + 1]; j++) {
          const p = r.a.od[j];
          if (cm[p] === old.color) surviving.add(trial.a.id[p]);
        }
        if (surviving.size > 1) {
          rejected("splitDonor");
          valid = false;
          break;
        }
        for (const next of surviving) {
          const nq = trial.quality.fields[next],
            oq = r.quality.fields[donor];
          if (
            (!oq.unresolvedLabel && nq.unresolvedLabel) ||
            trial.a.fields[next].area < hard ||
            (options.labelRepair
              ? blockingReasons(nq, r.brushMm || 1, trial.a.fields[next].area)
                  .length > 0
              : nq.brushInaccessibleFraction >
                (oq.brushInaccessibleFraction || 0) + 0.01)
          ) {
            rejected("donorQuality");
            valid = false;
            break;
          }
        }
      }
      const afterTail = terminalTails(trial);
      if (
        (afterTail.has(tid) && (!options.labelRepair || !beforeTail.has(id))) ||
        afterTail.size > beforeTail.size
      ) {
        rejected("tails");
        valid = false;
      }
      // Check all previously readable fields; contour junctions can change labels.
      if (
        r.labels.some(
          (l) =>
            !l.unresolved &&
            trial.quality.fields[trial.a.id[r.a.pos[l.r]]].unresolvedLabel,
        )
      ) {
        rejected("neighborLabel");
        valid = false;
      }
      if (!valid) continue;
      if (options.labelRepair) {
        const ref = r.repairReferenceCM || r.cm;
        let pixels = 0,
          cost = 0,
          semanticCost = 0,
          localCost = 0;
        for (let p = 0; p < cm.length; p++) {
          if (cm[p] !== ref[p]) {
            const d = Math.sqrt(P.delta2(r.pal[ref[p]].l, r.pal[cm[p]].l));
            pixels++;
            cost += d;
            semanticCost += r.pri?.[p] >= 3 ? d * 4 : 0;
          }
          if (cm[p] !== r.cm[p])
            localCost += Math.sqrt(P.delta2(r.pal[r.cm[p]].l, r.pal[cm[p]].l));
        }
        if (
          pixels > Math.floor(cm.length * 0.08) ||
          cost / cm.length > 2.4 ||
          semanticCost / cm.length > 1.2 ||
          localCost / cm.length > 0.08 ||
          localCost * (10 / r.px) ** 2 > 500
        ) {
          rejected("budget");
          continue;
        }
        c.cost = localCost;
        trial.repairState = {
          ...(r.repairState || {}),
          pixels,
          cost,
          semanticCost,
        };
      }
      Object.assign(r, trial);
      if (shapeSession?.r === r) {
        shapeSession.context = null;
        shapeSession.features = null;
      }
      return {
        seed: part.seed,
        tag: part.tag,
        pixels: changed.length,
        cost: c.cost,
      };
    }
    return null;
  }
  function repairEyeHighlights(r, measure, refresh) {
    const seeds = r.a.fields
      .filter(
        (f) =>
          isEyeHighlight(r, f.id) && r.quality.fields[f.id].unresolvedLabel,
      )
      .map((f) => r.a.pos[f.id]);
    const attempts = [],
      previous = shapeSession;
    // Reuse only within this synchronous, unchanged map. Unlike the final
    // fallback, eye preservation keeps its original complete search budget.
    const session = {
      r,
      context: null,
      features: null,
      trials: 0,
      maxTrials: Infinity,
      exhausted: false,
    };
    shapeSession = session;
    try {
      for (const seed of seeds) {
        const id = r.a.id[seed];
        if (!isEyeHighlight(r, id) || !r.quality.fields[id].unresolvedLabel)
          continue;
        const diagnostics = {};
        const result = growSemanticMicrofield(
          r,
          { seed, tag: 15 },
          (session.features ||= featureInstances(r)),
          measure,
          refresh,
          { labelRepair: true, eyeHighlightRepair: true, diagnostics },
        );
        attempts.push({ seed, result, diagnostics });
      }
    } finally {
      shapeSession = previous;
    }
    return attempts;
  }
  // Final fallback after admissible merges are exhausted. Retain the paint
  // and fix a small local part of its shape rather than erase a high-contrast
  // component. Uses the same exact QA and budget checks as catchlight repair.
  function repairUnreadableFields(
    r,
    measure,
    refresh,
    progress = () => {},
    options = {},
  ) {
    const maxTrials = options.maxTrials ?? 128;
    if (!Number.isInteger(maxTrials) || maxTrials < 0)
      throw Error("Invalid shape repair work budget");
    refresh(r);
    r.repairReferenceCM ||= r.cm.slice();
    const seeds = r.a.fields
      .filter((f) => r.quality.fields[f.id].unresolvedLabel)
      .sort((a, b) => a.area - b.area)
      .map((f) => r.a.pos[f.id]);
    const attempts = [],
      previous = shapeSession;
    const session = {
      r,
      context: null,
      trials: 0,
      maxTrials,
      exhausted: false,
    };
    shapeSession = session;
    let processed = 0;
    try {
      for (const [index, seed] of seeds.entries()) {
        progress(index, seeds.length);
        const id = r.a.id[seed];
        if (!r.quality.fields[id].unresolvedLabel) continue;
        const diagnostics = {};
        const result = growSemanticMicrofield(
          r,
          { seed, tag: r.a.fields[id].priority },
          (shapeSession.features ||= featureInstances(r)),
          measure,
          refresh,
          {
            labelRepair: true,
            diagnostics,
            onProgress: (done, total) =>
              progress(index, seeds.length, done, total),
          },
        );
        attempts.push({ seed, result, diagnostics });
        if (session.exhausted) break;
        processed = index + 1;
      }
      progress(session.exhausted ? processed : seeds.length, seeds.length);
    } finally {
      shapeSession = previous;
    }
    return {
      attempts,
      accepted: attempts.filter((a) => a.result).length,
      state: r.repairState,
      trials: session.trials,
      stopReason: session.exhausted ? "trialLimit" : "complete",
      remainingFields: session.exhausted ? seeds.length - processed : 0,
    };
  }
  function resolveMicrofields(r, measure, refresh) {
    refresh(r);
    const before = microfieldMetrics(r),
      features = featureInstances(r),
      grown = [],
      failedFeatures = [],
      deferMerge = new Uint8Array(r.cm.length),
      exceptions = [];
    const hard = 2.75 * (r.px / 10) ** 2;
    const readableSeeds = r.labels
      .filter((l) => !l.unresolved)
      .map((l) => r.a.pos[l.r]);
    // MERGE first. A tag, contrast, or largest component alone is not evidence
    // of feature loss. Singleton fields always merge, including semantic ones.
    for (const feature of features.filter(
      (f) => f.supported && f.kind === 100 && f.parts.length >= 2,
    ))
      for (const part of feature.parts) {
        if (![12, 15].includes(part.tag)) continue;
        const f = r.a.fields[r.a.id[part.seed]];
        if (f.area <= 1 || f.area >= hard) continue;
        if (
          r.a.od
            .subarray(r.a.off[f.id], r.a.off[f.id + 1])
            .some((p) => r.protect?.[p])
        )
          continue;
        // Only defer a multi-pixel, unique eye component when every neighboring
        // paint would remove its distinct appearance. Tonal siblings merge first.
        const alternatives = [...f.neighbors.keys()].some(
          (id) =>
            Math.sqrt(
              P.delta2(r.pal[f.color].l, r.pal[r.a.fields[id].color].l),
            ) <= 20,
        );
        const sibling = feature.pixels.some(
          (p) =>
            r.a.id[p] !== f.id &&
            r.pri[p] === part.tag &&
            Math.sqrt(P.delta2(r.pal[f.color].l, r.pal[r.cm[p]].l)) <= 12,
        );
        if (!alternatives && !sibling) {
          deferMerge[part.seed] = 1;
          exceptions.push({ part, feature: feature.id });
        }
      }
    const options = {
      px: r.px,
      pri: r.pri,
      protect: r.protect,
      originalCM: r.originalCM,
      sourceRGB: r.sourceRGB,
      resolveHardMicrofields: true,
    };
    const first = P.microfieldCleanup(r.cm, r.W, r.H, r.pal, {
      ...options,
      deferMerge,
    });
    refresh(r);
    const survivingFeatures = featureInstances(r);
    for (const { part, feature } of exceptions) {
      const f = r.a.fields[r.a.id[part.seed]];
      if (f.area >= hard) continue;
      const step = growSemanticMicrofield(
        r,
        part,
        survivingFeatures,
        measure,
        refresh,
      );
      if (step) grown.push({ ...step, feature });
      else failedFeatures.push(part);
    }
    // Failure to grow is never an image-generation error. Remove the deferral
    // and choose the best merge, including across automatic semantic classes.
    const fallback = P.microfieldCleanup(r.cm, r.W, r.H, r.pal, options);
    refresh(r);
    r.repairReferenceCM ||= r.cm.slice();
    const eyeHighlights = repairEyeHighlights(r, measure, refresh);
    const after = microfieldMetrics(r),
      newUnresolvedLabels = readableSeeds.filter(
        (p) => r.quality.fields[r.a.id[p]].unresolvedLabel,
      ).length;
    const warnings = [];
    if (failedFeatures.length) warnings.push("growFallbackToMerge");
    if (after.remainingHardMicrofields)
      warnings.push("noAdmissibleMicrofieldMerge");
    if (newUnresolvedLabels) warnings.push("neighborLabelNeedsRepair");
    return {
      before,
      after,
      eyeHighlights,
      repairState: r.repairState,
      newUnresolvedLabels,
      warnings,
      resolvedByMerge: first.merged + fallback.merged,
      semanticResolvedByMerge: first.semanticMerged + fallback.semanticMerged,
      resolvedByGrow: grown.length,
      resolvedByReshape: 0,
      grown,
      failedFeatures,
      growAttempts: exceptions.length,
      manualConflicts: after.manualConflicts,
    };
  }
  const reasons = [
    "hardMicrofield",
    "wholeFieldUnpaintable",
    "brushMeasurementUncertain",
    "unresolvedLabel",
    "belowMinArea",
    "brushTooNarrow",
    "brushInaccessible",
    "thinTail",
    "terminalTail",
    "longThinStrip",
    "narrowNeck",
    "semanticConflict",
    "mixedSemanticField",
    "manualProtectionConflict",
    "changeBudgetExceeded",
    "noSafeMerge",
    "fidelityExceeded",
  ];
  function terminalTails(r, selected = null, options = {}) {
    const found = new Set(),
      { a, W, H, px } = r,
      brush = r.brushMm || 1;
    found.seeds = {};
    if (10 / px >= brush) return found;
    const limit = Math.ceil((2 * brush * px) / 10),
      id = a.id;
    const adjacent = (i) =>
      [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W].filter(
        (n) => n >= 0 && n < W * H && id[n] === id[i],
      );
    const local = selected !== null && options.fullScan !== true;
    for (
      let j = local ? a.off[selected] : 0;
      j < (local ? a.off[selected + 1] : id.length);
      j++
    ) {
      const i = local ? a.od[j] : j;
      if (
        (selected !== null && id[i] !== selected) ||
        found.has(id[i]) ||
        a.D[i] > 0.5 ||
        adjacent(i).length !== 1
      )
        continue;
      let current = i,
        previous = -1,
        length = 0;
      while (length < limit && a.D[current] <= 0.5) {
        const next = adjacent(current).filter((n) => n !== previous);
        if (next.length !== 1) break;
        length++;
        previous = current;
        current = next[0];
      }
      if (length >= limit) {
        found.add(id[i]);
        found.seeds[id[i]] = i;
      }
    }
    return found;
  }
  function diagnose(r, blocked = {}) {
    const counts = Object.fromEntries(reasons.map((k) => [k, 0])),
      overlap = {},
      tails = r.quality.widthMetricReliable ? terminalTails(r) : new Set();
    const fields = r.quality.fields.map((f) => {
      const baseBlocking = blockingReasons(
        f,
        r.brushMm || 1,
        r.a.fields[f.id].area,
      );
      const flags = [...baseBlocking];
      if (f.belowMinArea) flags.push("belowMinArea");
      if (tails.has(f.id)) flags.push("thinTail");
      if (f.terminalTail) flags.push("terminalTail");
      if (f.longThinStrip) flags.push("longThinStrip");
      if (f.narrowNeck === true) flags.push("narrowNeck");
      if (r.quality.widthMetricReliable) {
        if (
          f.maxInscribedDiameterMm < (r.brushMm || 1) &&
          f.brushCore?.status !== "fits"
        )
          flags.push("brushTooNarrow");
        if (f.brushInaccessibleFraction > 0.15) flags.push("brushInaccessible");
      }
      if (flags.length) {
        const tags = new Set();
        let manual = false;
        for (let j = r.a.off[f.id]; j < r.a.off[f.id + 1]; j++) {
          const i = r.a.od[j];
          tags.add(r.pri?.[i] >= 3 ? r.pri[i] : 0);
          manual ||= !!r.protect?.[i];
        }
        if (tags.size > 1) flags.push("mixedSemanticField");
        if (manual && baseBlocking.length)
          flags.push("manualProtectionConflict");
        flags.push(...(blocked[f.id] || []).filter((k) => !flags.includes(k)));
        for (const k of flags) counts[k]++;
        const key = flags.slice().sort().join(" + ");
        overlap[key] = (overlap[key] || 0) + 1;
      }
      // Area and local brush-opening defects are advisory: a pointed brush
      // can reach a short tail. Only whole-field inaccessibility blocks here.
      const blocking = baseBlocking;
      return {
        id: f.id,
        reasons: flags,
        blocking,
        warnings: flags.filter((k) => !blocking.includes(k)),
      };
    });
    return {
      total: fields.filter((f) => f.reasons.length).length,
      blockingTotal: fields.filter((f) => f.blocking.length).length,
      warningOnlyTotal: fields.filter(
        (f) => f.reasons.length && !f.blocking.length,
      ).length,
      counts,
      overlap,
      fields,
      brushKnown: r.quality.widthMetricReliable,
      tailSeeds: tails.seeds || {},
    };
  }
  // Candidate union uses the same polygon builder, glyph metrics, margin and
  // rotations as export. Preserve surrounding colors and semantic classes:
  // a binary mask loses shared-chain junctions and can overestimate glyph fit.
  function unionQuality(r, ids, color, measure) {
    const boxes = ids.map((id) => r.a.fields[id].bbox);
    // A distant, already fitted recipient glyph is a constructive fit proof:
    // union only adds pixels. Full-batch export geometry remains authoritative.
    const source = boxes[0],
      reach = ((r.toleranceMm || 0) * r.px) / 10 + 3;
    for (const recipient of ids.slice(1)) {
      const label = r.labels?.find((l) => l.r === recipient),
        q = r.quality.fields[recipient];
      if (
        !label ||
        label.unresolved ||
        q.maxInscribedDiameterMm < (r.brushMm || 1)
      )
        continue;
      const radius =
        Math.max(label.font * String(label.text).length, label.font) + reach;
      const distant =
        label.x + radius < source[0] ||
        label.x - radius > source[2] ||
        label.y + radius < source[1] ||
        label.y - radius > source[3];
      if (!distant || r.a.fields[recipient].area < 20000) continue;
      const areaMm2 = ids.reduce(
        (n, id) => n + r.quality.fields[id].areaMm2,
        0,
      );
      return {
        ...q,
        areaMm2,
        belowMinArea: areaMm2 < (r.quality.paintabilityBudget?.minAreaMm2 || 0),
        fitMarginMm: label.fitMarginMm ?? 0,
        unresolvedLabel: false,
        candidateEstimate: true,
      };
    }
    const x0 = Math.min(...boxes.map((b) => b[0])) - 1,
      y0 = Math.min(...boxes.map((b) => b[1])) - 1,
      W = Math.max(...boxes.map((b) => b[2])) - x0 + 2,
      H = Math.max(...boxes.map((b) => b[3])) - y0 + 2;
    const cm = new Uint16Array(W * H).fill(256),
      pri = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const xx = x + x0,
          yy = y + y0;
        if (xx < 0 || xx >= r.W || yy < 0 || yy >= r.H) continue;
        const i = yy * r.W + xx,
          k = y * W + x;
        cm[k] = r.cm[i];
        pri[k] = r.pri?.[i] || 0;
      }
    let seed = 0;
    for (const id of ids)
      for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
        const i = r.a.od[j],
          k = (Math.floor(i / r.W) - y0) * W + (i % r.W) - x0;
        cm[k] = color;
        pri[k] = r.pri?.[i] || 0;
        seed = k;
      }
    const a = P.facets(cm, W, H, pri),
      id = a.id[seed],
      g = P.geometry(a, W, H, ((r.toleranceMm || 0) * r.px) / 10),
      labels = P.labels(
        a,
        g,
        cm,
        r.num,
        r.px,
        measure,
        {},
        r.minFontPt || 4.5,
        new Set([id]),
      ),
      q = P.quality(a, labels, r.px, r.brushMm || 1, {
        minAreaMm2: r.quality.paintabilityBudget?.minAreaMm2 || 0,
      });
    q.fields[id].thinTail = terminalTails(
      {
        a,
        W,
        H,
        px: r.px,
        brushMm: r.brushMm,
      },
      id,
    ).has(id);
    q.fields[id].fitMarginMm =
      labels.find((l) => l.r === id)?.fitMarginMm ?? -1;
    return q.fields[id];
  }
  function blockingReasons(q, brush = 1, areaPixels) {
    return [
      q.unresolvedLabel ? "unresolvedLabel" : null,
      areaPixels === 1 || q.areaMm2 < 2.75 ? "hardMicrofield" : null,
      q.brushInaccessibleFraction >= 0.99 &&
      q.maxInscribedDiameterMm < brush &&
      q.brushCore?.status === "tooNarrow"
        ? "wholeFieldUnpaintable"
        : null,
      q.brushInaccessibleFraction >= 0.99 &&
      q.maxInscribedDiameterMm < brush &&
      !["fits", "tooNarrow"].includes(q.brushCore?.status)
        ? "brushMeasurementUncertain"
        : null,
    ].filter(Boolean);
  }
  // Protect a feature's dominant part, not every tonal connected component.
  const preservesFeature = P.preservesFeature;
  function evaluateLocalMerge(
    r,
    ids,
    color,
    measure,
    cost = 0,
    semanticCost = 0,
    features = featureInstances(r),
    policy = {},
  ) {
    const before = ids.map((id) => r.quality.fields[id]),
      manualConflict = ids.some((id) => {
        for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++)
          if (r.protect?.[r.a.od[j]]) return true;
        return false;
      }),
      featurePreserved =
        preservesFeature(r, ids[0], color, features) &&
        P.preservesMeasuredFeatures(
          r,
          r.a.od.subarray(r.a.off[ids[0]], r.a.off[ids[0] + 1]),
          color,
        ) &&
        !(
          isEyeHighlight(r, ids[0]) &&
          r.pal[r.a.fields[ids[0]].color].l[0] - r.pal[color].l[0] >= 12
        ),
      after = unionQuality(r, ids, color, measure),
      blockingBefore = before.flatMap((q, i) =>
        blockingReasons(q, r.brushMm || 1, r.a.fields[ids[i]].area),
      ),
      blockingAfter = blockingReasons(after, r.brushMm || 1),
      labelFitMarginBefore = Math.min(
        ...ids.map(
          (id) => r.labels?.find((l) => l.r === id)?.fitMarginMm ?? -1,
        ),
      ),
      labelFitMarginAfter = after.fitMarginMm,
      warnings = (q) => ({
        belowMinArea: !!q.belowMinArea,
        thinTail: !!q.thinTail,
        brushInaccessible: q.brushInaccessibleFraction,
      }),
      warningPenalty =
        (after.belowMinArea ? 0.2 : 0) +
        (after.thinTail ? 0.2 : 0) +
        0.5 * (after.brushInaccessibleFraction || 0),
      brushGain =
        before.reduce((sum, q) => sum + (q.inaccessibleAreaMm2 || 0), 0) -
        (after.inaccessibleAreaMm2 || 0),
      contact = ids
        .slice(1)
        .reduce(
          (sum, id) => sum + (r.a.fields[ids[0]].neighbors.get(id) || 0),
          0,
        ),
      geometryGain = contact / Math.max(1, r.a.fields[ids[0]].perimeter);
    const sourceEvidence = P.regionSourceEvidence(
      r,
      r.a.od.subarray(r.a.off[ids[0]], r.a.off[ids[0] + 1]),
      color,
    );
    return P.evaluateRegionChange({
      before,
      after,
      blockingBefore,
      blockingAfter,
      warningsBefore: before.map(warnings),
      warningsAfter: warnings(after),
      labelFitMarginBefore,
      labelFitMarginAfter,
      fidelityCost: cost,
      semanticCost,
      warningPenalty,
      geometryGain,
      brushGain,
      manualConflict,
      featurePreserved,
      sourceEvidence,
      fidelityMean: cost / Math.max(1, r.a.fields[ids[0]].area),
      semanticPenalty: cost / 100 + semanticCost / Math.max(1, r.cm.length),
      labelReward: 0.5 * Math.max(0, labelFitMarginAfter),
      shapeReward: 0.2 * geometryGain,
      advisoryCleanup: !!policy.ordinaryCleanup && brushGain >= -1e-7,
      sourceLimits: policy.ordinaryCleanup
        ? { maxMeanLoss: 1, maxBoundaryMean: 5 }
        : undefined,
      requireResolvedUnion: policy.ordinaryCleanup || !policy.consolidation,
    });
  }
  function repairBatch(r, measure, state = {}, policy = {}) {
    return repairBatchWithDiagnosis(r, measure, state, policy, diagnose(r));
  }
  // Only the synchronous consolidation loop may reuse its current diagnosis.
  function repairBatchWithDiagnosis(
    r,
    measure,
    state,
    policy,
    diagnosis,
    sourceAccount = null,
  ) {
    state.pixels ||= 0;
    state.cost ||= 0;
    state.semanticCost ||= 0;
    const blocked = {},
      candidateRejections = {},
      accepted = [],
      ledger = sourceAccount || P.sourceLedger(r),
      touched = new Set(),
      features = featureInstances(r),
      ref = r.repairReferenceCM || r.originalCM || r.cm,
      labs = r.pal.map((p) => p.l || P.lab(p.c)),
      maxPixels = Math.floor(r.cm.length * 0.08);
    // Recompute the final-map budget, including projects saved by older repair versions.
    state.pixels = 0;
    state.cost = 0;
    state.semanticCost = 0;
    for (let i = 0; i < r.cm.length; i++)
      if (r.cm[i] !== ref[i]) {
        const d = Math.sqrt(P.delta2(labs[ref[i]], labs[r.cm[i]]));
        state.pixels++;
        state.cost += d;
        state.semanticCost += (r.pri?.[i] >= 3 ? 4 : 0) * d;
      }
    let candidateColor = null;
    const reject = (id, reason, detail = {}) => {
      (candidateRejections[id] ||= []).push({
        color: candidateColor,
        reason,
        ...detail,
      });
      blocked[id] ||= [];
      if (!blocked[id].includes(reason)) blocked[id].push(reason);
    };
    for (const issue of diagnosis.fields
      .filter(
        (f) =>
          (policy.ordinaryCleanup
            ? !f.blocking.length &&
              r.quality.fields[f.id].belowMinArea &&
              r.a.fields[f.id].priority < 3
            : f.blocking.some((k) => k !== "brushMeasurementUncertain")) &&
          (!policy.consolidation ||
            f.blocking.includes("unresolvedLabel") ||
            f.blocking.includes("hardMicrofield")),
      )
      .sort(
        (a, b) =>
          (policy.consolidation
            ? Number(b.blocking.includes("unresolvedLabel")) -
              Number(a.blocking.includes("unresolvedLabel"))
            : 0) || r.a.fields[a.id].area - r.a.fields[b.id].area,
      )) {
      const f = r.a.fields[issue.id];
      if (
        policy.ordinaryCleanup &&
        (!r.sourceRGB ||
          (state.ordinaryPixels || 0) + f.area > r.cm.length * 0.005)
      )
        continue;
      if (touched.has(f.id)) continue;
      if (state.rejectedSeeds?.some((i) => r.a.id[i] === f.id)) {
        reject(f.id, "noSafeMerge");
        continue;
      }
      if (issue.reasons.includes("manualProtectionConflict")) continue;
      let winner = null;
      const colors = [
        ...new Set([...f.neighbors.keys()].map((id) => r.a.fields[id].color)),
      ];
      for (const color of colors) {
        candidateColor = color;
        if (
          state.rejectedCandidates?.some(
            (v) => r.a.id[v.seed] === f.id && v.color === color,
          )
        )
          continue;
        const ids = [
          f.id,
          ...[...f.neighbors.keys()].filter(
            (id) => r.a.fields[id].color === color,
          ),
        ];
        if (
          policy.ordinaryCleanup &&
          (ids.some((id) => r.a.fields[id].priority >= 3) ||
            Math.sqrt(P.delta2(labs[f.color], labs[color])) > 6)
        )
          continue;
        if (ids.some((id) => touched.has(id))) continue;
        let cost = 0,
          semanticCost = 0,
          changedPixelDelta = 0,
          sourceLossSquared = 0,
          sourcePeakLoss = 0,
          safe = true;
        const hasSource = r.sourceRGB?.length === r.cm.length * 3;
        for (const id of ids)
          for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++)
            if (r.protect?.[r.a.od[j]]) safe = false;
        if (!safe) {
          reject(f.id, "manualProtectionConflict");
          continue;
        }
        for (let j = r.a.off[f.id]; j < r.a.off[f.id + 1]; j++) {
          const i = r.a.od[j],
            tag = r.pri?.[i] >= 3 ? r.pri[i] : 0,
            d = Math.max(
              Math.sqrt(P.delta2(labs[ref[i]], labs[color])),
              r.originalCM
                ? Math.max(
                    0,
                    Math.sqrt(P.delta2(labs[r.originalCM[i]], labs[color])) -
                      Math.sqrt(P.delta2(labs[r.originalCM[i]], labs[r.cm[i]])),
                  )
                : 0,
            );
          // Judge a region against the actual photograph, not just the distance
          // between its two paints. Positive loss only: improvements elsewhere
          // must not cancel damage. RMS retains sensitivity to outliers; the
          // ordinary 64 ceiling also remains a hard per-pixel guard.
          let sourceLoss = 0;
          if (hasSource) {
            const lab = P.lab(
                Array.from(r.sourceRGB.subarray(i * 3, i * 3 + 3)),
              ),
              distance = (c) => Math.sqrt(P.delta2(lab, labs[c]));
            sourceLoss = Math.max(
              0,
              distance(color) - distance(ref[i]),
              distance(color) - distance(r.cm[i]),
            );
            sourceLossSquared += (sourceLoss / (tag ? 24 : 64)) ** 2;
            sourcePeakLoss = Math.max(sourcePeakLoss, sourceLoss);
          }
          if (
            hasSource
              ? sourceLoss > (policy.ordinaryCleanup ? 1 : 64)
              : d > (tag ? 24 : 64)
          ) {
            reject(f.id, "fidelityExceeded", {
              basis: hasSource ? "sourcePeakLoss" : "paletteDistance",
              loss: hasSource ? sourceLoss : d,
            });
            safe = false;
            break;
          }
          const increment =
            Math.sqrt(P.delta2(labs[ref[i]], labs[color])) -
            Math.sqrt(P.delta2(labs[ref[i]], labs[r.cm[i]]));
          cost += increment;
          semanticCost += tag ? increment * 4 : 0;
          changedPixelDelta +=
            Number(color !== ref[i]) - Number(r.cm[i] !== ref[i]);
        }
        if (!safe) continue;
        if (hasSource && sourceLossSquared / f.area > 1) {
          reject(f.id, "fidelityExceeded", {
            basis: "sourcePositiveLossRms",
            normalizedRms: Math.sqrt(sourceLossSquared / f.area),
            peakLoss: sourcePeakLoss,
          });
          continue;
        }
        // Budget flags report candidate rejection, not proof that budget is the
        // only possible obstacle. Avoid expensive geometry for forbidden edits.
        if (
          state.pixels + changedPixelDelta > maxPixels ||
          cost / r.cm.length > 0.08 ||
          (state.cost + cost) / r.cm.length > 2.4 ||
          (state.semanticCost + semanticCost) / r.cm.length > 1.2
        ) {
          reject(f.id, "changeBudgetExceeded");
          continue;
        }
        const sourceProposal = ledger.preview(
          r.a.od.subarray(r.a.off[f.id], r.a.off[f.id + 1]),
          color,
        );
        if (!sourceProposal.admissible) {
          reject(f.id, "changeBudgetExceeded", { basis: "sharedSourceLoss" });
          continue;
        }
        const evaluation = evaluateLocalMerge(
          r,
          ids,
          color,
          measure,
          cost,
          semanticCost,
          features,
          policy,
        );
        if (!evaluation.featurePreserved) {
          reject(f.id, "semanticConflict");
          continue;
        }
        if (!evaluation.admissible) {
          reject(f.id, "noSafeMerge", {
            blockingAfter: evaluation.blockingAfter,
            labelFitMarginAfter: evaluation.labelFitMarginAfter,
          });
          continue;
        }
        if (!winner || evaluation.score < winner.score)
          winner = {
            color,
            ids,
            cost,
            semanticCost,
            changedPixelDelta,
            sourceProposal,
            ...evaluation,
          };
      }
      candidateColor = null;
      if (!winner) {
        reject(f.id, "noSafeMerge");
        continue;
      }
      ledger.apply(winner.sourceProposal);
      for (let j = r.a.off[f.id]; j < r.a.off[f.id + 1]; j++)
        r.cm[r.a.od[j]] = winner.color;
      // Freeze neighbours for this batch: no decisions on obsolete geometry.
      for (const id of winner.ids) {
        touched.add(id);
        for (const n of r.a.fields[id].neighbors.keys()) touched.add(n);
      }
      state.pixels += winner.changedPixelDelta;
      state.cost += winner.cost;
      state.semanticCost += winner.semanticCost;
      if (policy.ordinaryCleanup)
        state.ordinaryPixels = (state.ordinaryPixels || 0) + f.area;
      accepted.push({
        field: f.id,
        affectedFields: [
          ...new Set(
            winner.ids.flatMap((id) => [
              id,
              ...r.a.fields[id].neighbors.keys(),
            ]),
          ),
        ],
        operation: "merge",
        ordinaryCleanup: !!policy.ordinaryCleanup,
        color: winner.color,
        labelFitMarginBefore: winner.labelFitMarginBefore,
        labelFitMarginAfter: winner.labelFitMarginAfter,
        pixels: f.area,
        changedPixelDelta: winner.changedPixelDelta,
        problemBefore: issue.reasons,
        problemAfter:
          winner.after.brushInaccessibleFraction > 0.15
            ? ["brushInaccessible"]
            : [],
        fidelityCost: winner.cost,
        semanticCost: winner.semanticCost,
        geometryGain: {
          unresolvedLabels: winner.before.filter((q) => q.unresolvedLabel)
            .length,
          inaccessibleAreaMm2:
            winner.before.reduce(
              (s, q) => s + (q.inaccessibleAreaMm2 || 0),
              0,
            ) - winner.after.inaccessibleAreaMm2,
        },
      });
    }
    return {
      accepted,
      blocked,
      candidateRejections,
      state,
      sourceBudget: ledger.report(),
    };
  }
  // Full export geometry, including neighbours, is the authority after a batch.
  // Roll back individual disjoint merges before checking convergence/invariants.
  function validateBatch(r, saved, step, refresh, policy = {}) {
    return validateBatchWithDiagnosis(
      r,
      saved,
      step,
      refresh,
      policy,
      diagnose(saved),
    );
  }
  function validateBatchWithDiagnosis(r, saved, step, refresh, policy, old) {
    refresh(r);
    const now = diagnose(r),
      newBlockers = old.fields
        .filter(
          (f) =>
            !f.blocking.length &&
            now.fields[r.a.id[saved.a.pos[f.id]]].blocking.length,
        )
        .map((f) => f.id),
      retained = [],
      rejected = [];
    for (const change of step.accepted) {
      const bad =
        (!policy.consolidation &&
          now.fields[r.a.id[saved.a.pos[change.field]]].blocking.length) ||
        newBlockers.some((id) => change.affectedFields?.includes(id));
      if (!bad) {
        change.labelFitMarginAfter =
          r.labels.find((l) => l.r === r.a.id[saved.a.pos[change.field]])
            ?.fitMarginMm ?? -1;
        retained.push(change);
        continue;
      }
      for (
        let j = saved.a.off[change.field];
        j < saved.a.off[change.field + 1];
        j++
      ) {
        const i = saved.a.od[j];
        r.cm[i] = saved.cm[i];
      }
      rejected.push({ ...change, rejection: "newBlockingGeometry" });
      step.state.pixels -= change.changedPixelDelta ?? change.pixels;
      step.state.cost -= change.fidelityCost;
      step.state.semanticCost -= change.semanticCost;
      if (change.ordinaryCleanup) step.state.ordinaryPixels -= change.pixels;
      (step.state.rejectedCandidates ||= []).push({
        seed: saved.a.pos[change.field],
        color: change.color,
      });
    }
    if (rejected.length) refresh(r);
    const after = rejected.length ? diagnose(r) : now,
      beforeMicro = microfieldMetricsFromFacets(saved, saved.a),
      afterMicro = microfieldMetricsFromFacets(r, r.a);
    const createsBlocker = old.fields.some(
      (f) =>
        !f.blocking.length &&
        after.fields[r.a.id[saved.a.pos[f.id]]].blocking.length,
    );
    const oldContrastFailures = new Set(
      P.semanticContrastFailures(saved.semanticEvidence, saved.cm, saved.pal),
    );
    const invariant =
      P.semanticContrastFailures(r.semanticEvidence, r.cm, r.pal).every((i) =>
        oldContrastFailures.has(i),
      ) &&
      afterMicro.nonManualSingletons <= beforeMicro.nonManualSingletons &&
      afterMicro.remainingHardMicrofields <=
        beforeMicro.remainingHardMicrofields;
    if (
      createsBlocker ||
      !invariant ||
      (policy.ordinaryCleanup
        ? after.blockingTotal > old.blockingTotal || r.a.n >= saved.a.n
        : after.blockingTotal >= old.blockingTotal)
    ) {
      r.cm.set(saved.cm);
      const rejectedCandidates = step.state.rejectedCandidates;
      Object.assign(step.state, saved.repairState);
      step.state.rejectedCandidates = rejectedCandidates;
      refresh(r);
      return {
        accepted: [],
        rejected: [...rejected, ...retained],
        reason: !invariant ? "microfieldInvariant" : "noBlockingImprovement",
      };
    }
    return { accepted: retained, rejected, reason: null };
  }
  function neckPath(r, id, options = {}) {
    if (options.fullGrid === true) return neckPathGrid(r, id);
    const f = r.a.fields[id],
      [x0, y0, x1, y1] = f.bbox,
      W = x1 - x0 + 1,
      H = y1 - y0 + 1;
    if (W * H >= r.cm.length * 0.8) return neckPathGrid(r, id);
    const ids = new Int32Array(W * H).fill(-1),
      D = new Float32Array(W * H),
      pixels = new Int32Array(f.area),
      off = new Int32Array(id + 2);
    for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
      const p = r.a.od[j],
        q = (Math.floor(p / r.W) - y0) * W + (p % r.W) - x0;
      ids[q] = id;
      D[q] = r.a.D[p];
      pixels[j - r.a.off[id]] = q;
    }
    off[id + 1] = pixels.length;
    const path = neckPathGrid(
      {
        ...r,
        W,
        H,
        cm: new Uint8Array(W * H),
        a: { id: ids, D, od: pixels, off },
      },
      id,
    );
    return (
      path?.map((q) => (Math.floor(q / W) + y0) * r.W + (q % W) + x0) ?? null
    );
  }
  // Executable whole-map reference. The local window preserves exact existing
  // distances, neighbor order, core order and path choice; no approximate QA.
  function neckPathGrid(r, id) {
    const N = r.cm.length,
      radius = ((r.brushMm || 1) * r.px) / 20,
      min = Math.ceil(
        Math.max(6.45, 4 * (r.brushMm || 1) ** 2) * (r.px / 10) ** 2,
      ),
      owner = new Int32Array(N),
      queue = new Int32Array(N),
      cores = [];
    const neighbors = (p) =>
      [
        p % r.W ? p - 1 : -1,
        p % r.W < r.W - 1 ? p + 1 : -1,
        p - r.W,
        p + r.W,
      ].filter((q) => q >= 0 && q < N && r.a.id[q] === id);
    let tag = 0;
    for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
      const seed = r.a.od[j];
      if (owner[seed] || r.a.D[seed] < radius) continue;
      tag++;
      let head = 0,
        tail = 1;
      queue[0] = seed;
      owner[seed] = tag;
      while (head < tail)
        for (const q of neighbors(queue[head++]))
          if (!owner[q] && r.a.D[q] >= radius) {
            owner[q] = tag;
            queue[tail++] = q;
          }
      if (tail >= min) cores.push({ tag, area: tail });
    }
    cores.sort((a, b) => b.area - a.area);
    if (cores.length < 2) return null;
    // Join the short pinches ignored by QA before choosing a repair path.
    const groups = Int32Array.from({ length: tag + 1 }, (_, i) => i),
      substantial = new Set(cores.map((c) => c.tag)),
      grown = new Int32Array(N),
      distance = new Uint32Array(N),
      shortGap = (2 * (r.brushMm || 1) * r.px) / 10;
    const root = (i) => {
      while (groups[i] !== i) {
        groups[i] = groups[groups[i]];
        i = groups[i];
      }
      return i;
    };
    let gh = 0,
      gt = 0;
    for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
      const p = r.a.od[j];
      if (substantial.has(owner[p])) {
        grown[p] = owner[p];
        queue[gt++] = p;
      }
    }
    while (gh < gt) {
      const p = queue[gh++];
      for (const q of neighbors(p)) {
        if (grown[q]) {
          if (distance[p] + distance[q] + 1 <= shortGap) {
            const x = root(grown[p]),
              y = root(grown[q]);
            if (x !== y) groups[y] = x;
          }
        } else if (distance[p] + 1 <= Math.ceil(shortGap / 2)) {
          grown[q] = grown[p];
          distance[q] = distance[p] + 1;
          queue[gt++] = q;
        }
      }
    }
    const first = root(cores[0].tag),
      targets = new Set(
        cores.filter((c) => root(c.tag) !== first).map((c) => c.tag),
      ),
      parent = new Int32Array(N).fill(-2);
    if (!targets.size) return null;
    let head = 0,
      tail = 0;
    for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++) {
      const p = r.a.od[j];
      if (substantial.has(owner[p]) && root(owner[p]) === first) {
        queue[tail++] = p;
        parent[p] = -1;
      }
    }
    while (head < tail) {
      const p = queue[head++];
      if (targets.has(owner[p])) {
        const path = [];
        for (let q = p; q >= 0; q = parent[q]) path.push(q);
        return path;
      }
      for (const q of neighbors(p))
        if (parent[q] === -2) {
          parent[q] = p;
          queue[tail++] = q;
        }
    }
    return null;
  }
  // Cheap component checks precede contour construction and glyph placement.
  function neckTopology(before, after, target, split) {
    if (
      after.a.n !== before.a.n + (split ? 1 : 0) ||
      (before.fieldBudget && after.a.n > before.fieldBudget.limit)
    )
      return null;
    const mapped = new Map(),
      locked = new Set();
    for (let p = 0; p < before.cm.length; p++) {
      const old = before.a.id[p];
      if (before.protect?.[p]) locked.add(old);
      if (before.cm[p] === after.cm[p]) {
        if (!mapped.has(old)) mapped.set(old, new Set());
        mapped.get(old).add(after.a.id[p]);
      } else if (before.pri?.[p] >= 3) return null;
    }
    if (
      mapped.size !== before.a.n ||
      new Set([...mapped.values()].flatMap((s) => [...s])).size !== after.a.n
    )
      return null;
    for (const [id, next] of mapped)
      if (next.size !== (split && id === target ? 2 : 1)) return null;
    for (const id of locked) {
      const next = [...mapped.get(id)][0];
      if (after.a.fields[next].area !== before.a.fields[id].area) return null;
      for (let j = before.a.off[id]; j < before.a.off[id + 1]; j++) {
        const p = before.a.od[j];
        if (before.cm[p] !== after.cm[p]) return null;
      }
    }
    return mapped;
  }
  // Shared final gate, also called by UI after its smoothing/real glyph refresh.
  function validateNeckRepair(
    before,
    after,
    target,
    split = false,
    color = before.a.fields[target].color,
  ) {
    if (!after.quality.widthMetricReliable) return false;
    const mapped = neckTopology(before, after, target, split);
    if (!mapped) return false;
    for (const [id, parts] of mapped)
      for (const next of parts) {
        const a = before.quality.fields[id],
          b = after.quality.fields[next];
        if (!a.unresolvedLabel && b.unresolvedLabel) return false;
        if (!a.narrowNeck && b.narrowNeck) return false;
        const oldReasons = blockingReasons(
          a,
          before.brushMm || 1,
          before.a.fields[id].area,
        );
        if (
          blockingReasons(
            b,
            after.brushMm || 1,
            after.a.fields[next].area,
          ).some((reason) => !oldReasons.includes(reason))
        )
          return false;
      }
    const oldMicro = microfieldMetricsFromFacets(before, before.a),
      newMicro = microfieldMetricsFromFacets(after, after.a),
      oldTail = terminalTails(before),
      newTail = terminalTails(after);
    if (
      newMicro.remainingHardMicrofields > oldMicro.remainingHardMicrofields ||
      newMicro.nonManualSingletons > oldMicro.nonManualSingletons ||
      [...mapped].some(([id, parts]) =>
        [...parts].some((next) => newTail.has(next) && !oldTail.has(id)),
      )
    )
      return false;
    const next = [...mapped.get(target)],
      gain = split
        ? next.every((id) => !after.quality.fields[id].narrowNeck)
          ? 1
          : 0
        : before.quality.fields[target].substantialBrushCores -
          after.quality.fields[next[0]].substantialBrushCores;
    const source = P.regionSourceEvidence(
      before,
      Uint32Array.from(before.cm.keys()).filter(
        (p) => before.cm[p] !== after.cm[p],
      ),
      color,
    );
    return (
      P.evaluateRegionChange({
        manualConflict: false,
        featurePreserved: true,
        blockingBefore: [],
        blockingAfter: [],
        advisoryCleanup: true,
        geometryGain: gain,
        sourceEvidence: source,
        shapeReward: gain,
      }).admissible &&
      after.quality.brushInaccessibleFraction <=
        before.quality.brushInaccessibleFraction + 1e-9
    );
  }
  function repairNarrowNecks(r, refresh, state = {}) {
    for (const key of ["pixels", "cost", "semanticCost"]) state[key] ||= 0;
    const ref = r.repairReferenceCM || r.originalCM || r.cm,
      ledger = P.sourceLedger(r),
      locked = new Set(),
      rejected = [];
    for (let p = 0; p < r.cm.length; p++)
      if (r.protect?.[p]) locked.add(r.a.id[p]);
    let trials = 0;
    const stats = { topologyRejected: 0, fullValidations: 0 };
    const queue = r.a.fields
      .filter((f) => r.quality.fields[f.id].narrowNeck)
      .sort(
        (a, b) =>
          (r.quality.fields[b.id].substantialBrushCores || 0) -
            (r.quality.fields[a.id].substantialBrushCores || 0) ||
          (r.quality.fields[b.id].inaccessibleAreaMm2 || 0) -
            (r.quality.fields[a.id].inaccessibleAreaMm2 || 0) ||
          a.id - b.id,
      );
    for (const f of queue) {
      if (!r.quality.fields[f.id].narrowNeck) continue;
      if (locked.has(f.id) || f.priority >= 3) {
        rejected.push({ field: f.id, reason: "protectedFeature" });
        continue;
      }
      if (++trials > 8)
        return { accepted: [], state, rejected, stats, searchLimit: true };
      const path = neckPath(r, f.id);
      if (!path) {
        rejected.push({ field: f.id, reason: "noPath" });
        continue;
      }
      const brushRadius = ((r.brushMm || 1) * r.px) / 20,
        radius = brushRadius + 0.5,
        extent = Math.ceil(radius),
        patch = new Set(),
        cut = new Set();
      let inBounds = true;
      for (const p of path)
        for (let dy = -extent; dy <= extent; dy++)
          for (let dx = -extent; dx <= extent; dx++) {
            if (dx * dx + dy * dy > radius * radius) continue;
            const x = (p % r.W) + dx,
              y = Math.floor(p / r.W) + dy;
            if (x < 0 || x >= r.W || y < 0 || y >= r.H) {
              inBounds = false;
              continue;
            }
            const q = y * r.W + x;
            if (r.cm[q] !== f.color) patch.add(q);
            if (r.a.id[q] === f.id && r.a.D[q] < brushRadius) cut.add(q);
          }
      const contacts = new Map();
      for (const p of cut)
        for (const q of [
          p % r.W ? p - 1 : -1,
          p % r.W < r.W - 1 ? p + 1 : -1,
          p - r.W,
          p + r.W,
        ])
          if (q >= 0 && q < r.cm.length && r.cm[q] !== f.color)
            contacts.set(r.cm[q], (contacts.get(r.cm[q]) || 0) + 1);
      const candidates = [
        ...(inBounds
          ? [{ operation: "widen-neck", patch, color: f.color }]
          : []),
        ...[...contacts]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([color]) => ({ operation: "split-neck", patch: cut, color })),
      ];
      const feasible = [];
      for (const candidate of candidates) {
        let safe = true,
          cost = 0,
          sourceLoss = 0;
        const { patch, color } = candidate;
        for (const p of patch) {
          if (locked.has(r.a.id[p]) || r.a.fields[r.a.id[p]].priority >= 3)
            safe = false;
          // Do not extend a locked/semantic component through an ordinary pixel.
          for (const q of [
            p % r.W ? p - 1 : -1,
            p % r.W < r.W - 1 ? p + 1 : -1,
            p - r.W,
            p + r.W,
          ])
            if (
              q >= 0 &&
              q < r.cm.length &&
              r.cm[q] === color &&
              (locked.has(r.a.id[q]) || r.a.fields[r.a.id[q]].priority >= 3)
            )
              safe = false;
          const delta = Math.max(
            Math.sqrt(P.delta2(r.pal[ref[p]].l, r.pal[color].l)),
            r.originalCM
              ? Math.max(
                  0,
                  Math.sqrt(
                    P.delta2(r.pal[r.originalCM[p]].l, r.pal[color].l),
                  ) -
                    Math.sqrt(
                      P.delta2(r.pal[r.originalCM[p]].l, r.pal[r.cm[p]].l),
                    ),
                )
              : 0,
          );
          if (delta > 12) safe = false;
          if (r.sourceRGB) {
            const v = P.lab(Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3))),
              loss = Math.max(
                0,
                Math.sqrt(P.delta2(v, r.pal[color].l)) -
                  Math.sqrt(P.delta2(v, r.pal[r.cm[p]].l)),
                Math.sqrt(P.delta2(v, r.pal[color].l)) -
                  Math.sqrt(P.delta2(v, r.pal[ref[p]].l)),
              );
            if (loss > 12) safe = false;
            sourceLoss += loss;
          }
          cost += delta;
        }
        if (
          !safe ||
          !patch.size ||
          state.pixels + patch.size > r.cm.length * 0.08 ||
          cost / r.cm.length > 0.01 ||
          (state.cost + cost) / r.cm.length > 0.25
        ) {
          rejected.push({
            field: f.id,
            operation: candidate.operation,
            reason: "protectionOrFidelity",
          });
          continue;
        }
        feasible.push({ ...candidate, cost, sourceLoss });
      }
      feasible.sort(
        (a, b) =>
          a.sourceLoss - b.sourceLoss ||
          a.cost - b.cost ||
          a.patch.size - b.patch.size,
      );
      for (const { patch, color, cost, operation } of feasible) {
        if (!P.preservesMeasuredFeatures(r, patch, color)) continue;
        const proposal = ledger.preview(patch, color);
        if (!proposal.admissible) continue;
        const trial = { ...r, cm: r.cm.slice() };
        for (const p of patch) trial.cm[p] = color;
        trial.a = P.facets(trial.cm, r.W, r.H, r.pri);
        if (!neckTopology(r, trial, f.id, operation === "split-neck")) {
          stats.topologyRejected++;
          rejected.push({
            field: f.id,
            operation,
            reason: "componentTopology",
          });
          continue;
        }
        stats.fullValidations++;
        refresh(trial);
        if (
          !validateNeckRepair(r, trial, f.id, operation === "split-neck", color)
        ) {
          rejected.push({ field: f.id, operation, reason: "finalGeometry" });
          continue;
        }
        r.cm.set(trial.cm);
        state.pixels += patch.size;
        state.cost += cost;
        return {
          accepted: [
            {
              field: f.id,
              color,
              operation,
              pixels: patch.size,
              fidelityCost: cost,
            },
          ],
          state,
          rejected,
          stats,
        };
      }
    }
    return { accepted: [], state, rejected, stats };
  }
  // Bounded terminal proposals; no skeleton/neck claims. Full QA validates
  // every candidate, including the surviving source and all recipients.
  function repairTip(r, refresh, state = {}, options = {}) {
    state.pixels ||= 0;
    state.cost ||= 0;
    state.semanticCost ||= 0;
    let trials = 0;
    const before = diagnose(r),
      ref = r.repairReferenceCM || r.originalCM || r.cm,
      neighbors = (i) =>
        [
          i % r.W ? i - 1 : -1,
          i % r.W < r.W - 1 ? i + 1 : -1,
          i - r.W,
          i + r.W,
        ].filter((n) => n >= 0 && n < r.cm.length),
      ledger = P.sourceLedger(r),
      beforeMicro = microfieldMetricsFromFacets(r, r.a),
      oldArea = r.quality.fields.reduce(
        (s, f) => s + (f.inaccessibleAreaMm2 || 0),
        0,
      ),
      locked = new Set();
    if (r.protect)
      for (let i = 0; i < r.protect.length; i++)
        if (r.protect[i]) locked.add(r.a.id[i]);
    for (const issue of before.fields.filter(
      (f) =>
        f.reasons.includes("brushInaccessible") ||
        f.reasons.includes("thinTail") ||
        f.reasons.includes("terminalTail"),
    )) {
      const f = r.a.fields[issue.id];
      if (
        locked.has(f.id) ||
        issue.reasons.includes("manualProtectionConflict")
      )
        continue;
      const physical =
        f.priority < 3 && r.quality.fields[f.id].terminalTail
          ? P.terminalTailPatch(
              r.a,
              r.px,
              r.brushMm || 1,
              f.id,
              r.quality.brushSamplingScale || 1,
            )
          : new Set();
      function* patches() {
        if (physical.size) yield physical;
        if (options.physicalOnly) return;
        for (let j = r.a.off[f.id]; j < r.a.off[f.id + 1]; j++) {
          const start = r.a.od[j];
          if (neighbors(start).filter((n) => r.cm[n] === f.color).length !== 1)
            continue;
          const patch = new Set();
          let i = start;
          for (let step = 0; step < Math.max(1, Math.ceil(r.px / 10)); step++) {
            const next = neighbors(i).filter(
              (n) => r.cm[n] === f.color && !patch.has(n),
            );
            if (next.length !== 1) break;
            patch.add(i);
            i = next[0];
          }
          yield patch;
        }
      }
      for (const patch of patches()) {
        if (
          !patch.size ||
          f.area - patch.size <
            (r.quality.paintabilityBudget?.minAreaMm2 || 0) * (r.px / 10) ** 2
        )
          continue;
        const contacts = new Map();
        for (const p of patch)
          for (const n of neighbors(p))
            if (r.cm[n] !== f.color)
              contacts.set(r.cm[n], (contacts.get(r.cm[n]) || 0) + 1);
        for (const [color] of [...contacts].sort((a, b) => b[1] - a[1])) {
          if (!P.preservesMeasuredFeatures(r, patch, color)) continue;
          const proposal = ledger.preview(patch, color);
          if (!proposal.admissible) continue;
          let cost = 0,
            semanticCost = 0,
            safe = true;
          for (const p of patch) {
            const tag = r.pri?.[p] >= 3 ? r.pri[p] : 0,
              d = Math.max(
                Math.sqrt(P.delta2(r.pal[ref[p]].l, r.pal[color].l)),
                r.originalCM
                  ? Math.max(
                      0,
                      Math.sqrt(
                        P.delta2(r.pal[r.originalCM[p]].l, r.pal[color].l),
                      ) -
                        Math.sqrt(
                          P.delta2(r.pal[r.originalCM[p]].l, r.pal[r.cm[p]].l),
                        ),
                    )
                  : 0,
              );
            if (d > (tag ? 8 : 12)) {
              safe = false;
              break;
            }
            cost += d;
            semanticCost += tag ? d * 4 : 0;
            for (const n of neighbors(p)) {
              const nt = r.pri?.[n] >= 3 ? r.pri[n] : 0;
              if (
                locked.has(r.a.id[n]) ||
                (tag !== nt && (tag || nt) && r.cm[n] === color)
              )
                safe = false;
            }
          }
          if (
            !safe ||
            state.pixels + patch.size > r.cm.length * 0.08 ||
            cost / r.cm.length > 0.01 ||
            (state.cost + cost) / r.cm.length > 0.25 ||
            (state.semanticCost + semanticCost) / r.cm.length > 0.04
          )
            continue;
          // Bound full-raster evaluations so difficult images remain usable.
          // Unsearched candidates remain unresolved; this does not certify QA.
          if (++trials > (options.maxTrials ?? 24))
            return { accepted: [], state, searchLimit: true };
          const candidate = { ...r, cm: r.cm.slice(), repairBlocked: {} };
          for (const p of patch) candidate.cm[p] = color;
          refresh(candidate);
          const after = diagnose(candidate),
            afterMicro = microfieldMetricsFromFacets(candidate, candidate.a),
            newArea = candidate.quality.fields.reduce(
              (s, f) => s + (f.inaccessibleAreaMm2 || 0),
              0,
            );
          if (
            candidate.a.n > r.a.n ||
            after.total > before.total ||
            after.counts.unresolvedLabel > before.counts.unresolvedLabel ||
            after.counts.belowMinArea > before.counts.belowMinArea ||
            after.counts.brushTooNarrow > before.counts.brushTooNarrow ||
            after.counts.thinTail > before.counts.thinTail ||
            after.counts.terminalTail > before.counts.terminalTail ||
            after.counts.narrowNeck > before.counts.narrowNeck ||
            afterMicro.nonManualSingletons > beforeMicro.nonManualSingletons ||
            afterMicro.remainingHardMicrofields >
              beforeMicro.remainingHardMicrofields ||
            newArea >= oldArea - 1e-6
          )
            continue;
          const missing = new Set(
            candidate.labels.filter((l) => l.unresolved).map((l) => l.r),
          );
          if (
            r.labels.some(
              (l) => !l.unresolved && missing.has(candidate.a.id[r.a.pos[l.r]]),
            )
          )
            continue;
          r.cm.set(candidate.cm);
          state.pixels += patch.size;
          state.cost += cost;
          state.semanticCost += semanticCost;
          return {
            accepted: [
              {
                field: f.id,
                operation:
                  patch === physical ? "physical-tail" : "terminal-tip",
                pixels: patch.size,
                problemBefore: before.counts,
                problemAfter: after.counts,
                fidelityCost: cost,
                semanticCost,
                geometryGain: { inaccessibleAreaMm2: oldArea - newArea },
              },
            ],
            state,
          };
        }
      }
    }
    return { accepted: [], state };
  }
  // Early graph consolidation and final repair share candidate generation,
  // visual budgets and the exact full-geometry validation. Only the early
  // phase permits a still-unlabelled union of multiple blocking regions.
  function consolidateRegions(
    r,
    measure,
    refresh,
    state = {},
    progress = () => {},
    options = {},
  ) {
    const clock = () => globalThis.performance?.now?.() ?? Date.now();
    const started = clock(),
      timings = {
        initializationMs: 0,
        candidateMs: 0,
        validationMs: 0,
        featureRepairMs: 0,
        totalMs: 0,
      };
    refresh(r);
    const micro = microfieldMetricsFromFacets(r, r.a).remainingHardMicrofields
      ? resolveMicrofields(r, measure, refresh)
      : null;
    r.repairReferenceCM ||= r.cm.slice();
    // One synchronous transaction owns this account. Refresh only rebuilds
    // derived geometry; every accepted edit is applied through the ledger.
    // Any partial/full rollback discards it before another proposal. It never
    // escapes this call or survives edits/imports in the app.
    let account = null,
      sourceAccountBuilds = 0;
    const currentAccount = () => {
      if (!account || options.reuseSourceAccount === false) {
        account = P.sourceLedger(r);
        sourceAccountBuilds++;
      }
      return account;
    };
    const policy = { consolidation: true },
      firstDiagnosis = diagnose(r),
      initial = firstDiagnosis.blockingTotal;
    timings.initializationMs = clock() - started;
    // A bounded pass for already readable but visually redundant ordinary
    // specks. It uses actual glyph/union/brush QA, strict source evidence and
    // full rollback validation, rather than turning a warning into a blocker.
    let ordinaryMerged = 0;
    if (r.ordinaryRegionCleanup !== false) {
      for (const k of ["pixels", "cost", "semanticCost"]) state[k] ||= 0;
      const saved = {
          ...r,
          cm: r.cm.slice(),
          repairState: structuredClone(state),
        },
        optionalPolicy = { ordinaryCleanup: true },
        candidateStart = clock(),
        step = repairBatchWithDiagnosis(
          r,
          measure,
          state,
          optionalPolicy,
          firstDiagnosis,
          currentAccount(),
        );
      timings.candidateMs += clock() - candidateStart;
      if (step.accepted.length) {
        const validationStart = clock(),
          validated = validateBatchWithDiagnosis(
            r,
            saved,
            step,
            refresh,
            optionalPolicy,
            firstDiagnosis,
          );
        timings.validationMs += clock() - validationStart;
        ordinaryMerged = validated.accepted.length;
        if (validated.accepted.length !== step.accepted.length) account = null;
      }
    }
    let accepted = 0,
      passes = 0,
      stopReason = "emergencyCap";
    for (let pass = 0; pass < 512; pass++) {
      passes = pass + 1;
      const before =
        pass === 0 && !ordinaryMerged ? firstDiagnosis : diagnose(r);
      if (!before.blockingTotal || !before.brushKnown) {
        stopReason = before.blockingTotal ? "unknownBrush" : "complete";
        break;
      }
      progress(before.blockingTotal, passes);
      for (const k of ["pixels", "cost", "semanticCost"]) state[k] ||= 0;
      const saved = {
        ...r,
        cm: r.cm.slice(),
        repairState: structuredClone(state),
      };
      const candidateStart = clock();
      const step = repairBatchWithDiagnosis(
        r,
        measure,
        state,
        policy,
        before,
        currentAccount(),
      );
      timings.candidateMs += clock() - candidateStart;
      if (!step.accepted.length) {
        stopReason = "noAdmissibleConsolidation";
        break;
      }
      const validationStart = clock();
      const validated = validateBatchWithDiagnosis(
        r,
        saved,
        step,
        refresh,
        policy,
        before,
      );
      timings.validationMs += clock() - validationStart;
      accepted += validated.accepted.length;
      if (validated.accepted.length !== step.accepted.length) account = null;
      if (!validated.accepted.length) {
        if (
          (state.rejectedCandidates?.length || 0) >
          (saved.repairState.rejectedCandidates?.length || 0)
        )
          continue;
        stopReason = validated.reason || "fullGeometryRejected";
        break;
      }
    }
    delete state.rejectedCandidates;
    const featureStart = clock();
    const eyeHighlights = repairEyeHighlights(r, measure, refresh);
    timings.featureRepairMs = clock() - featureStart;
    if (eyeHighlights.some((v) => v.result))
      Object.assign(state, r.repairState);
    const finalBlockers = diagnose(r).blockingTotal;
    if (!finalBlockers) stopReason = "complete";
    timings.totalMs = clock() - started;
    return {
      initialBlockers: initial,
      finalBlockers,
      timings,
      accepted,
      ordinaryMerged,
      sourceAccountBuilds,
      passes,
      stopReason,
      micro,
      eyeHighlights,
      state,
    };
  }
  function validFieldBudgetReduction(before, after) {
    const sameMap = (a, b) =>
      a === b ||
      (!!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]));
    // Count reduction may change only region assignments. A proposal must not
    // buy a pass by replacing the photograph/reference, dropping evidence or
    // changing the physical QA settings and paint numbers.
    if (
      ["W", "H", "px", "minFontPt", "brushMm", "toleranceMm", "smoothing"].some(
        (key) => after[key] !== before[key],
      ) ||
      [
        "originalCM",
        "repairReferenceCM",
        "sourceRGB",
        "sourceLabs",
        "pri",
        "protect",
      ].some((key) => !sameMap(before[key], after[key])) ||
      (before.semanticEvidence !== after.semanticEvidence &&
        JSON.stringify(before.semanticEvidence ?? null) !==
          JSON.stringify(after.semanticEvidence ?? null)) ||
      before.pal.length !== after.pal.length ||
      before.pal.some(
        (p, i) =>
          p.id !== after.pal[i].id ||
          !sameMap(p.c, after.pal[i].c) ||
          !sameMap(p.l, after.pal[i].l) ||
          before.num[i] !== after.num[i],
      )
    )
      return false;
    if (
      after.a.n >= before.a.n ||
      after.a.n > before.fieldBudget.limit ||
      after.labels.length !== after.a.n ||
      diagnose(after).blockingTotal ||
      !after.quality.widthMetricReliable
    )
      return false;
    const oldFailures = new Set(
      P.semanticContrastFailures(
        before.semanticEvidence,
        before.cm,
        before.pal,
      ),
    );
    if (
      !P.semanticContrastFailures(
        before.semanticEvidence,
        after.cm,
        after.pal,
      ).every((i) => oldFailures.has(i))
    )
      return false;
    const locked = new Set();
    for (let p = 0; p < before.cm.length; p++)
      if (before.protect?.[p]) locked.add(before.a.id[p]);
    for (const id of locked) {
      const next = after.a.id[before.a.pos[id]];
      if (after.a.fields[next].area !== before.a.fields[id].area) return false;
      for (let j = before.a.off[id]; j < before.a.off[id + 1]; j++) {
        const p = before.a.od[j];
        if (after.cm[p] !== before.cm[p] || after.a.id[p] !== next)
          return false;
      }
    }
    const micro = microfieldMetricsFromFacets(after, after.a);
    return (
      !micro.remainingHardMicrofields &&
      !micro.nonManualSingletons &&
      P.sourceAccountAdmissible(
        P.sourceLedger(before, { reportOnly: true }).report(),
        P.sourceLedger(
          {
            ...after,
            originalCM: before.originalCM,
            repairReferenceCM: before.repairReferenceCM,
            sourceRGB: before.sourceRGB,
            sourceLabs: before.sourceLabs,
            pri: before.pri,
          },
          { reportOnly: true },
        ).report(),
      )
    );
  }
  // One transaction on an already numberable image. Never publish a partial
  // reduction that still misses the requested limit, or replenish source loss.
  function finishFieldBudget(r, measure, refresh, state = {}) {
    const limit = r.fieldBudget?.limit;
    if (!Number.isInteger(limit) || limit < 1)
      return { accepted: false, stopReason: "noFieldBudget", state };
    const paintIds = r.pal.map((p) => p.id).filter(Boolean);
    if (new Set(paintIds).size !== paintIds.length)
      return { accepted: false, stopReason: "explicitRegionBoundaries", state };
    refresh(r);
    const before = r.a.n;
    if (before <= limit)
      return { accepted: false, stopReason: "notNeeded", before, limit, state };
    if (
      !r.sourceRGB ||
      r.sourceRGB.length !== r.cm.length * 3 ||
      !r.originalCM ||
      diagnose(r).blockingTotal ||
      !r.quality.widthMetricReliable
    )
      return {
        accepted: false,
        stopReason: "baselineNotReady",
        before,
        limit,
        state,
      };
    const L = new Float32Array(r.cm.length * 3);
    for (let p = 0; p < r.cm.length; p++)
      L.set(P.lab(Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3))), p * 3);
    const font =
        (Math.min(12, Math.max(4, r.minFontPt || 4.5)) / 72) * 2.54 * r.px,
      pad = (0.3 * r.px) / 10,
      footprints = r.pal.map((_, c) => {
        const m = P.labelMetrics(String(r.num[c]), font, measure, 90);
        return {
          width: Math.ceil(m.width + pad + 1e-7),
          height: Math.ceil(m.height + pad + 1e-7),
        };
      }),
      trial = { ...r, cm: r.cm.slice() },
      reduced = P.reduce(trial.cm, r.W, r.H, r.pal, {
        px: r.px,
        pri: r.pri,
        protect: r.protect,
        brushMm: r.brushMm,
        originalCM: r.originalCM,
        sourceLabs: L,
        semanticEvidence: r.semanticEvidence,
        minFacetPixels: 0,
        maxFacets: limit,
        budgetOnly: true,
        regionAwareReduction: false,
        glyphFootprintsByColor: footprints,
      }),
      proposed = P.facets(trial.cm, r.W, r.H, r.pri).n;
    const report = { accepted: false, before, proposed, limit, reduced, state };
    if (proposed >= before || proposed > limit)
      return { ...report, stopReason: "fieldLimitUnreachable" };
    refresh(trial);
    if (!validFieldBudgetReduction(r, trial))
      return { ...report, stopReason: "fullGeometryRejected" };
    const ref = r.repairReferenceCM || r.cm;
    let pixels = 0,
      cost = 0,
      semanticCost = 0,
      oldPixels = 0,
      oldCost = 0,
      oldSemanticCost = 0;
    for (let p = 0; p < trial.cm.length; p++) {
      if (r.cm[p] !== ref[p]) {
        const d = Math.sqrt(P.delta2(r.pal[ref[p]].l, r.pal[r.cm[p]].l));
        oldPixels++;
        oldCost += d;
        oldSemanticCost += r.pri?.[p] >= 3 ? d * 4 : 0;
      }
      if (trial.cm[p] !== ref[p]) {
        const d = Math.sqrt(P.delta2(r.pal[ref[p]].l, r.pal[trial.cm[p]].l));
        pixels++;
        cost += d;
        semanticCost += r.pri?.[p] >= 3 ? d * 4 : 0;
      }
    }
    if (
      pixels > Math.max(oldPixels, Math.floor(r.cm.length * 0.08)) ||
      cost > Math.max(oldCost, r.cm.length * 2.4) + 1e-8 ||
      semanticCost > Math.max(oldSemanticCost, r.cm.length * 1.2) + 1e-8
    )
      return { ...report, stopReason: "repairBudgetLimited" };
    Object.assign(state, { pixels, cost, semanticCost });
    Object.assign(r, trial);
    r.repairState = state;
    return { ...report, accepted: true, stopReason: "complete", state };
  }
  return {
    finishFieldBudget,
    validFieldBudgetReduction,
    repairUnreadableFields,
    repairEyeHighlights,
    isEyeHighlight,
    consolidateRegions,
    diagnose,
    repairBatch,
    unionQuality,
    evaluateLocalMerge,
    blockingReasons,
    preservesFeature,
    repairTip,
    repairNarrowNecks,
    validateNeckRepair,
    validateBatch,
    terminalTails,
    neckPath,
    microfieldMetrics,
    featureInstances,
    growSemanticMicrofield,
    touchesHardMicrofield,
    resolveMicrofields,
  };
}
if (typeof module !== "undefined")
  module.exports = createPaintability(require("./core.js"));
else globalThis.Paintability = createPaintability(PBN);
