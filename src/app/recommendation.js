// Color recommendations (18–29) around the difficulty's preferred palette size.
// Prepared crop/LAB and detection are reused by up to eight native probes.
// This coarse visual estimate never certifies production geometry.
let sugCache = { k: null, v: null };
let recommendationOrientationManual = false;
function resetRecommendationChoice() {
  if ($("settings-drawer").open) $("settings-drawer").close();
  recommendationOrientationManual = false;
  workflowView.cropKey = null;
  workflowView.settingsMode = "";
  const [w, h] = dm($("size").value, false);
  $("land").checked = RecommendationPolicy.orientation(
    img.naturalWidth,
    img.naturalHeight,
    w,
    h,
    $("land").checked,
  );
  $("dt").value = "";
  $("sgo").hidden = true;
  sugCache = { k: null, v: null };
  upd();
  dc();
  syncWorkflowLayout("crop");
  msg(
    "Wybierz płótno i zatwierdź kadr. Potem dobierzemy ustawienia do wybranej trudności.",
  );
}
$("land").addEventListener("change", () => {
  recommendationOrientationManual = true;
});
$("size").addEventListener("change", () => {
  if (img && tab === "crop" && !recommendationOrientationManual) {
    const [w, h] = dm($("size").value, false);
    $("land").checked = RecommendationPolicy.orientation(
      img.naturalWidth,
      img.naturalHeight,
      w,
      h,
      $("land").checked,
    );
    dc();
  }
});
$("dt").addEventListener("change", () => {
  if (
    img &&
    $("dt").value &&
    !operationBusy &&
    workflowView.cropKey === workflowFrameKey()
  )
    return exclusive(suggestSettings);
});
$("production-profile").addEventListener("change", () => {
  syncSettingsSummary();
  if (
    img &&
    $("dt").value &&
    !operationBusy &&
    workflowView.cropKey === workflowFrameKey()
  )
    return exclusive(suggestSettings);
});
$("nc").addEventListener("input", () => {
  workflowView.settingsMode = "manual";
  syncSettingsSummary();
  if (!operationBusy && !$("sgo").hidden)
    $("sgr").textContent =
      "Liczba kolorów zmieniona ręcznie. Możesz generować lub ponownie przeliczyć rekomendacje.";
});
for (const id of [
  "production-profile",
  "free",
  "field-budget-mode",
  "size",
  "land",
  "sc",
])
  $(id).addEventListener("change", () => {
    if (!operationBusy && !$("sgo").hidden)
      $("sgr").textContent =
        "Ustawienia zmienione ręcznie. Możesz generować lub ponownie przeliczyć rekomendacje.";
  });
const c01 = (v) => Math.max(0, Math.min(1, v));
async function analyzeFrame(px) {
  const prepared = await prepareFrame(px, imgSeq + "|" + crKey() + "|" + px),
    c = prepared.cv,
    W = c.width,
    H = c.height,
    N = W * H,
    dat = prepared.data,
    Lo = prepared.labs;
  const st = Math.max(1, Math.floor(N / 1500)),
    cen = [],
    cn = [];
  let ns = 0;
  for (let i = 0; i < N; i += st) {
    ns++;
    const q = [Lo[i * 3], Lo[i * 3 + 1], Lo[i * 3 + 2]];
    let b = -1,
      bd = 1e9;
    cen.forEach((z, j) => {
      const d = Math.hypot(q[0] - z[0], q[1] - z[1], q[2] - z[2]);
      if (d < bd) {
        bd = d;
        b = j;
      }
    });
    if (b >= 0 && bd < 12) cn[b]++;
    else {
      cen.push(q);
      cn.push(1);
    }
  }
  const cc = c01(cn.filter((v) => v >= ns * 0.012).length / 22),
    gr = new Float32Array(N);
  let ed = 0,
    tx = 0,
    tn = 0;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      gr[i] =
        Math.abs(Lo[(i + 1) * 3] - Lo[(i - 1) * 3]) +
        Math.abs(Lo[(i + W) * 3] - Lo[(i - W) * 3]);
      if (gr[i] > 14) ed++;
      else if (gr[i] < 10) {
        tx += Math.abs(
          Lo[i * 3] -
            (Lo[(i - 1) * 3] +
              Lo[(i + 1) * 3] +
              Lo[(i - W) * 3] +
              Lo[(i + W) * 3]) /
              4,
        );
        tn++;
      }
    }
  const A = {
    c,
    W,
    H,
    N,
    dat,
    Lo,
    cc,
    ec: c01(ed / N / 0.22),
    tc: c01(tn ? tx / tn / 2.2 : 0),
    faces: 0,
    animals: 0,
    feats: 0,
    petType: "",
    mask: new Uint8Array(N),
  };
  let human = null,
    animal = null;
  if (scn().hu) {
    const g = scn().g,
      d = await cancellable(
        detectFaceFeatures(
          c,
          W,
          H,
          dat,
          imgSeq + "|" + crKey() + "|" + px + "|" + (g ? 1 : 0),
          g,
        ),
      );
    human = d;
  }
  if (scn().a) {
    const d = await cancellable(
      detectAnimals(
        c,
        W,
        H,
        dat,
        imgSeq + "|" + crKey() + "|" + px + "|an" + anSure(),
      ),
    );
    if (d) {
      animal = d;
      A.animals = d.animals.length;
      A.petType = d.animals.map((a) => a.type).join("+");
      for (let i = 0; i < N; i++) if (d.mask[i] & ANB.AN) A.mask[i] = 1;
      d.animals.forEach((a) => {
        for (const k in a.features) if (a.features[k].visible) A.feats++;
        if (a.markings.detected) A.feats++;
      });
    }
  }
  if (human && animal && !scn().sureH)
    human = filterPetFaceFeatures(human, animal, W, H);
  if (human) {
    A.faces = human.faces.length;
    for (let i = 0; i < N; i++) if (human.faceMask[i]) A.mask[i] = 1;
    human.faces.forEach((f) => {
      [f.leftEye, f.rightEye].forEach((e) => {
        if (e && e.visible) A.feats++;
        if (e && e.pupil.detected) A.feats++;
      });
      if (f.nose.visible) A.feats++;
      if (f.nose.nostrils.detected) A.feats++;
      if (f.mouth.visible) A.feats++;
      if (f.glasses.detected) A.feats++;
    });
  }
  let bo = 0,
    bn = 0;
  for (let i = 0; i < N; i++)
    if (!A.mask[i]) {
      bn++;
      if (gr[i] > 14) bo++;
    }
  A.bg = c01((bn ? bo / bn : A.ec) / 0.22);
  A.sub = c01(A.faces * 0.4 + A.animals * 0.45 + A.feats * 0.03);
  return A;
}
function scoreCand(r, A, k) {
  const { W, H, cm, pal: P, pri, px } = r,
    N = W * H,
    PL = P.map((p) => p.l),
    Lo = A.Lo;
  let se = 0,
    sw = 0,
    ss = 0,
    sn = 0,
    detailSum = 0,
    detailCount = 0;
  for (let i = 0; i < N; i++) {
    const c = PL[cm[i]],
      e = Math.hypot(
        Lo[i * 3] - c[0],
        Lo[i * 3 + 1] - c[1],
        Lo[i * 3 + 2] - c[2],
      ),
      w = pri?.[i] >= 4 ? 4 : pri?.[i] === 1 ? 1.5 : 1;
    se += e * w;
    sw += w;
    if (pri && pri[i] > 0) {
      ss += e;
      sn++;
    }
    if (pri?.[i] >= 4) {
      detailSum += e;
      detailCount++;
    }
  }
  const fid = 1 - c01(se / sw / 22),
    fidS = sn ? 1 - c01(ss / sn / 22) : fid,
    a = an(cm, W, H),
    p2 = px * px,
    cm2 = N / p2;
  let micro = 0,
    smallA = 0;
  for (let q = 0; q < a.n; q++) {
    const ar = a.off[q + 1] - a.off[q];
    if (ar < 0.8 * p2) micro++;
    if (ar < 1.5 * p2) smallA += ar;
  }
  const dens = a.n / cm2,
    frag = 0.5 * c01((micro / a.n) * 2) + 0.5 * c01((dens - 0.5) / 1),
    paint = c01((smallA / N) * 1.4),
    cnt = new Array(P.length).fill(0);
  for (let i = 0; i < N; i++) cnt[cm[i]]++;
  const used = cnt.map((v, i) => i).filter((i) => cnt[i] > 0);
  let low = 0,
    close = 0;
  used.forEach((i) => {
    if (cnt[i] < N * 0.006) low++;
  });
  for (let i = 0; i < used.length; i++)
    for (let j = i + 1; j < used.length; j++)
      if (dist(PL[used[i]], PL[used[j]]) < 8) close++;
  const red = c01((low + close) / (0.35 * used.length + 1));
  let feat = null;
  if (pri) {
    let nf = 0,
      ab = 0;
    const mc = new Array(P.length).fill(0);
    for (let i = 0; i < N; i++) if (pri[i] === 1 || pri[i] === 2) mc[cm[i]]++;
    const dom = mc.indexOf(Math.max(...mc));
    for (let i = 0; i < N; i++)
      if (pri[i] >= 9) {
        nf++;
        if (cm[i] === dom) ab++;
      }
    if (nf > 8) feat = 1 - ab / nf;
  }
  rf(r);
  const qualityPenalty =
    0.15 * (1 - r.quality.labelCoverage) + 0.1 * r.quality.thinAreaFraction;
  const q =
    -qualityPenalty +
    0.3 * fid +
    0.2 * fidS +
    0.22 * (feat == null ? fidS : feat) -
    0.22 * frag -
    0.12 * red -
    0.1 * paint -
    0.1 * (k / 38) -
    0.06 * (r.dt / 5) -
    0.06 * A.tc * (r.dt / 5);
  return {
    score: +c01(q + 0.3).toFixed(3),
    fid,
    fidS,
    feat,
    frag,
    red,
    paint,
    regions: a.n,
    micro,
    meanError: se / sw,
    detailError: detailCount ? detailSum / detailCount : se / sw,
    coverage: r.quality.labelCoverage,
    actualColors: r.used.length,
  };
}
function recommendationKey() {
  const snapshot = captureInput(),
    controls = snapshot.controls;
  const ids = [
    "dt",
    "size",
    "land",
    "production-profile",
    "px",
    "brush-mm",
    "max-facets",
    "field-budget-mode",
    "min-facet-pixels",
    "tolerance-mm",
    "min-area-mm2",
    "fields-per-dm2",
    "min-font-pt",
    "smoothing",
    "repeat-lobe-numbers",
    "sc",
    "gl",
    "ff",
    "free",
    "seed",
  ];
  return JSON.stringify([
    imgSeq,
    crKey(),
    ids.map((id) => controls[id]),
    snapshot.pal,
    snapshot.excluded,
    R?.frameKey === imgSeq + "|" + crKey() ? Array.from(R.protect || []) : null,
  ]);
}
async function suggestSettings() {
  if (!img) return msg("Najpierw wgraj obraz.");
  if (!$("dt").value) {
    msg("Wybierz poziom trudności.");
    $("dt").focus();
    return;
  }
  const token = operation,
    image = imgSeq,
    oldLand = $("land").checked,
    requested = +$("dt").value,
    manualColors = $("nc").value,
    started = performance.now();
  let orientationChanged = false,
    committed = false;
  const b = $("sgb");
  b.disabled = true;
  try {
    if (
      !recommendationOrientationManual &&
      workflowView.cropKey !== workflowFrameKey()
    ) {
      const [w, h] = dm($("size").value, false);
      $("land").checked = RecommendationPolicy.orientation(
        img.naturalWidth,
        img.naturalHeight,
        w,
        h,
        oldLand,
      );
      orientationChanged = $("land").checked !== oldLand;
      if (orientationChanged) dc();
    }
    const key = recommendationKey();
    const apply = (V) => {
      checkOperation(token);
      if (
        imgSeq !== image ||
        recommendationKey() !== key ||
        $("nc").value !== manualColors
      )
        throw Error(
          "Ustawienia lub kadr zmieniły się podczas analizy. Przelicz rekomendacje ponownie.",
        );
      $("nc").value = V.recommended.nc;
      upd();
      committed = true;
      showSug(V, orientationChanged);
    };
    if (sugCache.k === key) {
      apply(sugCache.v);
      return;
    }
    const available = pal.filter((p) => p.on && !excl.has(hex(p.c))).length,
      free = $("free").checked;
    if (!free && !available) throw Error("Brak dozwolonych kolorów w palecie.");
    const limit = free ? 29 : Math.max(18, Math.min(29, available)),
      productionPx = outputPx(),
      px = Math.min(6, productionPx),
      recommendationFacetPixels = Math.round(
        +$("min-facet-pixels").value * (px / productionPx) ** 2,
      );
    msg("Analiza kadru…");
    await tick();
    checkOperation(token);
    const analyzeStart = performance.now(),
      A = await analyzeFrame(px),
      analysisMs = performance.now() - analyzeStart;
    checkOperation(token);
    const candidates = RecommendationPolicy.colors(limit),
      res = [];
    for (let i = 0; i < candidates.length; i++) {
      msg(`Analiza kadru: wariant ${i + 1}/${candidates.length}…`);
      await tick();
      checkOperation(token);
      const began = performance.now(),
        r = await build(+$("seed").value || 0, px, {
          nc: candidates[i],
          dt: requested,
          keepPri: true,
          recommendationFacetPixels,
        });
      checkOperation(token);
      res.push({
        nc: candidates[i],
        dt: requested,
        ...scoreCand(r, A, candidates[i]),
        elapsedMs: performance.now() - began,
      });
    }
    const choice = RecommendationPolicy.choose(res, requested),
      V = {
        recommended: choice.recommended,
        reference: choice.reference,
        allowance: choice.allowance,
        target: choice.target,
        requestedDifficulty: requested,
        candidates: res,
        text: `Ocena kadru: ${A.faces ? `${A.faces} twarzy` : A.animals ? `zwierzęta: ${A.petType}` : "scena bez wyraźnie rozpoznanych obiektów"}. Cel dla wybranej trudności: około ${choice.target} kolorów, zakres 18–29. Przy większej utracie jakości wybieramy inny wariant z tego zakresu.`,
        timing: {
          analysisMs,
          totalMs: performance.now() - started,
          candidates: res.map((r) => ({ colors: r.nc, ms: r.elapsedMs })),
        },
        analysis: {
          colorComplexity: A.cc,
          edgeComplexity: A.ec,
          textureComplexity: A.tc,
          faces: A.faces,
          animals: A.animals,
        },
      };
    apply(V);
    sugCache = { k: key, v: V };
  } catch (error) {
    if (!$("sgo").hidden)
      $("sgr").textContent =
        "Nowa analiza nie powiodła się. Zachowano dotychczasową liczbę kolorów; możesz poprawić ustawienia lub ponowić analizę.";
    msg("Błąd analizy. Nie zastosowano rekomendacji: " + error.message);
  } finally {
    if (
      !committed &&
      orientationChanged &&
      imgSeq === image &&
      !recommendationOrientationManual &&
      $("land").checked !== oldLand
    ) {
      $("land").checked = oldLand;
      dc();
    }
    b.disabled = false;
  }
}
function showSug(V, orientationChanged = false) {
  workflowView.settingsMode = "auto";
  const best = V.recommended;
  $("sgt").textContent =
    `Ustawienia dobrane i zastosowane:\nKolory: do ${best.nc} (w próbce użyto ${best.actualColors})\nTrudność: ${PBN.difficultyPreset(V.requestedDifficulty).label}\nOrientacja: ${$("land").checked ? "pozioma" : "pionowa"}${orientationChanged ? " — dopasowana do proporcji zdjęcia" : recommendationOrientationManual ? " — wybrana ręcznie" : ""}\n\n${V.text}\nAnaliza na małej kopii; końcowa kontrola nastąpi po generowaniu.`;
  if ($("detdbg").checked)
    $("sgt").textContent +=
      `\nTesty: ${V.candidates.map((r) => `${r.nc}: ΔE ${r.meanError.toFixed(2)}, detale ${r.detailError.toFixed(2)}`).join("; ")}\nCzas analizy: ${(V.timing.totalMs / 1000).toFixed(1)} s`;
  $("sgr").textContent =
    "Możesz kliknąć Generuj albo ręcznie zmienić ustawienia.";
  $("sgo").hidden = false;
  syncSettingsSummary();
  msg(
    "Rekomendacje zastosowane. Kliknij Generuj lub zmień ustawienia ręcznie.",
  );
}
$("sgb").onclick = () => exclusive(suggestSettings);
