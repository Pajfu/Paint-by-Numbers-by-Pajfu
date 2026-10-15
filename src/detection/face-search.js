// Bounded multi-scale search. Keep actual model meshes; never synthesize or
// average landmarks. This module contains no model, DOM or pixel-mask code.
function createFaceSearch() {
  const medianIndices = [33, 263, 1, 13, 10, 152];
  function plan(W, H) {
    const result = [];
    for (const [scale, n] of [
      [0.5, 3],
      [0.35, 4],
    ]) {
      const w = Math.max(1, Math.round(W * scale)),
        h = Math.max(1, Math.round(H * scale));
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
          result.push({
            x: Math.round(((W - w) * x) / (n - 1)),
            y: Math.round(((H - h) * y) / (n - 1)),
            w,
            h,
            id: result.length + 1,
          });
    }
    return result;
  }
  function project(L, roi, W, H) {
    if (
      !L ||
      L.length < 478 ||
      L.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
    )
      return null;
    if (roi.x === 0 && roi.y === 0 && roi.w === W && roi.h === H)
      return L.map((p) => ({ ...p }));
    return L.map((p) => ({
      ...p,
      x: (roi.x + p.x * roi.w) / W,
      y: (roi.y + p.y * roi.h) / H,
      ...(Number.isFinite(p.z) ? { z: (p.z * roi.w) / W } : {}),
    }));
  }
  function box(L, oval, W, H) {
    const xs = oval.map((i) => L[i].x * W),
      ys = oval.map((i) => L[i].y * H);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  function same(a, b) {
    const overlap =
      Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
      Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return overlap / Math.max(1, a.w * a.h + b.w * b.h - overlap) > 0.65;
  }
  function validCrop(L, b, roi, W, H) {
    // Reject cut-off internal crop boundaries, not the actual image boundary.
    if (
      (roi.x > 0 && b.x < roi.x - 1) ||
      (roi.y > 0 && b.y < roi.y - 1) ||
      (roi.x + roi.w < W && b.x + b.w > roi.x + roi.w + 1) ||
      (roi.y + roi.h < H && b.y + b.h > roi.y + roi.h + 1)
    )
      return false;
    if (Math.min(b.w, b.h) < 12 || b.w / b.h < 0.35 || b.w / b.h > 1.8)
      return false;
    const a = L[33],
      c = L[263],
      n = L[1],
      eye = Math.hypot((a.x - c.x) * W, (a.y - c.y) * H);
    return (
      eye > b.w * 0.1 &&
      eye < b.w * 1.5 &&
      n.x * W >= b.x - b.w * 0.15 &&
      n.x * W <= b.x + b.w * 1.15 &&
      n.y * H >= b.y - b.h * 0.15 &&
      n.y * H <= b.y + b.h * 1.15
    );
  }
  function medoid(hits, W, H) {
    const global = hits.find((h) => h.roi === 0);
    if (global) return global.L;
    let best = hits[0],
      score = Infinity;
    for (const h of hits) {
      let s = 0;
      for (const other of hits)
        for (const i of medianIndices)
          s += Math.hypot(
            (h.L[i].x - other.L[i].x) * W,
            (h.L[i].y - other.L[i].y) * H,
          );
      if (s < score) {
        best = h;
        score = s;
      }
    }
    return best.L;
  }
  async function search({
    W,
    H,
    oval,
    detect,
    yieldControl = async () => {},
    check = () => {},
  }) {
    const groups = [],
      stats = {
        calls: 0,
        tiles: 0,
        globalFaces: 0,
        invalid: 0,
        cropRejected: 0,
        unconfirmed: 0,
        duplicateHits: 0,
        errors: [],
        skippedPortrait: false,
      };
    function collect(raw, roi) {
      for (const original of raw || []) {
        const L = project(original, roi, W, H);
        if (!L) {
          stats.invalid++;
          continue;
        }
        const b = box(L, oval, W, H);
        if (!(b.w > 0 && b.h > 0) || b.w > 2 * W || b.h > 2 * H) {
          stats.invalid++;
          continue;
        }
        if (roi.id !== 0 && !validCrop(L, b, roi, W, H)) {
          stats.cropRejected++;
          continue;
        }
        const group = groups.find((g) => same(g.box, b));
        if (group) {
          stats.duplicateHits++;
          if (!group.hits.some((h) => h.roi === roi.id))
            group.hits.push({ L, roi: roi.id });
        } else groups.push({ box: b, hits: [{ L, roi: roi.id }] });
      }
    }
    check();
    const full = { x: 0, y: 0, w: W, h: H, id: 0 };
    stats.calls++;
    collect(await detect(full), full);
    check();
    stats.globalFaces = groups.length;
    // A single dominant close portrait keeps its original mesh and fast path.
    // This normalized coverage heuristic only controls search cost, not QA.
    stats.skippedPortrait =
      groups.length === 1 &&
      (groups[0].box.w * groups[0].box.h) / (W * H) >= 0.12;
    if (!stats.skippedPortrait)
      for (const roi of plan(W, H)) {
        await yieldControl();
        check();
        stats.calls++;
        stats.tiles++;
        let raw;
        try {
          raw = await detect(roi);
        } catch (e) {
          stats.errors.push(String(e.message || e));
          break;
        }
        check();
        collect(raw, roi);
      }
    check();
    const accepted = groups.filter((g) => {
      const confirmed = g.hits.some((h) => h.roi === 0) || g.hits.length >= 2;
      if (!confirmed) stats.unconfirmed++;
      return confirmed;
    });
    return { landmarks: accepted.map((g) => medoid(g.hits, W, H)), stats };
  }
  function petConflicts(faces, animal) {
    const fraction = (a, b) =>
      (Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
        Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) /
      Math.max(1, a.w * a.h);
    return faces
      .map((f, i) => ({ f, i }))
      .filter(
        ({ f }) =>
          !(animal.people || []).some((p) => fraction(f.box, p) >= 0.5) &&
          animal.animals.some(
            (a) =>
              ["dog", "cat"].includes(a.type) &&
              a.confidence >= 0.5 &&
              fraction(f.box, a.bbox) >= 0.85,
          ),
      )
      .map(({ i }) => i);
  }
  return { plan, project, box, same, search, petConflicts };
}
const FaceSearch = createFaceSearch();
if (typeof module === "object" && module.exports)
  module.exports = { ...FaceSearch, createFaceSearch };
