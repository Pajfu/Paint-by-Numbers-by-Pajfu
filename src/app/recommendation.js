// ---- Sugerowanie liczby kolorów (10–38) i szczegółowości (1–5) dla AKTUALNEGO kadru ----
// Etap A: szybka analiza małej kopii (złożoność kolorów, krawędzie, tekstura, obiekty/cechy) -> punkt startowy.
// Etap B: ~7 kandydatów liczonych prawdziwym build() w niskiej rozdzielczości (px=6) i oceniana funkcja jakości (balans wierności, cech, rozdrobnienia i malowalności).
let sugCache = { k: null, v: null };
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
    sn = 0;
  for (let i = 0; i < N; i++) {
    const c = PL[cm[i]],
      e = Math.hypot(
        Lo[i * 3] - c[0],
        Lo[i * 3 + 1] - c[1],
        Lo[i * 3 + 2] - c[2],
      ),
      w = pri ? (pri[i] >= 3 ? 4 : pri[i] > 0 ? 1.5 : 1) : 1;
    se += e * w;
    sw += w;
    if (pri && pri[i] > 0) {
      ss += e;
      sn++;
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
  };
}
async function suggestSettings() {
  const operationToken = operation;
  if (!img) {
    msg("Najpierw wgraj obraz.");
    return;
  }
  const snapshot = captureInput(),
    free = $("free").checked,
    on = pal.filter((p) => p.on && !excl.has(hex(p.c))).length,
    lim = free ? 38 : Math.max(2, Math.min(38, on)),
    key = [
      imgSeq,
      crKey(),
      snapshot.controls["brush-mm"].value,
      snapshot.controls["max-facets"].value,
      snapshot.controls["field-budget-mode"].value,
      snapshot.controls["min-facet-pixels"].value,
      snapshot.controls["tolerance-mm"].value,
      snapshot.controls["min-area-mm2"].value,
      snapshot.controls["fields-per-dm2"].value,
      snapshot.controls["min-font-pt"].value,
      snapshot.controls["smoothing"].value,
      snapshot.controls["repeat-lobe-numbers"].checked,
      R?.frameKey === imgSeq + "|" + crKey() && R.protect
        ? Array.from(R.protect).join(",")
        : "",
      scn().v,
      $("gl").checked,
      $("ff").checked,
      free,
      on,
      PBN.paletteKey(pal) + "/" + [...excl].join(),
      JSON.stringify(snapshot.pal.map((paint) => paint.id || null)),
      +$("seed").value,
    ].join("|");
  if (sugCache.k === key) {
    showSug(sugCache.v);
    return;
  }
  const b = $("sgb");
  b.disabled = true;
  msg("Analiza kadru…");
  await tick();
  try {
    const A = await analyzeFrame(6),
      W = A.cc * 0.45 + A.ec * 0.25 + A.sub * 0.15 + A.bg * 0.15,
      sz = dm($("size").value, $("land").checked),
      af = c01(((sz[0] * sz[1]) / 2025 - 1) / 1.2);
    const raw0 = Math.round(
        10 + (0.5 * A.cc + 0.25 * A.ec + 0.15 * A.sub + 0.1 * af) * 26,
      ),
      c0 = Math.max(10, Math.min(38, raw0)),
      d0 = Math.max(
        1,
        Math.min(
          5,
          Math.round(
            1 +
              (0.4 * A.ec +
                0.3 * A.sub +
                0.15 * af +
                0.1 * A.cc +
                0.05 * A.bg) *
                4 -
              0.4 * A.tc,
          ),
        ),
      );
    const cand = [];
    const add = (c, d) => {
      c = Math.min(Math.max(10, Math.min(38, c)), lim);
      d = Math.max(1, Math.min(5, d));
      if (!cand.some((x) => x.nc === c && x.dt === d))
        cand.push({ nc: c, dt: d });
    };
    add(c0, d0);
    add(c0 - 3, d0);
    add(c0 + 3, d0);
    add(c0, d0 - 1);
    add(c0, d0 + 1);
    add(c0 - 4, d0 - 1);
    add(c0 + 4, d0 + 1);
    const res = [];
    for (let i = 0; i < cand.length; i++) {
      msg(`Analiza kadru: wariant ${i + 1}/${cand.length}…`);
      await tick();
      checkOperation(operationToken);
      const r = await build(+$("seed").value || 0, 6, {
          nc: cand[i].nc,
          dt: cand[i].dt,
          keepPri: true,
        }),
        sc = scoreCand(r, A, cand[i].nc);
      res.push({ ...cand[i], ...sc });
      r.pri = null;
    }
    res.sort((p, q) => q.score - p.score);
    const best = res[0],
      cost = (x) => x.nc + x.dt * 5,
      near = res.filter((x) => x !== best && x.score >= best.score - 0.08),
      simp =
        near
          .filter((x) => cost(x) < cost(best))
          .sort((p, q) => cost(p) - cost(q))[0] || null,
      det =
        near
          .filter((x) => cost(x) > cost(best))
          .sort((p, q) => cost(q) - cost(p))[0] || null,
      second = res[1] ? res[1].score : best.score - 0.1;
    const conf = c01(
        0.45 +
          (best.score - second) * 4 +
          (A.faces || A.animals ? 0.12 : 0) +
          (res.length >= 5 ? 0.1 : 0),
      ),
      sbj =
        [
          A.faces ? `portret człowieka (${A.faces})` : "",
          A.animals ? `zwierzę: ${A.petType}` : "",
        ]
          .filter(Boolean)
          .join(" + ") || "scena bez wyraźnego obiektu";
    const V = {
      recommended: best,
      simpler: simp,
      detailed: det,
      confidence: +conf.toFixed(2),
      optimal: Math.max(10, Math.min(38, raw0)),
      avail: lim,
      free,
      text: `Ocena: ${sbj}; kolory ${A.cc > 0.6 ? "zróżnicowane" : A.cc > 0.35 ? "umiarkowane" : "proste"}, tło ${A.bg > 0.55 ? "złożone" : A.bg > 0.25 ? "średnio złożone" : "proste"}${A.feats ? `, ważnych cech: ${A.feats}` : ""}${A.tc > 0.5 ? ", dużo tekstury (będzie uproszczona)" : ""}.`,
      analysis: {
        colorComplexity: +A.cc.toFixed(2),
        edgeComplexity: +A.ec.toFixed(2),
        textureComplexity: +A.tc.toFixed(2),
        subjectComplexity: +A.sub.toFixed(2),
        backgroundComplexity: +A.bg.toFixed(2),
        faces: A.faces,
        animals: A.animals,
        importantFeatureCount: A.feats,
      },
      tested: res.map((x) => `${x.nc}/${x.dt}=${x.score}`).join("  "),
    };
    sugCache = { k: key, v: V };
    showSug(V);
  } catch (e) {
    msg("Błąd analizy: " + e.message);
  }
  b.disabled = false;
}
function showSug(V) {
  const R2 = V.recommended,
    lv =
      V.confidence >= 0.75
        ? "wysoka"
        : V.confidence >= 0.5
          ? "średnia"
          : "niska",
    q = (x) =>
      x ? `${x.nc} kolorów / ${PBN.difficultyPreset(x.dt).label}` : "";
  let t = `Sugerowane ustawienia:\nKolory: ${R2.nc}\nPoziom trudności: ${PBN.difficultyPreset(R2.dt).label}\n\n${V.text}\nStabilność rankingu (heurystyka): ${lv} (${V.confidence})`;
  if (!V.free && V.optimal > V.avail)
    t += `\n\nOptymalnie: ${V.optimal} kolorów\nDostępne w aktywnej palecie: ${V.avail}\nUżyta sugestia: ${R2.nc}`;
  if ($("detdbg").checked) {
    const a = V.analysis;
    t += `\n\nPBN ANALYSIS\nColor complexity: ${a.colorComplexity}\nEdge complexity: ${a.edgeComplexity}\nTexture/noise: ${a.textureComplexity}\nSubject complexity: ${a.subjectComplexity}\nBackground: ${a.backgroundComplexity}\nFaces: ${a.faces}  Animals: ${a.animals}  Features: ${a.importantFeatureCount}\nTested (colors/detail=score): ${V.tested}\nRecommended: colors=${R2.nc} detail=${R2.dt} score=${R2.score}`;
  }
  $("sgt").textContent = t;
  const o = $("sgr");
  o.innerHTML = "";
  [
    ["Zastosuj sugestię", R2, "p"],
    ["Prostszy wzór", V.simpler, ""],
    ["Więcej szczegółów", V.detailed, ""],
  ].forEach(([n, x, c]) => {
    if (!x) return;
    const bt = document.createElement("button");
    bt.className = c;
    bt.textContent = `${n}: ${q(x)}`;
    bt.onclick = () => {
      $("nc").value = x.nc;
      $("dt").value = x.dt;
      upd();
      msg(
        `Ustawiono: ${x.nc} kolorów, poziom ${PBN.difficultyPreset(x.dt).label}`,
      );
    };
    o.append(bt);
  });
  $("sgo").hidden = false;
  msg("Gotowe – sugestia pod suwakami.");
}
$("sgb").onclick = () => exclusive(suggestSettings);
