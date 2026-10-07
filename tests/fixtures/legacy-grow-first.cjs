// Frozen resolver from 04eddbd, solely to reproduce the two-feature abort without Git history at test runtime.
module.exports = (P, Q) => {
  const { microfieldMetrics, featureInstances, growSemanticMicrofield } = Q;
  function resolveMicrofields(r, measure, refresh) {
    refresh(r);
    const before = microfieldMetrics(r),
      features = featureInstances(r),
      grown = [],
      failedFeatures = [];
    for (const feature of features.filter((f) => f.supported))
      for (const part of feature.parts) {
        const f = r.a.fields[r.a.id[part.seed]];
        if (f.area >= 2.75 * (r.px / 10) ** 2 && f.area > 1) continue;
        const step = growSemanticMicrofield(
          r,
          part,
          features,
          measure,
          refresh,
        );
        if (step) grown.push({ ...step, feature: feature.id });
        else failedFeatures.push(part);
      }
    const automaticFailures = failedFeatures.filter((part) => {
      const id = r.a.id[part.seed];
      for (let j = r.a.off[id]; j < r.a.off[id + 1]; j++)
        if (r.protect?.[r.a.od[j]]) return false;
      return true;
    });
    if (automaticFailures.length)
      throw Error(
        "Nie udało się bezpiecznie powiększyć " +
          automaticFailures.length +
          " ważnych mikropól. Wynik nie został zaakceptowany; wymagana korekta lokalna.",
      );
    const readableSeeds = r.labels
      .filter((l) => !l.unresolved)
      .map((l) => r.a.pos[l.r]);
    const merged = P.microfieldCleanup(r.cm, r.W, r.H, r.pal, {
      px: r.px,
      pri: r.pri,
      protect: r.protect,
      originalCM: r.originalCM,
      resolveHardMicrofields: true,
    });
    refresh(r);
    const final = microfieldMetrics(r);
    const newUnresolvedLabels = readableSeeds.filter(
      (p) => r.quality.fields[r.a.id[p]].unresolvedLabel,
    ).length;
    if (newUnresolvedLabels)
      throw Error(
        "Scalanie mikropól pogorszyło czytelność sąsiada. Wynik nie został zaakceptowany.",
      );
    if (final.remainingHardMicrofields)
      throw Error(
        "Nie można usunąć mikropól bez naruszenia ręcznych blokad. Wynik nie został zaakceptowany.",
      );
    return {
      before,
      newUnresolvedLabels,
      after: microfieldMetrics(r),
      resolvedByMerge: merged.merged,
      semanticResolvedByMerge: merged.semanticMerged,
      resolvedByGrow: grown.length,
      resolvedByReshape: 0,
      grown,
      failedFeatures,
      manualConflicts: microfieldMetrics(r).manualConflicts,
    };
  }

  return { resolveMicrofields };
};
