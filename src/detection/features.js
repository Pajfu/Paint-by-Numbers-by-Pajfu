async function faces(cv, W, H, d, noSkin) {
  const m = new Uint8Array(W * H);
  let n = 0;
  const bx = [];
  if (window.FaceDetector) {
    try {
      const f = await new FaceDetector({ maxDetectedFaces: 12 }).detect(cv);
      for (const r of f) {
        const b = r.boundingBox,
          cx = b.x + b.width / 2,
          cy = b.y + b.height / 2,
          rx = b.width * 0.7,
          ry = b.height * 0.8;
        n++;
        bx.push({
          x: b.x,
          y: b.y,
          w: b.width,
          h: b.height,
          lm: r.landmarks || [],
        });
        for (let y = Math.max(0, (cy - ry) | 0); y < Math.min(H, cy + ry); y++)
          for (
            let x = Math.max(0, (cx - rx) | 0);
            x < Math.min(W, cx + rx);
            x++
          )
            if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1)
              m[y * W + x] = 1;
      }
      if (n) return [m, n, bx];
    } catch (e) {}
  }
  if (noSkin) return [m, n, bx]; // tryb Auto: bez heurystyki skóry (ryzyko fałszywych twarzy w pejzażach)
  for (let i = 0; i < W * H; i++) {
    const r = d[i * 4],
      g = d[i * 4 + 1],
      b = d[i * 4 + 2],
      cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b,
      cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
    if (cb > 77 && cb < 127 && cr > 133 && cr < 173 && r > g && r > b && r > 80)
      m[i] = 1;
  }
  maj(m, W, H);
  maj(m, W, H);
  const a = an(m, W, H);
  let bi = -1,
    ba = 0;
  for (let r = 0; r < a.n; r++) {
    const ar = a.off[r + 1] - a.off[r];
    if (m[a.od[a.off[r]]] && ar > ba) {
      ba = ar;
      bi = r;
    }
  }
  if (bi >= 0 && ba > W * H * 0.01) {
    let x0 = W,
      x1 = 0,
      y0 = H,
      y1 = 0;
    for (let q = a.off[bi]; q < a.off[bi + 1]; q++) {
      const p = a.od[q],
        x = p % W,
        y = (p / W) | 0;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    bx.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, lm: [] });
  }
  return [m, -1, bx];
}
function ell(a, W, H, cx, cy, rx, ry, bit) {
  for (let y = Math.max(0, (cy - ry) | 0); y < Math.min(H, cy + ry); y++)
    for (let x = Math.max(0, (cx - rx) | 0); x < Math.min(W, cx + rx); x++)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) a[y * W + x] |= bit;
}
// Legacy fallback shares the modern strong-containment/person-support policy.
// Recompose the mask without mutating detector data or clearing a real face
// where accepted and rejected ellipses overlap. Forced human scenes stay intact.
function filterLegacyPetFaces(mask, boxes, animal, W, H, forcedHuman = false) {
  if (!animal || forcedHuman) return { mask, boxes, rejected: 0 };
  const rejected = new Set(
    FaceSearch.petConflicts(
      boxes.map((box) => ({ box })),
      animal,
    ),
  );
  if (!rejected.size) return { mask, boxes, rejected: 0 };
  const kept = boxes.filter((_, i) => !rejected.has(i)),
    result = mask.slice(),
    accepted = new Uint8Array(W * H),
    removed = new Uint8Array(W * H);
  for (const f of kept)
    ell(accepted, W, H, f.x + f.w / 2, f.y + f.h / 2, f.w * 0.7, f.h * 0.8, 1);
  for (const i of rejected) {
    const f = boxes[i];
    ell(
      removed,
      W,
      H,
      f.x + f.w / 2,
      f.y + f.h / 2,
      Math.max(2, f.w * 0.82),
      Math.max(2, f.h * 0.92),
      1,
    );
  }
  for (let i = 0; i < result.length; i++)
    if (removed[i] && !accepted[i]) result[i] = 0;
  return { mask: result, boxes: kept, rejected: rejected.size };
}
function rfe(L, W, H, cx, cy, rx, ry) {
  const x0 = cx,
    y0 = cy;
  for (let it = 0; it < 2; it++) {
    const v = [];
    for (
      let y = Math.max(0, (cy - ry * 1.5) | 0);
      y < Math.min(H, cy + ry * 1.5);
      y++
    )
      for (
        let x = Math.max(0, (cx - rx * 1.5) | 0);
        x < Math.min(W, cx + rx * 1.5);
        x++
      )
        v.push([L[(y * W + x) * 3], x, y]);
    if (v.length < 10) break;
    v.sort((p, q) => p[0] - q[0]);
    const m = Math.max(3, (v.length * 0.12) | 0);
    let sx = 0,
      sy = 0;
    for (let q = 0; q < m; q++) {
      sx += v[q][1];
      sy += v[q][2];
    }
    cx = sx / m;
    cy = sy / m;
  }
  return [
    Math.max(x0 - rx * 0.6, Math.min(x0 + rx * 0.6, cx)),
    Math.max(y0 - ry * 0.8, Math.min(y0 + ry * 0.8, cy)),
  ];
}
function feat(boxes, W, H, sel, L) {
  const a = new Uint8Array(W * H);
  for (const f of boxes) {
    const put = (t, est, bit, rf) => {
      const Ls = (f.lm || []).filter(
        (l) => l.type === t && l.locations && l.locations.length,
      );
      if (Ls.length)
        Ls.forEach((l) => {
          let x0 = 1e9,
            x1 = -1e9,
            y0 = 1e9,
            y1 = -1e9;
          l.locations.forEach((q) => {
            x0 = Math.min(x0, q.x);
            x1 = Math.max(x1, q.x);
            y0 = Math.min(y0, q.y);
            y1 = Math.max(y1, q.y);
          });
          ell(
            a,
            W,
            H,
            (x0 + x1) / 2,
            (y0 + y1) / 2,
            Math.max((x1 - x0) * 0.9, f.w * 0.1),
            Math.max((y1 - y0) * 0.9, f.h * 0.07),
            bit,
          );
        });
      else
        est.forEach((e) => {
          let cx = f.x + e[0] * f.w,
            cy = f.y + e[1] * f.h;
          const rx = e[2] * f.w,
            ry = e[3] * f.h;
          if (rf) [cx, cy] = rfe(L, W, H, cx, cy, rx, ry);
          ell(a, W, H, cx, cy, rx, ry, bit);
        });
    };
    if (sel.e)
      put(
        "eye",
        [
          [0.3, 0.38, 0.17, 0.1],
          [0.7, 0.38, 0.17, 0.1],
        ],
        1,
        1,
      );
    if (sel.n) put("nose", [[0.5, 0.58, 0.15, 0.15]], 2);
    if (sel.m) put("mouth", [[0.5, 0.78, 0.23, 0.1]], 4);
  }
  return a;
}
// ---------- Detekcja twarzy / oczu / tęczówek / źrenic: MediaPipe Face Landmarker + lokalna analiza pikseli ----------
// Wszystko liczy się lokalnie w przeglądarce (z sieci pobierane są tylko biblioteka i model). Aby użyć plików lokalnych, podmień adresy w MPC.
const MPC = {
  lib: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/vision_bundle.mjs",
  wasm: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
  model:
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  animal:
    "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite",
};
// Indeksy siatki MediaPipe Face Mesh (478 pkt, w tym tęczówki). "L"/"R" = oko OSOBY (L leży po PRAWEJ stronie obrazu). Kontury to zamknięte pętle; w tęczówce [0] = środek.
const LMI = {
  eyeL: [
    263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390,
    249,
  ],
  eyeR: [
    33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7,
  ],
  irisL: [473, 474, 475, 476, 477],
  irisR: [468, 469, 470, 471, 472],
  // kanoniczne punkty siatki: nos = otoczka wypukła; nozdrza = ROI przy 98/97 i 327/326; usta zewnętrzne/wewnętrzne = pętle LIPS. Zweryfikuj wizualnie w debugu.
  nose: [
    6, 197, 195, 5, 4, 1, 2, 98, 97, 326, 327, 129, 358, 49, 279, 64, 294, 48,
    278,
  ],
  lipsO: [
    61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0,
    37, 39, 40, 185,
  ],
  lipsI: [
    78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13,
    82, 81, 80, 191,
  ],
  oval: [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379,
    378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
    162, 21, 54, 103, 67, 109,
  ],
};
const PB = {
  LE: 1,
  RE: 2,
  LI: 4,
  RI: 8,
  LP: 16,
  RP: 32,
  NO: 64,
  NS: 128,
  LIP: 256,
  INN: 512,
  OPN: 1024,
  GF: 2048,
  GL: 4096,
}; // bity w masce `parts` (jedna tablica na wszystkie maski oczu)
let mpP = null,
  mpCropP = null,
  mpFail = "",
  mpInfo = { stage: "idle", source: "", delegate: "", detail: "", stack: "" },
  fcache = { k: null, v: null };
async function mpImport() {
  mpInfo.stage = "import";
  mpInfo.source = MPC.lib;
  mpInfo.detail = "";
  mpInfo.stack = "";
  try {
    const ns = await import(MPC.lib),
      m =
        ns.FilesetResolver && ns.FaceLandmarker
          ? ns
          : ns.default &&
              ns.default.FilesetResolver &&
              ns.default.FaceLandmarker
            ? ns.default
            : null;
    if (
      !m ||
      typeof m.FilesetResolver.forVisionTasks !== "function" ||
      typeof m.FaceLandmarker.createFromOptions !== "function"
    )
      throw new Error(
        "Załadowano moduł, ale brak prawidłowych eksportów FilesetResolver/FaceLandmarker. exports=" +
          Object.keys(ns).slice(0, 20).join(","),
      );
    mpInfo.stage = "import-ready";
    return m;
  } catch (e) {
    mpInfo.detail = String(e.message || e);
    mpInfo.stack = String(e.stack || "");
    throw e;
  }
}
function mpLoad(forCrops = false) {
  const cached = forCrops ? mpCropP : mpP;
  if (cached) return cached;
  const promise = (async () => {
    if (globalThis.PBN_ORDER_DETECTORS) {
      const model = await globalThis.PBN_ORDER_DETECTORS.get(
        forCrops ? "face-crop" : "face",
      );
      mpInfo = {
        stage: "ready",
        source: MPC.lib,
        delegate: "CPU (default)",
        detail: "",
        stack: "",
      };
      mpFail = "";
      return model;
    }
    const m = await mpImport();
    mpInfo.stage = "wasm";
    const fs = await m.FilesetResolver.forVisionTasks(MPC.wasm);
    mpInfo.stage = "wasm-ready";
    // Najpierw stabilna ścieżka CPU z ustawieniem domyślnym biblioteki. Nie przekazujemy delegate:'CPU',
    // Unikamy nazwy DOM "dbg": MediaPipe/Emscripten używa własnej funkcji dbg(), więc globalny element window.dbg powoduje kolizję.
    mpInfo.stage = "model-cpu";
    mpInfo.delegate = "CPU (default)";
    const lm = await m.FaceLandmarker.createFromOptions(
      fs,
      detectorOptions(forCrops ? "face-crop" : "face", MPC),
    );
    mpInfo.stage = "ready";
    mpFail = "";
    mpInfo.detail = "";
    mpInfo.stack = "";
    return lm;
  })().catch((e) => {
    if (forCrops) mpCropP = null;
    else mpP = null;
    mpInfo.stage = "load-error";
    mpInfo.detail = String(e.message || e);
    mpInfo.stack = String(e.stack || "");
    throw e;
  });
  if (forCrops) mpCropP = promise;
  else mpP = promise;
  return promise;
}
function pip(c, x, y) {
  let r = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++)
    if (
      c[i].y > y !== c[j].y > y &&
      x < ((c[j].x - c[i].x) * (y - c[i].y)) / (c[j].y - c[i].y) + c[i].x
    )
      r = !r;
  return r;
}
function polyArea(c) {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++)
    a += c[j].x * c[i].y - c[i].x * c[j].y;
  return Math.abs(a) / 2;
}
function fillPoly(a, W, H, c, bit) {
  const ys = c.map((p) => p.y);
  for (
    let y = Math.max(0, Math.floor(Math.min(...ys)));
    y <= Math.min(H - 1, Math.ceil(Math.max(...ys)));
    y++
  ) {
    const xs = [],
      yy = y + 0.5;
    for (let i = 0, j = c.length - 1; i < c.length; j = i++)
      if (c[i].y > yy !== c[j].y > yy)
        xs.push(
          c[i].x + ((yy - c[i].y) / (c[j].y - c[i].y)) * (c[j].x - c[i].x),
        );
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (
        let x = Math.max(0, Math.round(xs[k]));
        x < Math.min(W, Math.round(xs[k + 1]));
        x++
      )
        a[y * W + x] |= bit;
  }
}
// Źrenica = osobna analiza pikseli w ROI tęczówki (nie "najciemniejszy piksel"): kilka progów ciemności -> składowe -> wypełnienie refleksu -> scoring.
// score = 0.22*ciemność + 0.25*kontrast z otoczeniem + 0.20*okrągłość + 0.15*rozmiar(0.2–0.55 r tęczówki) + 0.18*położenie w tęczówce, razy kara za styk z powieką (rzęsy/kreska).
// Zwraca detected=false, gdy score<0.52 albo kontrast<0.2 (lepszy brak detekcji niż fałszywa).
function findPupil(dat, W, H, ic, r, parts, bE, bP) {
  const none = { detected: false, confidence: 0 },
    x0 = Math.max(0, Math.floor(ic.x - r)),
    y0 = Math.max(0, Math.floor(ic.y - r)),
    w = Math.min(W, Math.ceil(ic.x + r) + 1) - x0,
    h = Math.min(H, Math.ceil(ic.y + r) + 1) - y0,
    n = w * h,
    Lm = new Float32Array(n),
    ok = new Uint8Array(n),
    inE = new Uint8Array(n),
    vals = [],
    cl = (v) => Math.max(0, Math.min(1, v));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = (y0 + y) * W + x0 + x,
        i = y * w + x;
      Lm[i] = lab(dat[g * 4], dat[g * 4 + 1], dat[g * 4 + 2])[0];
      inE[i] = parts[g] & bE ? 1 : 0;
      if (
        inE[i] &&
        Math.hypot(x0 + x + 0.5 - ic.x, y0 + y + 0.5 - ic.y) <= r * 0.95
      ) {
        ok[i] = 1;
        vals.push(Lm[i]);
      }
    }
  if (vals.length < Math.max(20, r * r * 1.2)) return none;
  vals.sort((a, b) => a - b);
  const med = vals[vals.length >> 1];
  let best = null;
  for (const pc of [0.08, 0.12, 0.17, 0.23, 0.3, 0.38]) {
    const T = vals[Math.min(vals.length - 1, Math.floor(vals.length * pc))],
      id = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (id[s] || !ok[s] || Lm[s] > T) continue;
      const st = [s],
        pts = [s];
      id[s] = 1;
      while (st.length) {
        const p = st.pop(),
          px = p % w,
          py = (p / w) | 0;
        for (const q of [
          px > 0 ? p - 1 : -1,
          px < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1,
        ])
          if (q >= 0 && !id[q] && ok[q] && Lm[q] <= T) {
            id[q] = 1;
            st.push(q);
            pts.push(q);
          }
      }
      if (pts.length < 4) continue;
      const rows = {};
      pts.forEach((p) => {
        const y = (p / w) | 0,
          x = p % w,
          o = rows[y] || (rows[y] = [x, x]);
        o[0] = Math.min(o[0], x);
        o[1] = Math.max(o[1], x);
      });
      const fill = [];
      let mnx = 1e9,
        mxx = -1,
        mny = 1e9,
        mxy = -1;
      for (const y in rows) {
        const o = rows[y];
        mnx = Math.min(mnx, o[0]);
        mxx = Math.max(mxx, o[1]);
        mny = Math.min(mny, +y);
        mxy = Math.max(mxy, +y);
        for (let x = o[0]; x <= o[1]; x++) fill.push(+y * w + x);
      }
      const A = fill.length,
        bw = mxx - mnx + 1,
        bh = mxy - mny + 1,
        rp = Math.sqrt(A / Math.PI),
        ratio = rp / r;
      if (A < 5 || ratio > 0.7) continue;
      const inF = new Uint8Array(n),
        seen = new Uint8Array(n);
      fill.forEach((p) => (inF[p] = 1));
      let sx = 0,
        sy = 0,
        sl = 0,
        rl = 0,
        rn = 0,
        lid = 0;
      fill.forEach((p) => {
        const px = p % w,
          py = (p / w) | 0;
        sx += px;
        sy += py;
        sl += Lm[p];
        if (
          px === 0 ||
          py === 0 ||
          px === w - 1 ||
          py === h - 1 ||
          !inE[p - 1] ||
          !inE[p + 1] ||
          !inE[p - w] ||
          !inE[p + w]
        )
          lid++;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const X = px + dx,
              Y = py + dy;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const q = Y * w + X;
            if (ok[q] && !inF[q] && !seen[q]) {
              seen[q] = 1;
              rl += Lm[q];
              rn++;
            }
          }
      });
      const mx = sx / A + x0 + 0.5,
        my = sy / A + y0 + 0.5,
        cL = sl / A,
        circ =
          (Math.min(1, A / ((Math.PI * bw * bh) / 4)) * Math.min(bw, bh)) /
          Math.max(bw, bh),
        size =
          ratio < 0.2
            ? cl((ratio - 0.08) / 0.12)
            : ratio <= 0.55
              ? 1
              : cl(1 - (ratio - 0.55) / 0.15),
        dark = cl((med - cL) / 18),
        contr = cl(((rn ? rl / rn : cL) - cL) / 14),
        pos = cl(1 - Math.hypot(mx - ic.x, my - ic.y) / r / 0.75),
        lf = lid / A,
        pen = lf > 0.35 ? 0.6 : lf > 0.15 ? 0.85 : 1,
        score =
          (0.22 * dark + 0.25 * contr + 0.2 * circ + 0.15 * size + 0.18 * pos) *
          pen;
      if (contr > 0.2 && (!best || score > best.score))
        best = { score, mx, my, rp, fill, bw, bh };
    }
  }
  if (!best || best.score < 0.52) return none;
  const mark = new Uint8Array(n),
    add = [];
  best.fill.forEach((p) => (mark[p] = 1)); // maska źrenicy = wypełniony kandydat + 1 px marginesu (tylko wewnątrz oka)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (
        !mark[i] &&
        inE[i] &&
        ((x > 0 && mark[i - 1]) ||
          (x < w - 1 && mark[i + 1]) ||
          (y > 0 && mark[i - w]) ||
          (y < h - 1 && mark[i + w]))
      )
        add.push(i);
    }
  best.fill.concat(add).forEach((p) => {
    parts[(y0 + ((p / w) | 0)) * W + x0 + (p % w)] |= bP;
  });
  return {
    detected: true,
    confidence: +Math.min(1, best.score).toFixed(2),
    centerX: best.mx,
    centerY: best.my,
    radius: best.rp,
    bbox: {
      x: best.mx - best.bw / 2,
      y: best.my - best.bh / 2,
      width: best.bw,
      height: best.bh,
    },
  };
}
// Geometria jednego oka: kontur -> maska oka (wielokąt, nie elipsa) -> tęczówka z landmarków -> źrenica z pikseli. Oko niewidoczne => bez maski.
// ---- nos / usta / okulary (wspólny moduł geometrii twarzy) ----
function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y),
    cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x),
    lo = [],
    up = [];
  for (const q of p) {
    while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0)
      lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0)
      up.pop();
    up.push(q);
  }
  lo.pop();
  up.pop();
  return lo.concat(up);
}
// Ogólny detektor ciemnej, zwartej plamy w ROI (elipsa): kilka progów -> składowe -> score (ciemność, kontrast z otoczeniem, okrągłość, położenie). Zwraca null przy niskiej pewności.
function darkBlob(dat, W, H, cx, cy, rx, ry, o) {
  o = o || {};
  const x0 = Math.max(0, Math.floor(cx - rx)),
    y0 = Math.max(0, Math.floor(cy - ry)),
    w = Math.min(W, Math.ceil(cx + rx) + 1) - x0,
    h = Math.min(H, Math.ceil(cy + ry) + 1) - y0;
  if (w < 4 || h < 4) return null;
  const n = w * h,
    Lm = new Float32Array(n),
    ok = new Uint8Array(n),
    vals = [],
    cl = (v) => Math.max(0, Math.min(1, v));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = (y0 + y) * W + x0 + x,
        i = y * w + x;
      Lm[i] = lab(dat[g * 4], dat[g * 4 + 1], dat[g * 4 + 2])[0];
      if (
        ((x0 + x + 0.5 - cx) / rx) ** 2 + ((y0 + y + 0.5 - cy) / ry) ** 2 <=
          1 &&
        (!o.allow || o.allow[g])
      ) {
        ok[i] = 1;
        vals.push(Lm[i]);
      }
    }
  if (vals.length < 12) return null;
  vals.sort((a, b) => a - b);
  const med = vals[vals.length >> 1],
    area = vals.length;
  let best = null;
  for (const pc of o.pcs || [0.06, 0.1, 0.16, 0.24]) {
    const T = vals[Math.min(vals.length - 1, Math.floor(vals.length * pc))],
      id = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (id[s] || !ok[s] || Lm[s] > T) continue;
      const st = [s],
        pts = [s];
      id[s] = 1;
      while (st.length) {
        const p = st.pop(),
          px = p % w,
          py = (p / w) | 0;
        for (const q of [
          px > 0 ? p - 1 : -1,
          px < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1,
        ])
          if (q >= 0 && !id[q] && ok[q] && Lm[q] <= T) {
            id[q] = 1;
            st.push(q);
            pts.push(q);
          }
      }
      const A = pts.length,
        fr = A / area;
      if (A < 4 || fr < (o.minF || 0.02) || fr > (o.maxF || 0.5)) continue;
      let mnx = 1e9,
        mxx = -1,
        mny = 1e9,
        mxy = -1,
        sx = 0,
        sy = 0,
        sl = 0;
      pts.forEach((p) => {
        const x = p % w,
          y = (p / w) | 0;
        mnx = Math.min(mnx, x);
        mxx = Math.max(mxx, x);
        mny = Math.min(mny, y);
        mxy = Math.max(mxy, y);
        sx += x;
        sy += y;
        sl += Lm[p];
      });
      const bw = mxx - mnx + 1,
        bh = mxy - mny + 1,
        asp = Math.min(bw, bh) / Math.max(bw, bh);
      if (asp < (o.minAsp || 0.3)) continue;
      const inF = new Uint8Array(n),
        seen = new Uint8Array(n);
      pts.forEach((p) => (inF[p] = 1));
      let rl = 0,
        rn = 0;
      pts.forEach((p) => {
        const px = p % w,
          py = (p / w) | 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const X = px + dx,
              Y = py + dy;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const q = Y * w + X;
            if (ok[q] && !inF[q] && !seen[q]) {
              seen[q] = 1;
              rl += Lm[q];
              rn++;
            }
          }
      });
      const mx = sx / A,
        my = sy / A,
        cL = sl / A,
        dark = cl((med - cL) / 18),
        contr = cl(((rn ? rl / rn : cL) - cL) / 14),
        circ = Math.min(1, (A / (bw * bh)) * 1.27) * asp,
        pos = cl(
          1 - Math.hypot((x0 + mx - cx) / rx, (y0 + my - cy) / ry) / 1.1,
        ),
        score = 0.28 * dark + 0.3 * contr + 0.2 * circ + 0.22 * pos;
      if (contr > 0.2 && (!best || score > best.score))
        best = {
          score,
          contr,
          mx: x0 + mx + 0.5,
          my: y0 + my + 0.5,
          bw,
          bh,
          fill: pts.map((p) => (y0 + ((p / w) | 0)) * W + x0 + (p % w)),
        };
    }
  }
  return best && best.score >= (o.th || 0.5) ? best : null;
}
function noseGeo(P, box, parts, W, H, dat) {
  const pts = LMI.nose.map(P),
    hl = hull(pts),
    xs = pts.map((p) => p.x),
    ys = pts.map((p) => p.y),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    nw = Math.max(...xs) - x0,
    nh = Math.max(...ys) - y0;
  const n = {
    visible: nw > box.w * 0.08 && nh > box.h * 0.05 && polyArea(hl) > 20,
    confidence: +Math.min(1, nw / (box.w * 0.2)).toFixed(2),
    contour: hl,
    bbox: { x: x0, y: y0, width: nw, height: nh },
    nostrils: { detected: false, confidence: 0, left: null, right: null },
  };
  if (!n.visible) return n;
  fillPoly(parts, W, H, hl, PB.NO);
  const r = nw * 0.22,
    ns = n.nostrils;
  [
    ["left", 98, 97],
    ["right", 327, 326],
  ].forEach(([k, a, b]) => {
    const A = P(a),
      B = P(b),
      bl = darkBlob(
        dat,
        W,
        H,
        (A.x + B.x) / 2,
        (A.y + B.y) / 2 - nw * 0.04,
        r,
        r * 0.7,
        {
          pcs: [0.08, 0.14, 0.22, 0.32],
          minF: 0.04,
          maxF: 0.55,
          minAsp: 0.25,
          th: 0.5,
          allow: null,
        },
      );
    if (bl) {
      ns[k] = {
        centerX: bl.mx,
        centerY: bl.my,
        width: bl.bw,
        height: bl.bh,
        confidence: +Math.min(1, bl.score).toFixed(2),
      };
      bl.fill.forEach((g) => {
        parts[g] |= PB.NS;
        for (const q of [g - 1, g + 1, g - W, g + W])
          if (q >= 0 && q < W * H && parts[q] & PB.NO) parts[q] |= PB.NS;
      });
    }
  });
  const c = [ns.left, ns.right].filter(Boolean);
  if (c.length) {
    ns.detected = true;
    ns.confidence = +(
      (c.reduce((s, q) => s + q.confidence, 0) / c.length) *
      (c.length == 2 ? 1 : 0.8)
    ).toFixed(2);
  }
  return n;
}
function mouthGeo(P, box, parts, W, H, dat) {
  const o = LMI.lipsO.map(P),
    i = LMI.lipsI.map(P),
    xs = o.map((p) => p.x),
    ys = o.map((p) => p.y),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    ow = Math.max(...xs) - x0,
    oh = Math.max(...ys) - y0;
  const m = {
    visible: ow > box.w * 0.15 && polyArea(o) > 30,
    confidence: +Math.min(1, ow / (box.w * 0.32)).toFixed(2),
    outerContour: o,
    innerContour: i,
    corners: { left: P(61), right: P(291) },
    mouthOpening: { detected: false, confidence: 0 },
  };
  if (!m.visible) return m;
  fillPoly(parts, W, H, o, PB.LIP);
  fillPoly(parts, W, H, i, PB.INN);
  const ix = i.map((p) => p.x),
    iy = i.map((p) => p.y),
    ih = Math.max(...iy) - Math.min(...iy),
    ia = polyArea(i);
  if (ih / Math.max(ow, 1) > 0.05 && ia > 12) {
    let si = 0,
      ni = 0,
      sl = 0,
      nl = 0;
    for (
      let y = Math.max(0, Math.floor(y0));
      y <= Math.min(H - 1, Math.ceil(y0 + oh));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(x0));
        x <= Math.min(W - 1, Math.ceil(x0 + ow));
        x++
      ) {
        const g = (y * W + x) * 4,
          L = lab(dat[g], dat[g + 1], dat[g + 2])[0];
        if (parts[y * W + x] & PB.INN) {
          si += L;
          ni++;
        } else if (parts[y * W + x] & PB.LIP) {
          sl += L;
          nl++;
        }
      }
    if (ni && nl) {
      const d = sl / nl - si / ni;
      if (d >= 6) {
        m.mouthOpening = {
          detected: true,
          confidence: +Math.min(1, 0.5 + d / 30).toFixed(2),
        };
        for (
          let y = Math.max(0, Math.floor(Math.min(...iy)));
          y <= Math.min(H - 1, Math.ceil(Math.max(...iy)));
          y++
        )
          for (
            let x = Math.max(0, Math.floor(Math.min(...ix)));
            x <= Math.min(W - 1, Math.ceil(Math.max(...ix)));
            x++
          )
            if (parts[y * W + x] & PB.INN) parts[y * W + x] |= PB.OPN;
      }
    }
  }
  return m;
}
// Okulary: promieniowe profile wokół każdego oka -> szukamy spójnego, kontrastowego pierścienia oprawki (cienkie/grube, ciemne/jasne); lepszy brak detekcji niż zła. Ciemne szkła => bez źrenicy/tęczówki.
function glassesGeo(f, dat, W, H, parts) {
  const none = {
      detected: false,
      confidence: 0,
      sunglasses: false,
      leftFrame: null,
      rightFrame: null,
      bridge: { detected: false },
      lenses: null,
    },
    N = 48,
    Y = (x, y) => {
      x = Math.max(0, Math.min(W - 1, Math.round(x)));
      y = Math.max(0, Math.min(H - 1, Math.round(y)));
      const g = (y * W + x) * 4;
      return 0.299 * dat[g] + 0.587 * dat[g + 1] + 0.114 * dat[g + 2];
    },
    med = (a) => {
      const t = [...a].sort((p, q) => p - q);
      return t[t.length >> 1];
    };
  // najdłuższy cykliczny łuk spójnych kątów (z tolerancją luk <=3, np. odbicie światła na oprawce)
  const arcFrac = (c) => {
    const g = c.slice();
    for (let k = 0; k < N; k++)
      if (!c[k]) {
        let l = 0;
        while (l <= N && !c[(k + l) % N]) l++;
        if (l <= 3 && c[(k - 1 + N) % N] && c[(k + l) % N]) g[k] = true;
      }
    let best = 0,
      run = 0;
    for (let k = 0; k < 2 * N; k++) {
      if (g[k % N]) {
        run++;
        best = Math.max(best, Math.min(run, N));
      } else run = 0;
    }
    return best / N;
  };
  const rings = [];
  for (const e of [f.leftEye, f.rightEye]) {
    if (!e || !e.visible) continue;
    const a0 = e.width / 2,
      b0 = Math.max(e.height / 2, a0 * 0.4),
      cx = e.center.x,
      cy = e.center.y,
      ss = [],
      cs = [],
      ws = [],
      sg = [];
    for (let k = 0; k < N; k++) {
      const th = (2 * Math.PI * k) / N,
        ct = Math.cos(th),
        st = Math.sin(th),
        prof = [];
      for (let s2 = 1.15; s2 <= 3.4; s2 += 0.05)
        prof.push(Y(cx + a0 * s2 * ct, cy + b0 * s2 * st));
      const md = med(prof);
      let bi = -1,
        bc = 0;
      for (let j = 1; j < prof.length - 1; j++) {
        const c = Math.abs(prof[j] - md);
        if (
          c > bc &&
          c >= Math.abs(prof[j - 1] - md) &&
          c >= Math.abs(prof[j + 1] - md)
        ) {
          bc = c;
          bi = j;
        }
      }
      let w = 0;
      if (bi >= 0) {
        for (let j = bi; j >= 0 && Math.abs(prof[j] - md) >= bc * 0.5; j--) w++;
        for (
          let j = bi + 1;
          j < prof.length && Math.abs(prof[j] - md) >= bc * 0.5;
          j++
        )
          w++;
      }
      ss.push(bi >= 0 ? 1.15 + bi * 0.05 : 0);
      cs.push(bc);
      ws.push(w * 0.05);
      sg.push(bi >= 0 && prof[bi] < md ? -1 : 1);
    }
    const dk = [];
    for (let k = 0; k < N; k++) {
      const th = (2 * Math.PI * k) / N,
        ct = Math.cos(th),
        st = Math.sin(th);
      let yd = 0,
        n2 = 0;
      for (let s2 = 1.15; s2 <= 1.4; s2 += 0.05) {
        yd += Y(cx + a0 * s2 * ct, cy + b0 * s2 * st);
        n2++;
      }
      yd /= n2;
      let ed = 0;
      if (yd < 55)
        for (let s2 = 1.45; s2 <= 3.4; s2 += 0.05)
          if (Y(cx + a0 * s2 * ct, cy + b0 * s2 * st) > yd + 45) {
            ed = s2;
            break;
          }
      dk.push(ed);
    }
    const sunV = dk.filter((v) => v > 0);
    if (sunV.length >= N * 0.75) {
      const sm2 = med(sunV),
        c2 = dk.map((v) => v > 0 && Math.abs(v - sm2) <= 0.8),
        arc2 = arcFrac(c2);
      if (arc2 >= 0.75 && sm2 >= 1.3 && sm2 <= 3.0) {
        const rad2 = dk.map((v) => (v > 0 ? v : sm2));
        rings.push({
          e,
          cx,
          cy,
          a0,
          b0,
          s: sm2,
          rad: rad2.map((v, k) =>
            med([-2, -1, 0, 1, 2].map((d) => rad2[(k + d + N) % N])),
          ),
          tw: 0.1,
          score: (0.5 * sunV.length) / N + 0.5 * arc2,
          arc: arc2,
          cnt: sunV.length / N,
          pol: 1,
          ok: true,
          sun: true,
        });
        continue;
      }
    }
    const good = ss.map((s2, k) => s2 > 0 && cs[k] >= 16),
      sv = ss.filter((s2, k) => good[k]);
    if (sv.length < N * 0.4) {
      rings.push({ e, score: sv.length / N, ok: false });
      continue;
    }
    const sm = med(sv),
      cons = ss.map(
        (s2, k) =>
          good[k] &&
          Math.abs(s2 - sm) <= 0.8 &&
          ((good[(k + 1) % N] && Math.abs(s2 - ss[(k + 1) % N]) <= 0.25) ||
            (good[(k + N - 1) % N] &&
              Math.abs(s2 - ss[(k + N - 1) % N]) <= 0.25)),
      ),
      cnt = cons.filter(Boolean).length / N,
      arc = arcFrac(cons),
      dark = cons.filter((c, k) => c && sg[k] < 0).length,
      lite = cons.filter((c, k) => c && sg[k] > 0).length,
      pol = Math.max(dark, lite) / Math.max(1, dark + lite);
    // promień oprawki dla każdego kąta (luki interpolowane, mediana okna 5) – pozwala odwzorować nieeliptyczne oprawki
    let rad = ss.map((s2, k) =>
      cons[k] ? Math.max(sm - 0.8, Math.min(sm + 0.8, s2)) : NaN,
    );
    const idx = rad.map((v, k) => (isNaN(v) ? -1 : k)).filter((k) => k >= 0);
    if (idx.length)
      rad = rad.map((v, k) => {
        if (!isNaN(v)) return v;
        let p = -1,
          q = -1;
        for (let l = 1; l < N; l++) {
          if (p < 0 && !isNaN(rad[(k - l + N) % N])) p = l;
          if (q < 0 && !isNaN(rad[(k + l) % N])) q = l;
          if (p > 0 && q > 0) break;
        }
        return (rad[(k - p + N) % N] * q + rad[(k + q) % N] * p) / (p + q);
      });
    rad = rad.map((v, k) =>
      med([-2, -1, 0, 1, 2].map((d) => rad[(k + d + N) % N])),
    );
    const tw = Math.max(
        0.06,
        Math.min(0.45, med(ws.filter((w, k) => cons[k])) || 0.1),
      ),
      score = 0.5 * cnt + 0.5 * arc;
    rings.push({
      e,
      cx,
      cy,
      a0,
      b0,
      s: sm,
      rad,
      tw,
      score,
      arc,
      cnt,
      pol,
      ok: cnt >= 0.5 && arc >= 0.55 && pol >= 0.75 && sm >= 1.2 && sm <= 3.0,
    });
  }
  if (!rings.length) return none;
  const oks = rings.filter((r) => r.ok),
    sc = rings.reduce((a, r) => a + r.score, 0) / rings.length;
  // wiele przesłanek naraz: oba pierścienie spójne, albo jeden bardzo wyraźny; pierścienie nie mogą się nakładać na siebie
  let accept =
    rings.length >= 2
      ? oks.length === 2
      : oks.length === 1 && oks[0].score >= 0.75;
  if (accept && oks.length === 2) {
    const [p, q] = [...oks].sort((u, v) => u.cx - v.cx);
    if (p.cx + p.a0 * p.rad[0] > q.cx - q.a0 * q.rad[N / 2] + 4) accept = false;
  } // oprawki nie mogą na siebie wchodzić (realny zasięg poziomy, nie średni promień)
  if (!accept) return { ...none, confidence: +sc.toFixed(2) };
  const G = {
    detected: true,
    confidence: +Math.min(
      1,
      oks.reduce((a, r) => a + r.score, 0) / oks.length,
    ).toFixed(2),
    sunglasses: false,
    leftFrame: null,
    rightFrame: null,
    bridge: { detected: false },
    lenses: {},
  };
  for (const r of oks) {
    const tpx = Math.max(1.5, Math.min(0.4 * r.b0, r.tw * r.b0)),
      twr = tpx / r.b0;
    let sx = 0,
      sn = 0,
      ss2 = 0;
    for (
      let y = Math.max(0, Math.floor(r.cy - r.b0 * 3.6));
      y <= Math.min(H - 1, Math.ceil(r.cy + r.b0 * 3.6));
      y++
    )
      for (
        let x = Math.max(0, Math.floor(r.cx - r.a0 * 3.6));
        x <= Math.min(W - 1, Math.ceil(r.cx + r.a0 * 3.6));
        x++
      ) {
        const dx = (x + 0.5 - r.cx) / r.a0,
          dy = (y + 0.5 - r.cy) / r.b0,
          rho = Math.hypot(dx, dy);
        let th = Math.atan2(dy, dx);
        if (th < 0) th += 2 * Math.PI;
        const rd = r.rad[Math.round((th / (2 * Math.PI)) * N) % N] || r.s,
          g = y * W + x;
        if (Math.abs(rho - rd) <= twr / 2) parts[g] |= PB.GF;
        else if (rho < rd - twr / 2 && !(parts[g] & (PB.LE | PB.RE))) {
          parts[g] |= PB.GL;
          const v = Y(x, y);
          sx += v;
          sn++;
          ss2 += v * v;
        }
      }
    const mean = sn ? sx / sn : 255,
      sd = sn ? Math.sqrt(Math.max(0, ss2 / sn - mean * mean)) : 99;
    if (sn > 20 && mean < 45 && sd < 22) {
      G.sunglasses = true;
      r.e.pupil = { detected: false, confidence: 0 };
      r.e.iris.visible = false;
    }
    const fr = {
      centerX: r.cx,
      centerY: r.cy,
      radiusX: r.a0 * r.s,
      radiusY: r.b0 * r.s,
      thickness: tpx,
      confidence: +r.score.toFixed(2),
    };
    if (r.cx < f.box.x + f.box.w / 2) G.leftFrame = fr;
    else G.rightFrame = fr;
  }
  if (oks.length === 2) {
    const [a, b] = oks.sort((p, q) => p.cx - q.cx),
      x1 = a.cx + a.a0 * a.rad[0] + 2,
      x2 = b.cx - b.a0 * b.rad[N / 2] - 2,
      yc = (a.cy + b.cy) / 2;
    if (x2 - x1 >= 6) {
      let bf = 0,
        by = yc;
      for (let yy = yc - a.b0 * 1.1; yy <= yc + a.b0 * 0.3; yy++) {
        let hit = 0,
          n = 0;
        for (let x = x1; x <= x2; x += 1) {
          const d = (Y(x, yy - 5) + Y(x, yy + 5)) / 2 - Y(x, yy);
          n++;
          if (d >= 14) hit++;
        }
        const fr2 = hit / n;
        if (fr2 > bf) {
          bf = fr2;
          by = yy;
        }
      }
      if (bf >= 0.7) {
        const tp = Math.max(1.5, Math.min(0.4 * a.b0, a.tw * a.b0));
        G.bridge = {
          detected: true,
          confidence: +Math.min(1, bf).toFixed(2),
          x1,
          x2,
          y: by,
          thickness: tp,
        };
        for (let x = Math.floor(x1); x <= Math.ceil(x2); x++)
          for (
            let y = Math.floor(by - tp / 2);
            y <= Math.ceil(by + tp / 2);
            y++
          )
            if (x >= 0 && y >= 0 && x < W && y < H) parts[y * W + x] |= PB.GF;
      }
    }
  }
  G.lenses = { detected: oks.length > 0 };
  return G;
}
function eyeGeo(c, iv, box, bE, bI, bP, parts, W, H, dat) {
  const xs = c.map((p) => p.x),
    ys = c.map((p) => p.y),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    ew = Math.max(...xs) - x0,
    eh = Math.max(...ys) - y0,
    open = eh / Math.max(ew, 1);
  const e = {
    visible: ew > box.w * 0.08 && open > 0.07 && polyArea(c) > 20,
    confidence: +Math.min(1, open / 0.25).toFixed(2),
    contour: c,
    bbox: { x: x0, y: y0, width: ew, height: eh },
    center: { x: x0 + ew / 2, y: y0 + eh / 2 },
    width: ew,
    height: eh,
    iris: { visible: false, confidence: 0, landmarks: iv },
    pupil: { detected: false, confidence: 0 },
  };
  if (!e.visible) return e;
  fillPoly(parts, W, H, c, bE);
  const ic = iv[0],
    rs = iv.slice(1).map((p) => Math.hypot(p.x - ic.x, p.y - ic.y)),
    r = rs.reduce((a, b) => a + b, 0) / rs.length,
    sd = Math.sqrt(rs.reduce((a, b) => a + (b - r) ** 2, 0) / rs.length);
  if (!Number.isFinite(r) || r < 0.01) return e;
  let tot = 0,
    ins = 0;
  for (let dy = -r; dy <= r; dy += r / 6)
    for (let dx = -r; dx <= r; dx += r / 6)
      if (dx * dx + dy * dy <= r * r) {
        tot++;
        if (pip(c, ic.x + dx, ic.y + dy)) ins++;
      }
  const fr = tot ? ins / tot : 0;
  e.iris = {
    visible: fr > 0.3 && r > 1.5,
    confidence: +(
      Math.max(0, 1 - (sd / r) * 4) * Math.min(1, fr * 1.5)
    ).toFixed(2),
    centerX: ic.x,
    centerY: ic.y,
    radius: r,
    landmarks: iv,
    bbox: { x: ic.x - r, y: ic.y - r, width: 2 * r, height: 2 * r },
  };
  if (!e.iris.visible) return e;
  for (
    let y = Math.max(0, Math.floor(ic.y - r));
    y <= Math.min(H - 1, Math.ceil(ic.y + r));
    y++
  )
    for (
      let x = Math.max(0, Math.floor(ic.x - r));
      x <= Math.min(W - 1, Math.ceil(ic.x + r));
      x++
    )
      if (
        parts[y * W + x] & bE &&
        Math.hypot(x + 0.5 - ic.x, y + 0.5 - ic.y) <= r
      )
        parts[y * W + x] |= bI;
  e.pupil = findPupil(dat, W, H, ic, r, parts, bE, bP);
  return e;
}
// Główny moduł (niezależny od reszty): zwraca {mode,faces:[{box,leftEye,rightEye}],faceMask,parts} albo null (=> fallback do faces()/feat()/rfe()). Wynik jest cache'owany po kluczu obrazu/kadru.
// Inference reuse requires identical detector pixels and the same model. Masks
// and pixel-dependent feature measurements are ALWAYS rebuilt at target scale.
let faceInference = null,
  animalInference = null;
function detectorPixels(canvas) {
  return {
    W: canvas.width,
    H: canvas.height,
    data: canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data,
  };
}
function sameDetectorPixels(a, b) {
  return (
    a &&
    a.W === b.W &&
    a.H === b.H &&
    a.data.length === b.data.length &&
    a.data.every((v, i) => v === b.data[i])
  );
}
async function detectFaceFeatures(cv, W, H, dat, key, gl, token = operation) {
  key = key + "|" + W + "x" + H + "|" + !!gl + "|multi-scale-v1";
  checkOperation(token);
  if (fcache.k === key) {
    mpFail = "";
    mpInfo.detail = "";
    mpInfo.stack = "";
    mpInfo.search = fcache.v.search;
    mpInfo.stage = fcache.v.faces.length ? "ready" : "no-faces";
    return fcache.v;
  }
  mpFail = "";
  let lm, cropLm;
  async function loadModel(forCrops) {
    let loadTimer;
    try {
      const model = await Promise.race([
        mpLoad(forCrops),
        new Promise((_, reject) => {
          loadTimer = setTimeout(
            () => reject(Error("timeout inicjalizacji MediaPipe (45 s)")),
            45000,
          );
        }),
      ]);
      checkOperation(token);
      return model;
    } finally {
      clearTimeout(loadTimer);
    }
  }
  try {
    lm = await loadModel(false);
  } catch (e) {
    checkOperation(token);
    mpFail = String(e.message || e);
    mpInfo.stage = mpInfo.stage === "ready" ? "timeout" : mpInfo.stage;
    return null;
  }
  checkOperation(token);
  const k = Math.min(1, 1024 / Math.max(W, H)),
    dv = document.createElement("canvas");
  dv.width = Math.max(1, Math.round(W * k));
  dv.height = Math.max(1, Math.round(H * k));
  dv.getContext("2d").drawImage(cv, 0, 0, dv.width, dv.height); // detektor pracuje na pomniejszonej kopii; landmarki są znormalizowane => mapowanie na pełną rozdzielczość
  let res;
  try {
    mpInfo.stage = "detect";
    mpInfo.search = null;
    const input = detectorPixels(dv);
    if (
      faceInference?.model === lm &&
      faceInference.cropSource === mpCropP &&
      faceInference.search === FaceSearch.search &&
      sameDetectorPixels(faceInference.input, input)
    ) {
      res = structuredClone(faceInference.result);
      await tick();
      checkOperation(token);
    } else {
      res = await FaceSearch.search({
        W: dv.width,
        H: dv.height,
        oval: LMI.oval,
        check: () => checkOperation(token),
        yieldControl: tick,
        detect: async (roi) => {
          mpInfo.stage = roi.id ? "detect-crops" : "detect";
          if (!roi.id) return lm.detect(dv).faceLandmarks || [];
          // Separate lazy instance: stricter crop thresholds cannot alter the
          // original portrait mesh or race with a canceled previous operation.
          cropLm ||= await loadModel(true);
          checkOperation(token);
          const tile = document.createElement("canvas");
          tile.width = roi.w;
          tile.height = roi.h;
          tile
            .getContext("2d")
            .drawImage(dv, roi.x, roi.y, roi.w, roi.h, 0, 0, roi.w, roi.h);
          return cropLm.detect(tile).faceLandmarks || [];
        },
      });
      checkOperation(token);
      if (!res.stats.errors.length && !res.stats.invalid)
        faceInference = {
          input,
          model: lm,
          cropSource: mpCropP,
          search: FaceSearch.search,
          result: structuredClone(res),
        };
    }
  } catch (e) {
    checkOperation(token);
    mpFail = String(e.message || e);
    mpInfo.stage = "detect-error";
    mpInfo.detail = mpFail;
    return null;
  }
  const fl = [],
    faceMask = new Uint8Array(W * H),
    parts = new Uint16Array(W * H),
    raw = res.landmarks;
  mpInfo.search = res.stats;
  mpInfo.detail = res.stats.errors.join("; ");
  if (!raw.length) {
    if (res.stats.errors.length || res.stats.invalid) {
      mpInfo.stage = "bad-landmarks";
      mpFail = mpInfo.detail || "Nieprawidłowe landmarki twarzy";
      return null;
    }
    mpInfo.stage = "no-faces";
    mpFail = "";
    const v = {
      mode: "MediaPipe: brak twarzy",
      faces: [],
      faceMask,
      parts,
      search: res.stats,
    };
    if (!res.stats.errors.length && !res.stats.invalid) fcache = { k: key, v };
    return v;
  }
  for (const L of raw) {
    await tick();
    checkOperation(token);
    if (!L || L.length < 478) {
      mpInfo.detail = "Niepełna siatka landmarków: " + (L ? L.length : 0);
      continue;
    }
    const P = (i) => ({ x: L[i].x * W, y: L[i].y * H }),
      ov = LMI.oval.map(P);
    const xs = ov.map((p) => p.x),
      ys = ov.map((p) => p.y),
      bx0 = Math.min(...xs),
      by0 = Math.min(...ys),
      box = {
        x: bx0,
        y: by0,
        w: Math.max(...xs) - bx0,
        h: Math.max(...ys) - by0,
        lm: [],
      };
    // The landmark model can return the same face twice (especially infants).
    // Suppress near-identical boxes before painting any feature masks.
    if (fl.some((f) => sameFaceBox(f.box, box))) continue;
    const localParts = new Uint16Array(W * H);
    fillPoly(faceMask, W, H, ov, 1);
    const fc = {
      box,
      leftEye: eyeGeo(
        LMI.eyeL.map(P),
        LMI.irisL.map(P),
        box,
        PB.LE,
        PB.LI,
        PB.LP,
        localParts,
        W,
        H,
        dat,
      ),
      rightEye: eyeGeo(
        LMI.eyeR.map(P),
        LMI.irisR.map(P),
        box,
        PB.RE,
        PB.RI,
        PB.RP,
        localParts,
        W,
        H,
        dat,
      ),
    };
    fc.extra = extraFaceFeatures(P, localParts, W, H, dat);
    fc.nose = noseGeo(P, box, localParts, W, H, dat);
    fc.mouth = mouthGeo(P, box, localParts, W, H, dat);
    fc.glasses = gl
      ? glassesGeo(fc, dat, W, H, localParts)
      : { detected: false, confidence: 0 };
    fc.contour = ov;
    const pixels = [],
      bits = [];
    for (let p = 0; p < localParts.length; p++)
      if (localParts[p]) {
        pixels.push(p);
        bits.push(localParts[p]);
        parts[p] |= localParts[p];
      }
    fc.featurePixels = Int32Array.from(pixels);
    fc.featureBits = Uint16Array.from(bits);
    fl.push(fc);
    await tick();
    checkOperation(token);
  }
  if (!fl.length) {
    mpInfo.stage = "bad-landmarks";
    mpFail =
      mpInfo.detail || "MediaPipe nie zwrócił pełnej siatki 478 landmarków";
    return null;
  }
  mpInfo.stage = "ready";
  mpFail = "";
  const v = {
    mode: "MediaPipe Face Landmarker",
    faces: fl,
    faceMask,
    parts,
    search: res.stats,
  };
  checkOperation(token);
  if (!res.stats.errors.length && !res.stats.invalid) fcache = { k: key, v };
  return v;
}
// Compose accepted meshes from their own sparse feature pixels. Never clear a
// shared mask in place: another real human face can overlap the rejected mesh.
function filterPetFaceFeatures(det, animal, W, H) {
  if (!det || !animal) return det;
  const rejected = new Set(FaceSearch.petConflicts(det.faces, animal));
  if (!rejected.size) return det;
  const faces = det.faces.filter((_, i) => !rejected.has(i)),
    faceMask = new Uint8Array(W * H),
    parts = new Uint16Array(W * H);
  for (const f of faces) {
    if (!f.contour || !f.featurePixels || !f.featureBits) return det;
    fillPoly(faceMask, W, H, f.contour, 1);
    for (let j = 0; j < f.featurePixels.length; j++)
      parts[f.featurePixels[j]] |= f.featureBits[j];
  }
  return {
    ...det,
    faces,
    faceMask,
    parts,
    petFaceRejected: rejected.size,
    mode:
      det.mode + ` · odrzucono ${rejected.size} ludzkich siatek na zwierzęciu`,
  };
}
// ---- ZWIERZĘTA (ładowane leniwie po zaznaczeniu): MediaPipe ObjectDetector (EfficientDet-Lite0, klasy COCO) + lokalna analiza pikseli w ROI. Bez sztucznych landmarków.
const ANB = {
  AN: 1,
  HD: 2,
  EL: 4,
  ER: 8,
  NS: 16,
  MZ: 32,
  CL: 64,
  CR: 128,
  MK: 256,
};
const ANC = { dog: "dog", cat: "cat" },
  ANO = [
    "bird",
    "horse",
    "sheep",
    "cow",
    "elephant",
    "bear",
    "zebra",
    "giraffe",
  ];
let anP = null,
  anFail = "",
  acache = { k: null, v: null };
function anLoad() {
  return (
    anP ||
    (anP = (async () => {
      if (globalThis.PBN_ORDER_DETECTORS)
        return globalThis.PBN_ORDER_DETECTORS.get("animal");
      const m = await mpImport(),
        fs = await m.FilesetResolver.forVisionTasks(MPC.wasm);
      if (!m.ObjectDetector) throw new Error("brak ObjectDetector w module");
      return m.ObjectDetector.createFromOptions(
        fs,
        detectorOptions("animal", MPC),
      );
    })().catch((e) => {
      anP = null;
      throw e;
    }))
  );
}
// kandydaci ciemnych, zwartych plam (oczy/nos) w masce ok; zwraca listę bez duplikatów
function blobList(L, ok, w, h, pcs, minA, maxA) {
  const n = w * h,
    vals = [];
  for (let i = 0; i < n; i++) if (ok[i]) vals.push(L[i * 3]);
  if (vals.length < 30) return [];
  vals.sort((a, b) => a - b);
  const med = vals[vals.length >> 1],
    res = [],
    cl = (v) => Math.max(0, Math.min(1, v));
  const p1 = vals[Math.floor(vals.length * 0.01)];
  for (const pc of pcs) {
    const T = p1 + pc * (med - p1),
      id = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (id[s] || !ok[s] || L[s * 3] > T) continue;
      const st = [s],
        pts = [s];
      id[s] = 1;
      while (st.length) {
        const p = st.pop(),
          px = p % w,
          py = (p / w) | 0;
        for (const q of [
          px > 0 ? p - 1 : -1,
          px < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1,
        ])
          if (q >= 0 && !id[q] && ok[q] && L[q * 3] <= T) {
            id[q] = 1;
            st.push(q);
            pts.push(q);
          }
      }
      const A = pts.length;
      if (A < minA || A > maxA) continue;
      let mnx = 1e9,
        mxx = -1,
        mny = 1e9,
        mxy = -1,
        sx = 0,
        sy = 0,
        sl = 0;
      pts.forEach((p) => {
        const x = p % w,
          y = (p / w) | 0;
        mnx = Math.min(mnx, x);
        mxx = Math.max(mxx, x);
        mny = Math.min(mny, y);
        mxy = Math.max(mxy, y);
        sx += x;
        sy += y;
        sl += L[p * 3];
      });
      const bw = mxx - mnx + 1,
        bh = mxy - mny + 1,
        asp = Math.min(bw, bh) / Math.max(bw, bh);
      if (asp < 0.4) continue;
      const inF = new Uint8Array(n),
        seen = new Uint8Array(n);
      pts.forEach((p) => (inF[p] = 1));
      let rl = 0,
        rn = 0;
      pts.forEach((p) => {
        const px = p % w,
          py = (p / w) | 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const X = px + dx,
              Y = py + dy;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const q = Y * w + X;
            if (ok[q] && !inF[q] && !seen[q]) {
              seen[q] = 1;
              rl += L[q * 3];
              rn++;
            }
          }
      });
      const cL = sl / A,
        dark = cl((med - cL) / 25),
        contr = cl(((rn ? rl / rn : cL) - cL) / 16),
        circ = Math.min(1, (A / (bw * bh)) * 1.27) * asp;
      if (contr < 0.25) continue;
      res.push({
        mx: sx / A + 0.5,
        my: sy / A + 0.5,
        A,
        r: Math.sqrt(A / Math.PI),
        score: 0.35 * dark + 0.4 * contr + 0.25 * circ,
        pts,
      });
    }
  }
  res.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const b of res)
    if (
      !keep.some(
        (k) => Math.hypot(k.mx - b.mx, k.my - b.my) < Math.max(k.r, b.r) * 0.8,
      )
    )
      keep.push(b);
  return keep.slice(0, 14);
}
// głowa = para oczu (podobny rozmiar, mały kąt, rozsądny rozstaw) + opcjonalnie nos poniżej środka; lepszy brak niż zgadywanie
function sameFaceBox(a, b) {
  const intersection =
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (
    intersection / Math.max(1, a.w * a.h + b.w * b.h - intersection) > 0.65
  );
}
function pickHead(B, diag) {
  let best = null;
  for (let i = 0; i < B.length; i++)
    for (let j = i + 1; j < B.length; j++) {
      const a = B[i],
        b = B[j],
        dx = b.mx - a.mx,
        dy = b.my - a.my,
        de = Math.hypot(dx, dy);
      if (de < diag * 0.06 || de > diag * 0.5) continue;
      const ang = Math.abs(Math.atan2(dy, dx));
      if (Math.min(ang, Math.PI - ang) > 0.5) continue;
      if (Math.max(a.r, b.r) / Math.min(a.r, b.r) > 2.3) continue;
      let ux = -dy / de,
        uy = dx / de;
      if (uy < 0) {
        ux = -ux;
        uy = -uy;
      }
      const mx = (a.mx + b.mx) / 2,
        my = (a.my + b.my) / 2,
        eyeS = (a.score + b.score) / 2,
        sym = 1 - Math.min(1, Math.abs(a.r - b.r) / Math.max(a.r, b.r));
      let nose = null,
        ns = 0;
      for (const k of B) {
        if (k === a || k === b) continue;
        const vx = k.mx - mx,
          vy = k.my - my,
          al = vx * ux + vy * uy,
          lat = vx * uy - vy * ux;
        if (
          al < 0.4 * de ||
          al > 2 * de ||
          Math.abs(lat) > 0.4 * de ||
          k.r < Math.min(a.r, b.r) * 0.7 ||
          k.r > de * 0.5
        )
          continue;
        const g = k.score * (1 - (Math.abs(lat) / (0.4 * de)) * 0.3);
        if (g > ns) {
          ns = g;
          nose = k;
        }
      }
      const score = nose
        ? 0.3 * eyeS + 0.15 * sym + 0.35 * ns + 0.2
        : (0.55 * eyeS + 0.25 * sym + 0.1) * 0.75;
      if (
        (nose ? score >= 0.5 : score >= 0.5 && eyeS > 0.65 && sym > 0.7) &&
        (!best || score > best.score)
      )
        best = { a, b, nose, score, de, ux, uy, mx, my };
    }
  return best;
}
// Analiza jednego zwierzęcia w ROI: sylwetka (kolor tła vs obiektu), głowa/oczy/nos, kufa, uszy, łaty (duże plamy koloru). Maski trafiają do `mask` (bity ANB) w pełnej rozdzielczości.
function analyzeAnimal(dat, W, H, bb, type, conf, mask, name) {
  const A = {
    type,
    label: name,
    confidence: +conf.toFixed(2),
    bbox: bb,
    silhouette: { refined: false },
    head: { detected: false, confidence: 0 },
    features: {
      leftEye: { visible: false },
      rightEye: { visible: false },
      nose: { visible: false },
      muzzle: { visible: false },
      mouth: { visible: false },
      leftEar: { visible: false },
      rightEar: { visible: false },
    },
    markings: { detected: false },
  };
  const ex = Math.min(W - 1, Math.max(0, Math.floor(bb.x - bb.w * 0.12))),
    ey = Math.min(H - 1, Math.max(0, Math.floor(bb.y - bb.h * 0.12))),
    x0 = ex,
    y0 = ey,
    bw = Math.min(W, Math.ceil(bb.x + bb.w * 1.12)) - x0,
    bh = Math.min(H, Math.ceil(bb.y + bb.h * 1.12)) - y0;
  if (bw < 16 || bh < 16) return A;
  const sc = Math.min(1, 200 / Math.max(bw, bh)),
    w = Math.max(8, Math.round(bw * sc)),
    h = Math.max(8, Math.round(bh * sc)),
    n = w * h,
    L = new Float32Array(n * 3),
    fx = (x) => PBN.sampleCoordinate(x, sc, bw),
    fy = (y) => PBN.sampleCoordinate(y, sc, bh),
    M = new Uint16Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = ((y0 + fy(y)) * W + x0 + fx(x)) * 4,
        l = lab(dat[g], dat[g + 1], dat[g + 2]),
        i = (y * w + x) * 3;
      L[i] = l[0];
      L[i + 1] = l[1];
      L[i + 2] = l[2];
    }
  // sylwetka
  const med3 = (a) => {
      const t = [...a].sort((p, q) => p - q);
      return t[t.length >> 1];
    },
    bgS = [[], [], []],
    fgS = [[], [], []];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3,
        ring = x < w * 0.07 || x > w * 0.93 || y < h * 0.07 || y > h * 0.93,
        cen = x > w * 0.35 && x < w * 0.65 && y > h * 0.35 && y < h * 0.65;
      if (ring) for (let c = 0; c < 3; c++) bgS[c].push(L[i + c]);
      if (cen) for (let c = 0; c < 3; c++) fgS[c].push(L[i + c]);
    }
  const bg = bgS.map(med3),
    fg = fgS.map(med3),
    cls = new Uint8Array(n);
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    const dB = Math.hypot(
        L[i * 3] - bg[0],
        L[i * 3 + 1] - bg[1],
        L[i * 3 + 2] - bg[2],
      ),
      dF = Math.hypot(
        L[i * 3] - fg[0],
        L[i * 3 + 1] - fg[1],
        L[i * 3 + 2] - fg[2],
      );
    if (dF < dB * 0.95) {
      cls[i] = 1;
      cnt++;
    }
  }
  const sil = new Uint8Array(n);
  {
    const vis = new Uint8Array(n),
      cp = [];
    for (let s0 = 0; s0 < n; s0++) {
      if (!cls[s0] || vis[s0]) continue;
      const st = [s0],
        pts = [s0];
      vis[s0] = 1;
      while (st.length) {
        const p = st.pop(),
          px = p % w,
          py = (p / w) | 0;
        for (const q of [
          px > 0 ? p - 1 : -1,
          px < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1,
        ])
          if (q >= 0 && !vis[q] && cls[q]) {
            vis[q] = 1;
            st.push(q);
            pts.push(q);
          }
      }
      cp.push(pts);
    }
    const mx0 = Math.max(0, ...cp.map((c) => c.length));
    cp.forEach((c) => {
      if (c.length >= mx0 * 0.12) c.forEach((p) => (sil[p] = 1));
    }); // zachowaj duże składowe (np. głowa oddzielona od ciała)
    for (let y = 0; y < h; y++) {
      let a = -1,
        b = -1;
      for (let x = 0; x < w; x++)
        if (sil[y * w + x]) {
          if (a < 0) a = x;
          b = x;
        }
      for (let x = a; x >= 0 && x <= b; x++) sil[y * w + x] = 1;
    } // wypełnienie dziur w wierszach
    maj(sil, w, h);
    maj(sil, w, h);
  }
  let sa = 0;
  for (let i = 0; i < n; i++) sa += sil[i];
  const frac = sa / n,
    refined = frac > 0.12 && frac < 0.9;
  A.silhouette = { refined, area: sa };
  const ok = new Uint8Array(n);
  if (refined) ok.set(sil);
  else
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (
          x >= (bb.x - x0) * sc &&
          x <= (bb.x + bb.w - x0) * sc &&
          y >= (bb.y - y0) * sc &&
          y <= (bb.y + bb.h - y0) * sc
        )
          ok[y * w + x] = 1;
  if (refined) for (let i = 0; i < n; i++) if (sil[i]) M[i] |= ANB.AN;
  const diag = Math.hypot(bb.w, bb.h) * sc,
    toF = (x, y) => ({ x: x0 + x / sc, y: y0 + y / sc });
  if (type === "dog" || type === "cat") {
    // On upright full-body portraits, chest/floor blobs dominate the dark
    // quantiles. Estimate facial candidates inside the upper part of the ROI.
    const eyeOk = ok.slice(),
      upright = bb.h > bb.w * 1.25;
    if (upright)
      for (let y = 0; y < h; y++)
        if (y > (bb.y - y0 + bb.h * 0.55) * sc)
          eyeOk.fill(0, y * w, (y + 1) * w);
    const B = blobList(
        L,
        eyeOk,
        w,
        h,
        [0.12, 0.25, 0.4],
        Math.max(2, diag * diag * 0.00006),
        diag * diag * 0.012,
      ),
      candidate = pickHead(B, diag),
      hd =
        candidate && (!upright || candidate.my < (bb.y - y0 + bb.h * 0.36) * sc)
          ? candidate
          : null;
    if (hd) {
      const { a, b, nose, de, ux, uy, mx, my } = hd,
        dil = (pts, bit) => {
          pts.forEach((p) => {
            const px = p % w,
              py = (p / w) | 0;
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const X = px + dx,
                  Y = py + dy;
                if (X >= 0 && Y >= 0 && X < w && Y < h) M[Y * w + X] |= bit;
              }
          });
        },
        [el, er] = a.mx < b.mx ? [a, b] : [b, a],
        rot = (x, y, cx, cy, al, la) => {
          const vx = x - cx,
            vy = y - cy;
          return [vx * ux + vy * uy, vx * uy - vy * ux];
        };
      dil(el.pts, ANB.EL);
      dil(er.pts, ANB.ER);
      if (nose) dil(nose.pts, ANB.NS);
      const info = (b2, bit) => ({
        visible: true,
        confidence: +Math.min(1, b2.score).toFixed(2),
        center: toF(b2.mx, b2.my),
        radius: b2.r / sc,
      });
      A.features.leftEye = info(el);
      A.features.rightEye = info(er);
      if (nose) A.features.nose = info(nose);
      const hc = hd.score;
      A.head = {
        detected: true,
        confidence: +Math.min(1, hc).toFixed(2),
        center: toF(mx + ux * 0.5 * de, my + uy * 0.5 * de),
        radius: (1.6 * de) / sc,
      };
      const nx = nose ? nose.mx : mx + ux * 1.1 * de,
        ny = nose ? nose.my : my + uy * 1.1 * de;
      // Syntetyczna geometria głowy/kufy służy tylko jako ROI. Nie może bezwarunkowo
      // tworzyć ważnej maski PBN, bo przy błędnej parze ciemnych plam (częste u kotów)
      // de może być zbyt duże i powstają wielkie elipsy.
      const eyeRatio = de / Math.max(diag, 1),
        noseOk = !!nose && nose.score >= 0.52,
        geomOk = eyeRatio >= 0.07 && eyeRatio <= (type === "cat" ? 0.28 : 0.36),
        muzzleAllowed =
          refined &&
          noseOk &&
          hd.score >= (type === "cat" ? 0.62 : 0.56) &&
          geomOk,
        mzPts = [],
        cat = type === "cat",
        longR = (cat ? 0.42 : 0.58) * de,
        latR = (cat ? 0.58 : 0.78) * de,
        off = (cat ? 0.2 : 0.32) * de;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!ok[i]) continue;
          const [al, lat] = rot(x, y, mx, my);
          // HEAD jest wyłącznie geometrią diagnostyczną/ROI.
          // NIE zapisuj syntetycznej elipsy do maski PBN.
          if (muzzleAllowed && sil[i]) {
            const [a2, l2] = rot(x, y, nx, ny);
            if (
              ((a2 - off) / Math.max(longR, 1)) ** 2 +
                (l2 / Math.max(latR, 1)) ** 2 <=
                1 &&
              a2 > -0.15 * de
            )
              mzPts.push(i);
          }
        }
      // Odrzuć zbyt małą albo zbyt dużą "kufę". Szczególnie ważne dla kotów:
      // duża syntetyczna elipsa ma nie trafić do priorytetów Paint-by-Numbers.
      const mzFrac = sa ? mzPts.length / sa : 1,
        mzMin = cat ? 0.003 : 0.004,
        mzMax = cat ? 0.095 : 0.16;
      if (
        muzzleAllowed &&
        mzPts.length >= 12 &&
        mzFrac >= mzMin &&
        mzFrac <= mzMax
      ) {
        // MUZZLE jest tylko ROI/metadanymi. Celowo NIE ustawiamy ANB.MZ w masce:
        // syntetyczna elipsa nie może tworzyć granicy ani chronionego pola Paint-by-Numbers.
        A.features.muzzle = {
          visible: true,
          confidence: +Math.min(
            1,
            hd.score *
              nose.score *
              (1 - Math.max(0, mzFrac - mzMax * 0.65) / mzMax),
          ).toFixed(2),
          center: toF(nx + ux * off, ny + uy * off),
          radius: Math.max(longR, latR) / sc,
          maskApplied: false,
        };
      } else
        A.features.muzzle = {
          visible: false,
          confidence: 0,
          reason: !refined
            ? "silhouette-not-refined"
            : !noseOk
              ? "nose-low-confidence"
              : !geomOk
                ? "implausible-eye-geometry"
                : "implausible-muzzle-size",
        };
      // uszy: sylwetka powyżej linii oczu, po bokach głowy
      const ec = new Uint8Array(n),
        earA = (0.25 * de) ** 2;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!sil[i] || !refined) continue;
          const [al, lat] = rot(x, y, mx, my);
          if (
            al <= -0.35 * de &&
            al >= -2.6 * de &&
            Math.abs(lat) >= 0.45 * de &&
            Math.abs(lat) <= 2.2 * de
          )
            ec[i] = 1;
        }
      const vis = new Uint8Array(n);
      for (let s = 0; s < n; s++) {
        if (!ec[s] || vis[s]) continue;
        const st = [s],
          pts = [s];
        vis[s] = 1;
        while (st.length) {
          const p = st.pop(),
            px = p % w,
            py = (p / w) | 0;
          for (const q of [
            px > 0 ? p - 1 : -1,
            px < w - 1 ? p + 1 : -1,
            py > 0 ? p - w : -1,
            py < h - 1 ? p + w : -1,
          ])
            if (q >= 0 && !vis[q] && ec[q]) {
              vis[q] = 1;
              st.push(q);
              pts.push(q);
            }
        }
        if (pts.length < earA) continue;
        const lf = pts.reduce((a2, p) => a2 + (p % w), 0) / pts.length < mx,
          key = lf ? "leftEar" : "rightEar";
        if (A.features[key].visible) continue;
        pts.forEach((p) => (M[p] |= lf ? ANB.CL : ANB.CR));
        A.features[key] = {
          visible: true,
          confidence: +Math.min(1, hd.score * 0.8).toFixed(2),
          area: pts.length / (sc * sc),
        };
      }
    }
  }
  // łaty: duże plamy koloru różniące się od dominującego koloru sierści (nie pojedyncze włosy)
  if (refined && sa > 200) {
    const px = [];
    for (let i = 0; i < n; i += Math.max(1, (sa / 1500) | 0))
      if (sil[i]) px.push(i);
    const ls = px.map((i) => L[i * 3]).sort((p, q) => p - q);
    let C = [0.15, 0.5, 0.85].map((q) => {
      const i = px.find((k) => L[k * 3] >= ls[Math.floor(ls.length * q)]);
      return [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]];
    });
    for (let it = 0; it < 8; it++) {
      const S = C.map(() => [0, 0, 0, 0]);
      px.forEach((i) => {
        let b = 0,
          bd = 1e9;
        C.forEach((c, j) => {
          const d =
            (L[i * 3] - c[0]) ** 2 +
            (L[i * 3 + 1] - c[1]) ** 2 +
            (L[i * 3 + 2] - c[2]) ** 2;
          if (d < bd) {
            bd = d;
            b = j;
          }
        });
        const t = S[b];
        t[0] += L[i * 3];
        t[1] += L[i * 3 + 1];
        t[2] += L[i * 3 + 2];
        t[3]++;
      });
      C = C.map((c, j) =>
        S[j][3] ? [S[j][0] / S[j][3], S[j][1] / S[j][3], S[j][2] / S[j][3]] : c,
      );
    }
    const cntC = C.map(() => 0),
      lab2 = new Int8Array(n).fill(-1);
    for (let i = 0; i < n; i++)
      if (sil[i]) {
        let b = 0,
          bd = 1e9;
        C.forEach((c, j) => {
          const d =
            (L[i * 3] - c[0]) ** 2 +
            (L[i * 3 + 1] - c[1]) ** 2 +
            (L[i * 3 + 2] - c[2]) ** 2;
          if (d < bd) {
            bd = d;
            b = j;
          }
        });
        lab2[i] = b;
        cntC[b]++;
      }
    const dom = cntC.indexOf(Math.max(...cntC)),
      mk = new Uint8Array(n);
    for (let i = 0; i < n; i++)
      if (
        lab2[i] >= 0 &&
        lab2[i] !== dom &&
        Math.hypot(
          C[lab2[i]][0] - C[dom][0],
          C[lab2[i]][1] - C[dom][1],
          C[lab2[i]][2] - C[dom][2],
        ) >= 18
      )
        mk[i] = 1;
    maj(mk, w, h);
    const vis = new Uint8Array(n);
    let ma = 0;
    for (let s = 0; s < n; s++) {
      if (!mk[s] || vis[s]) continue;
      const st = [s],
        pts = [s];
      vis[s] = 1;
      while (st.length) {
        const p = st.pop(),
          px2 = p % w,
          py = (p / w) | 0;
        for (const q of [
          px2 > 0 ? p - 1 : -1,
          px2 < w - 1 ? p + 1 : -1,
          py > 0 ? p - w : -1,
          py < h - 1 ? p + w : -1,
        ])
          if (q >= 0 && !vis[q] && mk[q]) {
            vis[q] = 1;
            st.push(q);
            pts.push(q);
          }
      }
      if (pts.length >= sa * 0.012) {
        pts.forEach((p) => (M[p] |= ANB.MK));
        ma += pts.length;
      }
    }
    if (ma)
      A.markings = {
        detected: true,
        confidence: +Math.min(1, 0.5 + ma / sa).toFixed(2),
        area: ma / (sc * sc),
      };
  }
  for (let y = 0; y < bh; y++) {
    const sy = Math.min(h - 1, Math.floor(y * sc)),
      gy = (y0 + y) * W + x0;
    for (let x = 0; x < bw; x++) {
      const m = M[sy * w + Math.min(w - 1, Math.floor(x * sc))];
      if (m) mask[gy + x] |= m;
    }
  }
  return A;
}
async function detectAnimals(cv, W, H, dat, key, token = operation) {
  checkOperation(token);
  if (acache.k === key) return acache.v;
  anFail = "";
  let dt, loadTimer;
  try {
    dt = await Promise.race([
      anLoad(),
      new Promise(
        (_, j) =>
          (loadTimer = setTimeout(
            () => j(new Error("timeout ładowania detektora zwierząt (45 s)")),
            45000,
          )),
      ),
    ]);
  } catch (e) {
    checkOperation(token);
    anFail = String(e.message || e);
    return null;
  } finally {
    clearTimeout(loadTimer);
  }
  checkOperation(token);
  const k = Math.min(1, 1024 / Math.max(W, H)),
    dv = document.createElement("canvas");
  dv.width = Math.max(1, Math.round(W * k));
  dv.height = Math.max(1, Math.round(H * k));
  dv.getContext("2d").drawImage(cv, 0, 0, dv.width, dv.height);
  let res;
  try {
    const input = detectorPixels(dv);
    await tick();
    checkOperation(token);
    if (
      animalInference?.model === dt &&
      sameDetectorPixels(animalInference.input, input)
    )
      res = structuredClone(animalInference.result);
    else {
      res = dt.detect(dv);
      checkOperation(token);
      animalInference = { model: dt, input, result: structuredClone(res) };
    }
  } catch (e) {
    checkOperation(token);
    anFail = String(e.message || e);
    return null;
  }
  checkOperation(token);
  const out = [],
    mask = new Uint16Array(W * H),
    ds = (res.detections || [])
      .map((d) => ({ c: d.categories[0], b: d.boundingBox }))
      .filter(
        (d) =>
          d.c &&
          d.c.score >= (scn().sureA ? 0.35 : 0.5) &&
          (ANC[d.c.categoryName] || ANO.includes(d.c.categoryName)),
      )
      .sort(
        (a, b) =>
          (ANC[b.c.categoryName] ? 1 : 0) - (ANC[a.c.categoryName] ? 1 : 0) ||
          b.c.score - a.c.score,
      )
      .slice(0, 4);
  for (const d of ds) {
    await tick();
    checkOperation(token);
    out.push(
      analyzeAnimal(
        dat,
        W,
        H,
        {
          x: d.b.originX / k,
          y: d.b.originY / k,
          w: d.b.width / k,
          h: d.b.height / k,
        },
        ANC[d.c.categoryName] || "other",
        d.c.score,
        mask,
        d.c.categoryName,
      ),
    );
  }
  const v = out.length
    ? {
        mode: "MediaPipe Object Detector (EfficientDet-Lite0)",
        animals: out,
        mask,
        people: (res.detections || [])
          .filter(
            (d) =>
              d.categories?.[0]?.categoryName === "person" &&
              d.categories[0].score >= 0.35,
          )
          .map((d) => ({
            x: d.boundingBox.originX / k,
            y: d.boundingBox.originY / k,
            w: d.boundingBox.width / k,
            h: d.boundingBox.height / k,
          })),
      }
    : null;
  checkOperation(token);
  acache = { k: key, v };
  if (!v) anFail = "Detektor nie znalazł zwierząt";
  return v;
}
// Rozdzielone maski (face, leftEye, rightEye, leftIris, rightIris, leftPupil, rightPupil) – na żądanie, z jednej tablicy bitowej.
function splitMasks(det) {
  const m = { face: det.faceMask },
    nm = {
      leftEye: 1,
      rightEye: 2,
      leftIris: 4,
      rightIris: 8,
      leftPupil: 16,
      rightPupil: 32,
      nose: 64,
      nostrils: 128,
      outerLips: 256,
      innerLips: 512,
      mouthOpening: 1024,
      glassesFrame: 2048,
      glassesLens: 4096,
    };
  for (const k in nm) {
    const a = new Uint8Array(det.parts.length);
    for (let i = 0; i < a.length; i++) a[i] = det.parts[i] & nm[k] ? 1 : 0;
    m[k] = a;
  }
  return m;
}
// Debug: obraz z nałożoną geometrią + raport tekstowy. Nie wpływa na eksport (osobny canvas pokazywany pod podglądem).
function dbgExtra(x, k, f, add) {
  const poly = (c, col) => {
      x.strokeStyle = col;
      x.beginPath();
      c.forEach((p, j) =>
        j ? x.lineTo(p.x * k, p.y * k) : x.moveTo(p.x * k, p.y * k),
      );
      x.closePath();
      x.stroke();
    },
    circ = (cx, cy, r, col) => {
      x.strokeStyle = col;
      x.beginPath();
      x.arc(cx * k, cy * k, Math.max(2, r * k), 0, 7);
      x.stroke();
    };
  if (f.nose) {
    const n = f.nose;
    add(
      `NOSE\nvisible: ${n.visible ? "YES" : "NO"}\nconfidence: ${n.confidence.toFixed(2)}\nnostrils: ${n.nostrils.detected ? "detected (" + n.nostrils.confidence.toFixed(2) + ")" : "not detected"}\n\n`,
    );
    if (n.visible) {
      poly(n.contour, "#f90");
      for (const q of [n.nostrils.left, n.nostrils.right])
        if (q)
          circ(q.centerX, q.centerY, Math.max(q.width, q.height) / 2, "#f33");
    }
  }
  if (f.mouth) {
    const m = f.mouth;
    add(
      `MOUTH\nvisible: ${m.visible ? "YES" : "NO"}\nconfidence: ${m.confidence.toFixed(2)}\nmouth opening: ${m.mouthOpening.detected ? "detected (" + m.mouthOpening.confidence.toFixed(2) + ")" : "not detected"}\n\n`,
    );
    if (m.visible) {
      poly(m.outerContour, "#f6f");
      poly(m.innerContour, m.mouthOpening.detected ? "#f00" : "#a6a");
    }
  }
  if (f.glasses) {
    const g = f.glasses;
    add(
      `GLASSES\ndetected: ${g.detected ? "YES" : "NO"}\nconfidence: ${g.confidence.toFixed(2)}\n` +
        (g.detected
          ? `sunglasses: ${g.sunglasses ? "YES" : "NO"}\nbridge: ${g.bridge.detected ? "detected" : "not detected"}\n`
          : "") +
        "\n",
    );
    if (g.detected) {
      for (const q of [g.leftFrame, g.rightFrame])
        if (q) {
          x.strokeStyle = "#39f";
          x.beginPath();
          x.ellipse(
            q.centerX * k,
            q.centerY * k,
            q.radiusX * k,
            q.radiusY * k,
            0,
            0,
            7,
          );
          x.stroke();
        }
      if (g.bridge.detected) {
        x.strokeStyle = "#39f";
        x.beginPath();
        x.moveTo(g.bridge.x1 * k, g.bridge.y * k);
        x.lineTo(g.bridge.x2 * k, g.bridge.y * k);
        x.stroke();
      }
    }
  }
}
function dbgRender(cv, det, W, H, bx, an, wantAn, diag) {
  const k = Math.min(1, 1100 / Math.max(W, H)),
    c = document.createElement("canvas");
  c.width = Math.round(W * k);
  c.height = Math.round(H * k);
  const x = c.getContext("2d");
  x.drawImage(cv, 0, 0, c.width, c.height);
  x.lineWidth = 2;
  // CZYSTO DIAGNOSTYCZNE: półprzezroczyste maski źródłowe. Nie zmieniają cm/pri/segmentacji/eksportu.
  if (diag) {
    const ov = document.createElement("canvas");
    ov.width = c.width;
    ov.height = c.height;
    const ox = ov.getContext("2d"),
      id = ox.createImageData(ov.width, ov.height),
      d = id.data;
    const paintMask = (src, test, rgba) => {
      if (!src) return;
      for (let Y = 0; Y < ov.height; Y++) {
        const sy = Math.min(H - 1, Math.floor(Y / k));
        for (let X = 0; X < ov.width; X++) {
          const sx = Math.min(W - 1, Math.floor(X / k)),
            i = sy * W + sx;
          if (!test(src[i])) continue;
          const p = (Y * ov.width + X) * 4;
          d[p] = rgba[0];
          d[p + 1] = rgba[1];
          d[p + 2] = rgba[2];
          d[p + 3] = Math.max(d[p + 3], rgba[3]);
        }
      }
    };
    // kolejność celowa: źródła potencjalnej elipsy mają wyraźnie różne kolory
    paintMask(diag.fm, (v) => !!v, [255, 0, 0, 70]); // legacy/face mask = czerwony
    paintMask(diag.fe, (v) => !!(v & 1), [255, 0, 255, 125]); // Oczy/legacy feature = magenta
    paintMask(diag.fe, (v) => !!(v & 2), [0, 255, 255, 125]); // Nos = cyan
    paintMask(diag.fe, (v) => !!(v & 4), [255, 255, 0, 125]); // Usta = żółty
    paintMask(diag.am, (v) => !!(v & ANB.AN), [0, 255, 0, 80]); // sylwetka zwierzęcia = zielony
    paintMask(diag.am, (v) => !!(v & ANB.MK), [0, 80, 255, 115]); // markings = niebieski
    paintMask(diag.am, (v) => !!(v & (ANB.EL | ANB.ER)), [0, 255, 255, 150]); // oczy zwierzęcia
    paintMask(diag.am, (v) => !!(v & ANB.NS), [255, 80, 0, 160]); // nos zwierzęcia
    ox.putImageData(id, 0, 0);
    x.drawImage(ov, 0, 0);
  }
  let t =
    `Detection mode: ${det ? det.mode : "Legacy fallback"}\nMediaPipe stage: ${mpInfo.stage}\nMediaPipe source: ${mpInfo.source || "-"}\nDelegate: ${mpInfo.delegate || "-"}\n` +
    (!det && mpFail ? `MediaPipe error/result: ${mpFail}\n` : "") +
    (mpInfo.detail ? `Detail: ${mpInfo.detail}\n` : "") +
    (det?.search
      ? `Face search: global ${det.search.globalFaces}, crops ${det.search.tiles}, confirmed ${det.faces.length}, unconfirmed ${det.search.unconfirmed}\n`
      : "") +
    (mpInfo.stack ? `Stack: ${mpInfo.stack.slice(0, 1600)}\n` : "") +
    "\n";
  if (diag) {
    const cnt = (a, fn) => {
        let n = 0;
        if (a) for (let i = 0; i < a.length; i++) if (fn(a[i])) n++;
        return n;
      },
      pct = (n) => ((100 * n) / (W * H)).toFixed(2) + "%";
    t +=
      `MASK DIAGNOSTIC (overlay only; final output unchanged)\n` +
      `RED face mask: ${pct(cnt(diag.fm, (v) => !!v))}\n` +
      `MAGENTA eye feature mask: ${pct(cnt(diag.fe, (v) => !!(v & 1)))}\n` +
      `CYAN nose feature mask: ${pct(cnt(diag.fe, (v) => !!(v & 2)))}\n` +
      `YELLOW mouth feature mask: ${pct(cnt(diag.fe, (v) => !!(v & 4)))}\n` +
      `GREEN animal silhouette: ${pct(cnt(diag.am, (v) => !!(v & ANB.AN)))}\n` +
      `BLUE animal markings: ${pct(cnt(diag.am, (v) => !!(v & ANB.MK)))}\n\n` +
      `Legenda: czerwony=face mask, magenta=oczy, cyan=nos, żółty=usta, zielony=sylwetka zwierzęcia, niebieski=łaty.\n\n`;
  }
  (det ? det.faces : bx.map((b) => ({ box: b }))).forEach((f, i) => {
    const b = f.box;
    x.strokeStyle = "#0f0";
    x.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k);
    t += `FACE ${i + 1}\n`;
    [
      ["LEFT EYE", f.leftEye],
      ["RIGHT EYE", f.rightEye],
    ].forEach(([nm, e]) => {
      if (!e) return;
      t += `${nm}\nvisible: ${e.visible ? "YES" : "NO"}\n`;
      if (!e.visible) {
        t += "\n";
        return;
      }
      x.strokeStyle = x.fillStyle = "#0ff";
      x.beginPath();
      e.contour.forEach((p, j) =>
        j ? x.lineTo(p.x * k, p.y * k) : x.moveTo(p.x * k, p.y * k),
      );
      x.closePath();
      x.stroke();
      e.contour.forEach((p) => x.fillRect(p.x * k - 1.5, p.y * k - 1.5, 3, 3));
      const ir = e.iris;
      t += `iris confidence: ${ir.visible ? ir.confidence.toFixed(2) : "not visible"}\n`;
      if (ir.visible) {
        x.strokeStyle = x.fillStyle = "#ff0";
        x.beginPath();
        x.arc(ir.centerX * k, ir.centerY * k, ir.radius * k, 0, 7);
        x.stroke();
        x.fillRect(ir.centerX * k - 2, ir.centerY * k - 2, 4, 4);
      }
      const p = e.pupil;
      t += p.detected
        ? `pupil confidence: ${p.confidence.toFixed(2)}\n\n`
        : "pupil: NOT DETECTED\n\n";
      if (p.detected) {
        x.strokeStyle = x.fillStyle = "#f0f";
        x.beginPath();
        x.arc(p.centerX * k, p.centerY * k, Math.max(1, p.radius * k), 0, 7);
        x.stroke();
        x.fillRect(p.centerX * k - 2, p.centerY * k - 2, 4, 4);
      }
    });
    dbgExtra(x, k, f, (q) => {
      t += q;
    });
  });
  if (wantAn) {
    if (!an) t += `ANIMALS: not detected / unavailable (${anFail || "-"})\n`;
    else
      an.animals.forEach((a, i) => {
        const b = a.bbox;
        x.strokeStyle = "#fa0";
        x.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k);
        t += `ANIMAL ${i + 1}\ntype: ${a.type.toUpperCase()} (${a.label})\nconfidence: ${a.confidence}\nsilhouette: ${a.silhouette.refined ? "refined" : "bbox only"}\nHEAD: ${a.head.detected ? "detected (" + a.head.confidence + ")" : "not detected"}\n`;
        const circ = (q, col) => {
          x.strokeStyle = col;
          x.beginPath();
          x.arc(
            q.center.x * k,
            q.center.y * k,
            Math.max(3, q.radius * k),
            0,
            7,
          );
          x.stroke();
        };
        if (a.head.detected) circ(a.head, "#fa0");
        [
          ["LEFT EYE", "leftEye", "#0ff"],
          ["RIGHT EYE", "rightEye", "#0ff"],
          ["NOSE", "nose", "#f33"],
          ["MUZZLE", "muzzle", "#f6f"],
          ["LEFT EAR", "leftEar", "#9f0"],
          ["RIGHT EAR", "rightEar", "#9f0"],
        ].forEach(([nm, key, col]) => {
          const q = a.features[key];
          t += `${nm}: ${q.visible ? "detected (" + q.confidence + ")" : "not detected"}\n`;
          if (q.visible && q.center) circ(q, col);
        });
        t += `MARKINGS: ${a.markings.detected ? "detected (" + a.markings.confidence + ")" : "not detected"}\n\n`;
      });
  }
  return { canvas: c, text: t };
}
