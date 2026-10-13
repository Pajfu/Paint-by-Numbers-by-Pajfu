// Landmarks only delimit a search region. A mask is made exclusively from image evidence.
function extraFaceFeatures(P, parts, W, H, data) {
  const y = (i) =>
      0.2126 * data[i * 4] +
      0.7152 * data[i * 4 + 1] +
      0.0722 * data[i * 4 + 2],
    result = { eyebrows: 0, teeth: 0 };
  const regions = [
    {
      ids: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
      bit: 8192,
      type: "eyebrows",
    },
    {
      ids: [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
      bit: 8192,
      type: "eyebrows",
    },
    { ids: LMI.lipsI, bit: 16384, type: "teeth" },
  ];
  for (const region of regions) {
    const roi = new Uint8Array(W * H);
    fillPoly(roi, W, H, hull(region.ids.map(P)), 1);
    const ids = [];
    for (let i = 0; i < roi.length; i++) if (roi[i]) ids.push(i);
    if (ids.length < 8) continue;
    const values = ids.map(y).sort((a, b) => a - b),
      mid = values[values.length >> 1],
      lo = values[Math.floor(values.length * 0.2)],
      hi = values[Math.floor(values.length * 0.8)];
    // A stylized eyebrow can be uniformly dark. Compare it with nearby skin,
    // rather than requiring contrast inside the eyebrow itself.
    let browThreshold = mid - 8;
    if (region.type === "eyebrows") {
      const ring = new Set(),
        radius = Math.max(2, Math.round(Math.sqrt(ids.length) / 4));
      for (const i of ids) {
        const x = i % W,
          row = Math.floor(i / W);
        for (const [dx, dy] of [
          [radius, 0],
          [-radius, 0],
          [0, radius],
          [0, -radius],
        ]) {
          const nx = x + dx,
            ny = row + dy,
            q = ny * W + nx;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H && !roi[q]) ring.add(q);
        }
      }
      const outside = [...ring].map(y).sort((a, b) => a - b);
      const skin = outside.length ? outside[outside.length >> 1] : mid;
      if (hi - lo < 12 && skin - lo < 12) continue;
      browThreshold = Math.max(browThreshold, skin - 12);
    } else if (hi - lo < 12) continue;
    const candidate = new Uint8Array(W * H);
    for (const i of ids) {
      const c = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]],
        bright = y(i);
      candidate[i] =
        region.type === "teeth"
          ? bright > 150 &&
            bright > mid + 8 &&
            Math.max(...c) - Math.min(...c) < 55
            ? 1
            : 0
          : bright < browThreshold
            ? 1
            : 0;
    }
    const vis = new Uint8Array(W * H);
    for (const start of ids) {
      if (!candidate[start] || vis[start]) continue;
      const queue = [start];
      vis[start] = 1;
      for (let h = 0; h < queue.length; h++) {
        const p = queue[h],
          x = p % W;
        for (const q of [
          x ? p - 1 : -1,
          x < W - 1 ? p + 1 : -1,
          p >= W ? p - W : -1,
          p < W * (H - 1) ? p + W : -1,
        ])
          if (q >= 0 && candidate[q] && !vis[q]) {
            vis[q] = 1;
            queue.push(q);
          }
      }
      if (queue.length < Math.max(3, ids.length * 0.025)) continue;
      for (const p of queue) parts[p] |= region.bit;
      result[region.type] += queue.length;
    }
  }
  return result;
}
function validateSemanticStructure(det, cm, W) {
  return semanticEvidenceWarnings(
    createSemanticEvidence(det, null, W, cm.length / W),
    cm,
  );
}
// Keep only measured eye pixels, not a model or a full landmark/mask cache.
// This evidence survives project roundtrip and follows the final paint map.
function createSemanticEvidence(det, animal, W, H, data = null) {
  const regions = [];
  const features = [];
  function add(face, name, foreground, background) {
    if (!data || foreground.length < 4 || background.length < 4) return;
    const mean = (ids) =>
        ids.reduce(
          (s, p) => s + PBN.lab(Array.from(data.subarray(p * 4, p * 4 + 3)))[0],
          0,
        ) / ids.length,
      sourceContrast = mean(foreground) - mean(background);
    if (Math.abs(sourceContrast) < 12) return;
    features.push({
      face,
      name,
      foreground: [...new Set(foreground)].sort((a, b) => a - b),
      background: [...new Set(background)].sort((a, b) => a - b),
      sourceContrast,
    });
  }
  if (det && data)
    for (const [index, f] of det.faces.entries()) {
      const pixels = f.featurePixels || [],
        bits = f.featureBits || [],
        select = (test) => Array.from(pixels).filter((p, i) => test(bits[i]));
      for (const [side, eye, outer, iris, pupil] of [
        ["lewe", f.leftEye, 1, 4, 16],
        ["prawe", f.rightEye, 2, 8, 32],
      ]) {
        if (!eye?.visible || eye.confidence < 0.5 || eye.width < 10) continue;
        const sclera = select((b) => b & outer && !(b & (iris | pupil))),
          ir = select((b) => b & iris && !(b & pupil)),
          pu = select((b) => b & pupil);
        if (eye.iris?.visible)
          add(index + 1, side + " tęczówka / białko", ir, sclera);
        if (eye.pupil?.detected)
          add(index + 1, side + " źrenica / tęczówka", pu, ir);
      }
      for (const [name, bit] of [
        ["brwi", 8192],
        ["nos", 64],
        ["usta", 256],
        ["zęby", 16384],
        ["okulary", 2048],
      ]) {
        const fg = select((b) => b & bit),
          mask = new Set(fg),
          background = new Set();
        for (const p of fg)
          for (const q of [
            p % W ? p - 1 : -1,
            p % W < W - 1 ? p + 1 : -1,
            p - W,
            p + W,
          ])
            if (q >= 0 && q < W * H && !mask.has(q)) background.add(q);
        add(index + 1, name, fg, [...background]);
      }
    }
  if (animal && data)
    for (const [index, a] of animal.animals.entries()) {
      if (a.confidence < 0.5 || !a.head?.detected) continue;
      for (const [name, bit] of [
        ["lewe oko zwierzęcia", 4],
        ["prawe oko zwierzęcia", 8],
        ["nos zwierzęcia", 16],
      ]) {
        const fg = [];
        for (
          let y = Math.max(0, Math.floor(a.bbox.y));
          y < Math.min(H, Math.ceil(a.bbox.y + a.bbox.h));
          y++
        )
          for (
            let x = Math.max(0, Math.floor(a.bbox.x));
            x < Math.min(W, Math.ceil(a.bbox.x + a.bbox.w));
            x++
          )
            if (animal.mask[y * W + x] & bit) fg.push(y * W + x);
        const mask = new Set(fg),
          bg = new Set();
        for (const p of fg)
          for (const q of [
            p % W ? p - 1 : -1,
            p % W < W - 1 ? p + 1 : -1,
            p - W,
            p + W,
          ])
            if (q >= 0 && q < W * H && !mask.has(q)) bg.add(q);
        add((det?.faces.length || 0) + index + 1, name, fg, [...bg]);
      }
    }
  if (det)
    for (const [index, face] of det.faces.entries())
      for (const [name, eye, bit] of [
        ["lewe", face.leftEye, 1],
        ["prawe", face.rightEye, 2],
      ]) {
        if (
          !eye?.visible ||
          !eye.iris?.visible ||
          eye.confidence < 0.5 ||
          eye.width < 10
        )
          continue;
        const pixels = [];
        for (
          let y = Math.max(0, Math.floor(eye.bbox.y));
          y < Math.min(H, Math.ceil(eye.bbox.y + eye.bbox.height));
          y++
        )
          for (
            let x = Math.max(0, Math.floor(eye.bbox.x));
            x < Math.min(W, Math.ceil(eye.bbox.x + eye.bbox.width));
            x++
          ) {
            const i = y * W + x;
            if (det.parts[i] & bit) pixels.push(i);
          }
        if (pixels.length > 20) regions.push({ face: index + 1, name, pixels });
      }
  return {
    version: 2,
    W,
    H,
    available: !!det || features.length > 0,
    regions,
    features,
    detectionWarnings: (animal?.animals || [])
      .filter((a) => !a.head?.detected)
      .map(
        (a) =>
          a.label +
          ": brak pewnej detekcji oczu; w razie potrzeby użyj ochrony detalu.",
      ),
  };
}
function decodeSemanticEvidence(e, W, H) {
  if (!e) return null;
  let count = 0;
  if (
    ![1, 2].includes(e.version) ||
    e.W !== W ||
    e.H !== H ||
    typeof e.available !== "boolean" ||
    !Array.isArray(e.regions) ||
    e.regions.length > 256 ||
    !Array.isArray(e.detectionWarnings) ||
    e.detectionWarnings.length > 100 ||
    e.detectionWarnings.some((s) => typeof s !== "string" || s.length > 300)
  )
    throw Error("Nieprawidłowe dane kontroli cech projektu.");
  const regions = e.regions.map((r) => {
    if (
      !Number.isInteger(r.face) ||
      r.face < 1 ||
      r.face > 128 ||
      !["lewe", "prawe"].includes(r.name) ||
      !Array.isArray(r.pixels) ||
      r.pixels.length <= 20 ||
      r.pixels.length > W * H ||
      r.pixels.some(
        (p, i) =>
          !Number.isInteger(p) ||
          p < 0 ||
          p >= W * H ||
          (i && p <= r.pixels[i - 1]),
      )
    )
      throw Error("Nieprawidłowe piksele kontroli cech projektu.");
    count += r.pixels.length;
    if (count > 4 * W * H) throw Error("Za duże dane kontroli cech projektu.");
    return { face: r.face, name: r.name, pixels: r.pixels.slice() };
  });
  const features = [];
  if (e.version === 2) {
    if (!Array.isArray(e.features) || e.features.length > 1024)
      throw Error("Nieprawidłowe części cech projektu.");
    for (const f of e.features) {
      if (
        !Number.isInteger(f.face) ||
        f.face < 1 ||
        f.face > 128 ||
        typeof f.name !== "string" ||
        f.name.length > 100 ||
        !Number.isFinite(f.sourceContrast) ||
        Math.abs(f.sourceContrast) < 12 ||
        Math.abs(f.sourceContrast) > 101
      )
        throw Error("Nieprawidłowy kontrast cechy.");
      for (const ids of [f.foreground, f.background]) {
        if (
          !Array.isArray(ids) ||
          ids.length < 4 ||
          ids.length > W * H ||
          ids.some(
            (p, i) =>
              !Number.isInteger(p) ||
              p < 0 ||
              p >= W * H ||
              (i && p <= ids[i - 1]),
          )
        )
          throw Error("Nieprawidłowe piksele części cechy.");
        count += ids.length;
        if (count > 8 * W * H)
          throw Error("Za duże dane kontroli cech projektu.");
      }
      const foreground = new Set(f.foreground);
      if (f.background.some((p) => foreground.has(p)))
        throw Error("Nakładające się części cechy.");
      features.push({
        face: f.face,
        name: f.name,
        sourceContrast: f.sourceContrast,
        foreground: f.foreground.slice(),
        background: f.background.slice(),
      });
    }
  }
  return {
    version: e.version,
    W,
    H,
    available: e.available,
    regions,
    ...(e.version === 2 ? { features } : {}),
    detectionWarnings: e.detectionWarnings.slice(),
  };
}
function semanticEvidenceWarnings(e, cm, pal) {
  const warnings = e.detectionWarnings.slice();
  for (const r of e.regions) {
    const colors = new Set(
      r.pixels.map((p) => pal?.[cm[p]]?.c?.join(",") ?? cm[p]),
    );
    if (colors.size < 2)
      warnings.push(
        `Twarz ${r.face}, ${r.name} oko: tęczówka i białko nie są rozdzielone. Sprawdź detal.`,
      );
  }
  if (pal)
    for (const i of PBN.semanticContrastFailures(e, cm, pal)) {
      const f = e.features[i];
      warnings.push(
        `${f.name.includes("zwierzęcia") ? "Zwierzę" : "Twarz"} ${f.face}, ${f.name}: osłabiony kontrast mierzonej części. Sprawdź detal.`,
      );
    }
  return warnings;
}
const semanticWarningCache = new WeakMap();
function refreshSemanticWarnings(r) {
  const began = performance.now(),
    e = r.semanticEvidence;
  if (!e) {
    r.semanticWarnings = [];
    r.semanticQA = {
      status: "noEvidence",
      scope: "visible eye color separation",
      sampledPixels: 0,
      elapsedMs: performance.now() - began,
    };
    return;
  }
  const signature = JSON.stringify(e),
    palette = JSON.stringify(r.pal?.map((p) => p.c)),
    cached = semanticWarningCache.get(r);
  let same = cached?.signature === signature && cached.palette === palette,
    index = 0;
  if (same)
    for (const region of [
      ...e.regions,
      ...(e.features || []).flatMap((f) => [
        { pixels: f.foreground },
        { pixels: f.background },
      ]),
    ])
      for (const p of region.pixels)
        if (r.cm[p] !== cached.colors[index++]) {
          same = false;
          break;
        }
  if (!same) {
    const colors = [
        ...e.regions,
        ...(e.features || []).flatMap((f) => [
          { pixels: f.foreground },
          { pixels: f.background },
        ]),
      ].flatMap((region) => region.pixels.map((p) => r.cm[p])),
      warnings = semanticEvidenceWarnings(e, r.cm, r.pal);
    semanticWarningCache.set(r, { signature, palette, colors, warnings });
  }
  r.semanticWarnings = semanticWarningCache.get(r).warnings.slice();
  r.semanticQA = {
    status: e.available ? "measured" : "noFaceEvidence",
    scope:
      e.version === 2
        ? "measured anatomical contrasts and eye color separation"
        : "visible eye color separation",
    sampledPixels:
      e.regions.reduce((n, g) => n + g.pixels.length, 0) +
      (e.features || []).reduce(
        (n, f) => n + f.foreground.length + f.background.length,
        0,
      ),
    cacheHit: !!same,
    elapsedMs: performance.now() - began,
  };
}
