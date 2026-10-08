// Browser-only audit helpers. No image/palette edits escape these cloned maps.
async function auditProbes(
  raw,
  input,
  finalOnly = false,
  baselineOnly = false,
) {
  const P = PBN,
    { W, H, data, options } = input,
    N = W * H,
    px = raw.px;
  const ctx = document.createElement("canvas").getContext("2d"),
    measure = (t, f) => {
      ctx.font = f + "px sans-serif";
      const m = ctx.measureText(t);
      return {
        width: m.width,
        height: Math.max(
          f,
          m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        ),
      };
    };
  const L = new Float32Array(N * 3);
  for (let i = 0; i < N; i++)
    L.set(P.lab([...data.slice(i * 4, i * 4 + 3)]), i * 3);
  const stats = (cm, pal, pri = raw.pri, number = raw.num, labels = true) => {
    const a = P.facets(cm, W, H, pri),
      g = labels
        ? P.geometry(a, W, H, ((raw.toleranceMm || 0) * px) / 10)
        : null;
    const ls = labels ? P.labels(a, g, cm, number, px, measure, {}, 4.5) : [];
    let error = 0,
      weighted = 0,
      weights = 0,
      strong = 0,
      kept = 0,
      weak = 0,
      boundaries = 0;
    for (let i = 0; i < N; i++) {
      const e = Math.sqrt(P.delta2(L.subarray(i * 3, i * 3 + 3), pal[cm[i]].l)),
        wt = pri?.[i] >= 3 ? 4 : 1;
      error += e;
      weighted += e * wt;
      weights += wt;
      for (const j of [i % W < W - 1 ? i + 1 : -1, i + W < N ? i + W : -1])
        if (j >= 0) {
          const d = Math.sqrt(
            P.delta2(
              L.subarray(i * 3, i * 3 + 3),
              L.subarray(j * 3, j * 3 + 3),
            ),
          );
          if (d >= 10) {
            strong++;
            if (cm[i] !== cm[j]) kept++;
          }
          if (cm[i] !== cm[j]) {
            boundaries++;
            if (d < 3) weak++;
          }
        }
    }
    return {
      a,
      g,
      ls,
      metrics: {
        fields: a.n,
        singletons: a.fields.filter((f) => f.area === 1).length,
        hardMicrofields: a.fields.filter(
          (f) => f.area === 1 || (f.area * 100) / (px * px) < 2.75,
        ).length,
        unresolvedLabel: labels ? ls.filter((l) => l.unresolved).length : null,
        labelCoverage: labels
          ? ls.filter((l) => !l.unresolved).length / a.n
          : null,
        areaCounts: Object.fromEntries(
          [1, 2, 3, 6.45].map((t) => [
            t,
            a.fields.filter((f) => (f.area * 100) / (px * px) < t).length,
          ]),
        ),
        averageCompactness:
          a.fields.reduce((s, f) => s + f.compactness, 0) / a.n,
        deltaE: error / N,
        semanticWeightedDeltaE: weighted / weights,
        sourceEdgeRecall: strong ? kept / strong : null,
        weakBoundaryFraction: boundaries ? weak / boundaries : null,
        sourceEdgeDefinition:
          "adjacent prepared LAB deltaE>=10; weak<3; diagnostic proxy, not perceptual validation",
      },
    };
  };
  const summarize = (r) => {
    rf(r);
    const q = Paintability.diagnose(r),
      m = Paintability.microfieldMetrics(r),
      margins = r.labels
        .filter((l) => !l.unresolved)
        .map((l) => l.fitMarginMm ?? 0)
        .sort((a, b) => a - b);
    return {
      ...stats(r.cm, r.pal, r.pri, r.num, false).metrics,
      unresolvedLabel: q.counts.unresolvedLabel,
      blockingTotal: q.blockingTotal,
      counts: q.counts,
      microfields: m,
      labelCoverage: r.quality.labelCoverage,
      fitMargin: {
        min: margins[0] ?? null,
        p10: margins[Math.floor((margins.length - 1) * 0.1)] ?? null,
        mean: margins.reduce((s, n) => s + n, 0) / margins.length,
      },
      stopReason: r.productionRepair?.stopReason,
      passes: r.productionRepair?.passes || r.productionRepair?.rounds,
      consolidation: r.stats?.consolidation
        ? {
            initialBlockers: r.stats.consolidation.initialBlockers,
            finalBlockers: r.stats.consolidation.finalBlockers,
            accepted: r.stats.consolidation.accepted,
            passes: r.stats.consolidation.passes,
            stopReason: r.stats.consolidation.stopReason,
          }
        : null,
    };
  };
  function candidateLabels(r) {
    const before = r.cm.slice(),
      ls = auditLabelEngine.labels(
        r.a,
        r.geometry,
        r.cm,
        r.num,
        px,
        measure,
        {},
        4.5,
      );
    let changedPixels = 0;
    for (let i = 0; i < before.length; i++)
      if (before[i] !== r.cm[i]) changedPixels++;
    return {
      before: r.labels.filter((l) => l.unresolved).length,
      after: ls.filter((l) => l.unresolved).length,
      changedPixels,
      oblique: ls.filter((l) => !l.unresolved && Math.abs(l.angle % 90) > 1e-8)
        .length,
    };
  }
  if (baselineOnly)
    return { baseline: summarize(raw), numberById: raw.numberById };
  if (finalOnly) {
    await prepareProduction(raw);
    rf(raw);
    globalThis.auditFinal = raw;
    const diagnostic = Paintability.repairBatch(
      structuredClone(raw),
      measure,
      structuredClone(raw.repairState || {}),
    );
    return {
      final: summarize(raw),
      remainingMergeDiagnostics: Paintability.diagnose(raw)
        .fields.filter((f) => f.blocking.length)
        .map((f) => ({
          id: f.id,
          area: raw.a.fields[f.id].area,
          color: raw.a.fields[f.id].color,
          number: raw.num[raw.a.fields[f.id].color],
          blocking: f.blocking,
          rejections: diagnostic.candidateRejections[f.id] || [],
        })),
      labels: placement(raw),
      candidateLabels: candidateLabels(raw),
    };
  }
  const q = P.quantize(data, W, H, options, L),
    stages = { quantize: stats(q.cm, q.pal).metrics };
  const rawcm = q.cm.slice(),
    cm = q.cm.slice(),
    opts = { ...options, originalCM: rawcm };
  P.reduce(cm, W, H, q.pal, opts);
  stages.reduce = stats(cm, q.pal).metrics;
  const reduced = cm.slice();
  P.refineFieldColors(cm, W, H, q.pal, L, opts);
  stages.refine = stats(cm, q.pal).metrics;
  const refineNoSem = reduced.slice();
  P.refineFieldColors(refineNoSem, W, H, q.pal, L, { ...opts, pri: null });
  stages.refineWithoutSemanticLocks = stats(refineNoSem, q.pal).metrics;
  const strips = {};
  for (const pass of [0, 1, 2]) {
    const c = rawcm.slice();
    for (let i = 0; i < pass; i++)
      P.cleanStrips(c, W, H, options.pri, options.protect);
    P.reduce(c, W, H, q.pal, opts);
    strips[pass] = stats(c, q.pal).metrics;
  }
  P.semanticNoiseCleanup(cm, W, H, q.pal, opts);
  stages.semanticNoise = stats(cm, q.pal).metrics;
  P.microfieldCleanup(cm, W, H, q.pal, opts);
  stages.regionCleanup = stats(cm, q.pal).metrics;
  const nonsem = P.quantize(data, W, H, { ...options, pri: null }, L),
    late = nonsem.cm.slice();
  P.reduce(late, W, H, nonsem.pal, { ...options, originalCM: nonsem.cm });
  P.microfieldCleanup(late, W, H, nonsem.pal, {
    ...options,
    originalCM: nonsem.cm,
  });
  const semantics = {
    currentPalette: q.pal.map((p) => p.id),
    plainPalette: nonsem.pal.map((p) => p.id),
    reserved: q.reserved,
    withoutSemantics: stats(nonsem.cm, nonsem.pal).metrics,
    lateOnly: stats(late, nonsem.pal).metrics,
  };
  globalThis.auditBaseline = raw;
  return {
    stages,
    strips,
    semantics,
    labels: placement(raw),
    baseline: summarize(raw),
    candidateLabels: candidateLabels(raw),
  };
  function placement(r) {
    rf(r);
    const before = r.labels.filter((l) => l.unresolved),
      start = performance.now(),
      font = (4.5 / 72) * 2.54 * px;
    const recovered = { expandedAxis: 0, oblique: 0 },
      records = [];
    for (const l of before) {
      const f = r.a.fields[l.r],
        size = measure(l.text, font),
        margin = (0.15 * px) / 10;
      // Necessary area bound skips impossible boxes; not a fit certificate.
      if (f.area < (size.width + 2 * margin) * (size.height + 2 * margin)) {
        records.push({ id: f.id, kind: "areaBound" });
        continue;
      }
      let sx = 0,
        sy = 0,
        sxx = 0,
        syy = 0,
        sxy = 0;
      const points = [];
      for (let k = r.a.off[f.id]; k < r.a.off[f.id + 1]; k++) {
        const p = r.a.od[k],
          x = (p % W) + 0.5,
          y = Math.floor(p / W) + 0.5;
        sx += x;
        sy += y;
        sxx += x * x;
        syy += y * y;
        sxy += x * y;
        if (r.a.D[p] >= Math.min(size.width, size.height) / 2) points.push(p);
      }
      points.sort((a, b) => r.a.D[b] - r.a.D[a]);
      const chosen = [];
      for (const p of points) {
        const x = (p % W) + 0.5,
          y = Math.floor(p / W) + 0.5;
        if (
          chosen.every(
            (v) => Math.hypot(v[0] - x, v[1] - y) > Math.max(0.5, font / 4),
          )
        )
          chosen.push([x, y]);
        if (chosen.length >= 128) break;
      }
      const axis =
        (0.5 *
          Math.atan2(
            2 * (sxy - (sx * sy) / f.area),
            sxx - (sx * sx) / f.area - syy + (sy * sy) / f.area,
          ) *
          180) /
        Math.PI;
      let found = null;
      outer: for (const angle of [
        0,
        90,
        axis,
        axis + 90,
        30,
        45,
        60,
        120,
        135,
        150,
      ]) {
        const rad = (angle * Math.PI) / 180,
          c = Math.cos(rad),
          s = Math.sin(rad),
          rotate = ([x, y]) => [c * x + s * y, -s * x + c * y],
          loops = r.geometry.paths[f.id].map((ring) => ring.map(rotate));
        for (const [x, y] of chosen)
          for (const dx of [0, -0.5, 0.5])
            for (const dy of [0, -0.5, 0.5]) {
              const [xx, yy] = rotate([x + dx, y + dy]);
              if (P.labelFits(loops, xx, yy, size.width, size.height, margin)) {
                found = { angle, x: x + dx, y: y + dy };
                break outer;
              }
            }
      }
      const kind = found
        ? found.angle === 0 || found.angle === 90
          ? "expandedAxis"
          : "oblique"
        : "searchExhausted";
      if (found) recovered[kind]++;
      records.push({
        id: f.id,
        kind,
        areaMm2: (f.area * 100) / (px * px),
        semantic: f.priority >= 3,
        ...found,
      });
    }
    // Controlled numbering experiment, no painting and no mutation of r.num.
    const numbers = {};
    r.pal.forEach((_, i) => (numbers[i] = 1));
    const one = P.labels(r.a, r.geometry, r.cm, numbers, px, measure, {}, 4.5);
    r.pal.forEach((_, i) => (numbers[i] = 22));
    const two = P.labels(r.a, r.geometry, r.cm, numbers, px, measure, {}, 4.5);
    const gains = r.pal
      .map((_, c) => ({
        color: c,
        gain: r.a.fields.filter(
          (f) => f.color === c && !one[f.id].unresolved && two[f.id].unresolved,
        ).length,
      }))
      .sort((a, b) => b.gain - a.gain || a.color - b.color);
    const nums = {};
    gains.forEach((v, i) => (nums[v.color] = i + 1));
    const numbered = P.labels(
      r.a,
      r.geometry,
      r.cm,
      nums,
      px,
      measure,
      {},
      4.5,
    );
    return {
      before: before.length,
      recovered,
      remaining: before.length - recovered.expandedAxis - recovered.oblique,
      searchMs: performance.now() - start,
      records,
      numbering: {
        oneDigitPotential: one.filter((l) => l.unresolved).length,
        twoDigit: two.filter((l) => l.unresolved).length,
        greedyUnresolved: numbered.filter((l) => l.unresolved).length,
        changedPixels: 0,
        heuristic:
          "rank benefit of 1 vs 22, then verify actual digits; not global optimum",
      },
    };
  }
}
