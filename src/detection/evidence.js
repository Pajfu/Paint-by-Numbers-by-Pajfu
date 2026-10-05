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
  if (!det) return [];
  const warnings = [];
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
      const colors = new Set();
      let pixels = 0;
      for (
        let y = Math.max(0, Math.floor(eye.bbox.y));
        y < Math.min(cm.length / W, Math.ceil(eye.bbox.y + eye.bbox.height));
        y++
      )
        for (
          let x = Math.max(0, Math.floor(eye.bbox.x));
          x < Math.min(W, Math.ceil(eye.bbox.x + eye.bbox.width));
          x++
        ) {
          const i = y * W + x;
          if (det.parts[i] & bit) {
            colors.add(cm[i]);
            pixels++;
          }
        }
      if (pixels > 20 && colors.size < 2)
        warnings.push(
          `Twarz ${index + 1}, ${name} oko: tęczówka i białko nie są rozdzielone. Zwiększ kolory lub chroń detal.`,
        );
    }
  return warnings;
}
