/* Pure Engine V2. The same factory runs in the browser, a Worker and the CLI. */
function createPBN() {
  "use strict";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const delta2 = (a, b) =>
    (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const hex = (c) =>
    "#" + c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  function lab(c) {
    let [r, g, b] = c.map((v) =>
      (v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92,
    );
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116),
      x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505),
      y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function rgb(l) {
    const y = (l[0] + 16) / 116,
      f = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787),
      x = 0.9505 * f(y + l[1] / 500),
      Y = f(y),
      z = 1.089 * f(y - l[2] / 200);
    return [
      3.2406 * x - 1.5372 * Y - 0.4986 * z,
      -0.9689 * x + 1.8758 * Y + 0.0415 * z,
      0.0557 * x - 0.204 * Y + 1.057 * z,
    ].map((v) =>
      Math.round(
        255 *
          clamp(
            v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : 12.92 * v,
            0,
            1,
          ),
      ),
    );
  }
  function random(seed) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function sampleCoordinate(v, scale, extent) {
    return clamp(Math.floor((v + 0.5) / scale), 0, extent - 1);
  }
  function paletteKey(p) {
    return JSON.stringify(
      p.map((x) => [x.c, !!x.on, x.code || "", x.name || ""]),
    );
  }
  function allowed(colors, excluded) {
    const ex = excluded.map((s) =>
      lab([1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))),
    );
    return colors.filter((c) => !ex.some((e) => delta2(lab(c), e) < 36));
  }
  function imageLabs(data, N) {
    const L = new Float32Array(N * 3);
    for (let i = 0; i < N; i++)
      L.set(lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]), i * 3);
    return L;
  }
  function quantize(data, W, H, options = {}, preparedLabs = null) {
    // Project imports and external callers may provide uppercase RGB strings.
    // Keep palette exclusions exact and case independent in every runtime.
    options = {
      ...options,
      excluded: (options.excluded || [])
        .filter((s) => /^#[0-9a-f]{6}$/i.test(s))
        .map((s) => s.toLowerCase()),
    };
    const N = W * H,
      pri = options.pri || new Uint8Array(N),
      protect = options.protect || new Uint8Array(N),
      rng = random(options.seed || 0),
      k = clamp(options.colors || 20, 1, 250);
    const L = preparedLabs || imageLabs(data, N);
    const samples = [],
      seen = new Set(),
      add = (i) => {
        if (!seen.has(i)) {
          seen.add(i);
          samples.push({
            l: Array.from(L.subarray(i * 3, i * 3 + 3)),
            w: pri[i] >= 9 ? 8 : pri[i] >= 3 ? 5 : pri[i] ? 2 : 1,
            i,
          });
        }
      };
    const stride = Math.max(1, Math.floor(N / 4000));
    for (let i = Math.floor(rng() * stride); i < N; i += stride) add(i);
    const groups = new Map();
    for (let i = 0; i < N; i++)
      if (pri[i] >= 3 || protect[i]) {
        const t = protect[i] ? 16 : pri[i];
        if (!groups.has(t)) groups.set(t, []);
        groups.get(t).push(i);
      }
    for (const ids of groups.values()) {
      const step = Math.max(1, Math.floor(ids.length / 160));
      for (let j = 0; j < ids.length; j += step) add(ids[j]);
    }
    const reservations = [];
    for (const ids of groups.values()) {
      const sorted = ids
        .filter((_, i) => i % Math.max(1, Math.floor(ids.length / 200)) === 0)
        .sort((a, b) => L[a * 3] - L[b * 3]);
      const i = sorted[sorted.length >> 1],
        c = Array.from(L.subarray(i * 3, i * 3 + 3));
      if (
        !reservations.some((x) => delta2(x, c) < 100) &&
        reservations.length < Math.max(1, Math.floor(k / 3))
      )
        reservations.push(c);
    }
    let palette,
      iterations = 0;
    if (options.palette) {
      const candidates = options.palette.filter(
          (p) => p.on !== false && !options.excluded?.includes(hex(p.c)),
        ),
        PL = candidates.map((p) => p.l || lab(p.c));
      if (!PL.length) throw Error("Brak dostępnych kolorów w palecie.");
      const count = Math.min(k, PL.length),
        chosen = [],
        locked = new Set(),
        cost = samples.map(() => Infinity);
      for (const r of reservations) {
        let j = 0;
        for (let x = 1; x < PL.length; x++)
          if (delta2(r, PL[x]) < delta2(r, PL[j])) j = x;
        if (!chosen.includes(j) && chosen.length < count) {
          chosen.push(j);
          locked.add(j);
        }
      }
      const D = samples.map((s) => PL.map((l) => delta2(s.l, l)));
      for (const j of chosen)
        for (let s = 0; s < cost.length; s++)
          cost[s] = Math.min(cost[s], D[s][j]);
      while (chosen.length < count) {
        let best = -1,
          gain = -Infinity;
        for (let j = 0; j < PL.length; j++) {
          if (chosen.includes(j)) continue;
          let g = 0;
          for (let s = 0; s < samples.length; s++)
            g +=
              samples[s].w *
              (Number.isFinite(cost[s])
                ? Math.max(0, cost[s] - D[s][j])
                : -D[s][j]);
          if (g > gain) {
            gain = g;
            best = j;
          }
        }
        chosen.push(best);
        for (let s = 0; s < cost.length; s++)
          cost[s] = Math.min(cost[s], D[s][best]);
      }
      // Two deterministic local-swap passes; reserved entries are locked.
      const objective = (ch) =>
        samples.reduce(
          (sum, s, i) => sum + s.w * Math.min(...ch.map((j) => D[i][j])),
          0,
        );
      let score = objective(chosen);
      for (let pass = 0; pass < 2; pass++) {
        let improved = false;
        for (let slot = 0; slot < chosen.length; slot++) {
          if (locked.has(chosen[slot])) continue;
          // The other centers do not change while testing replacements for
          // this slot. Compute their closest distance once, not per candidate.
          const without = new Float64Array(samples.length);
          for (let s = 0; s < samples.length; s++) {
            let nearest = Infinity;
            for (let x = 0; x < chosen.length; x++)
              if (x !== slot) nearest = Math.min(nearest, D[s][chosen[x]]);
            without[s] = nearest;
          }
          let best = chosen[slot];
          for (let j = 0; j < PL.length; j++) {
            if (chosen.includes(j)) continue;
            let v = 0;
            for (let s = 0; s < samples.length; s++)
              v += samples[s].w * Math.min(without[s], D[s][j]);
            if (v < score - 1e-6) {
              score = v;
              best = j;
              improved = true;
            }
          }
          chosen[slot] = best;
        }
        if (!improved) break;
      }
      palette = chosen.map((j) => ({
        ...candidates[j],
        c: candidates[j].c.slice(),
        l: PL[j],
        on: true,
      }));
    } else {
      let centers = reservations.map((x) => x.slice());
      if (!centers.length)
        centers.push(samples[Math.floor(rng() * samples.length)].l.slice());
      while (centers.length < k) {
        const weights = samples.map(
            (s) => s.w * Math.min(...centers.map((c) => delta2(c, s.l))),
          ),
          total = weights.reduce((a, b) => a + b, 0);
        if (total < 1e-8) break;
        let v = rng() * total,
          j = 0;
        while (j < weights.length - 1 && (v -= weights[j]) > 0) j++;
        centers.push(samples[j].l.slice());
      }
      for (; iterations < 30; iterations++) {
        const sums = centers.map(() => [0, 0, 0, 0]);
        for (const s of samples) {
          let b = 0;
          for (let j = 1; j < centers.length; j++)
            if (delta2(s.l, centers[j]) < delta2(s.l, centers[b])) b = j;
          for (let c = 0; c < 3; c++) sums[b][c] += s.l[c] * s.w;
          sums[b][3] += s.w;
        }
        let shift = 0;
        centers = centers.map((c, j) => {
          if (j < reservations.length || !sums[j][3]) return c;
          const v = sums[j].slice(0, 3).map((x) => x / sums[j][3]);
          shift = Math.max(shift, delta2(c, v));
          return v;
        });
        if (shift < 0.01) break;
      }
      const colors = allowed(centers.map(rgb), options.excluded || []),
        unique = new Map(colors.map((c) => [hex(c), c]));
      if (!unique.size)
        throw Error(
          "Wykluczenia usunęły wszystkie kolory wyniku. Przywróć kolor lub zmień paletę.",
        );
      palette = [...unique.values()].map((c) => ({ c, l: lab(c), on: true }));
    }
    palette.forEach((p, i) => {
      p.id = p.id || "paint-" + hex(p.c).slice(1);
      p.code = p.code || "";
      p.name = p.name || "";
    });
    const cm = new Uint8Array(N);
    // A single assignment owns this exact cache. Verify LAB as well as RGB:
    // callers can supply prepared LAB values, so RGB alone is not a proof.
    const assigned = new Map(),
      assignmentDistance = (l0, l1, l2, p) =>
        (l0 - p[0]) ** 2 + (l1 - p[1]) ** 2 + (l2 - p[2]) ** 2;
    let error = 0;
    for (let i = 0; i < N; i++) {
      const l0 = L[i * 3],
        l1 = L[i * 3 + 1],
        l2 = L[i * 3 + 2],
        key = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2],
        previous = assigned.get(key);
      let b, best;
      if (
        previous &&
        previous[0] === l0 &&
        previous[1] === l1 &&
        previous[2] === l2
      ) {
        b = previous[3];
        best = previous[4];
      } else {
        b = 0;
        best = assignmentDistance(l0, l1, l2, palette[0].l);
        for (let j = 1; j < palette.length; j++) {
          const d = assignmentDistance(l0, l1, l2, palette[j].l);
          if (d < best) {
            b = j;
            best = d;
          }
        }
        if (assigned.size < 32768) assigned.set(key, [l0, l1, l2, b, best]);
      }
      cm[i] = b;
      error += Math.sqrt(best);
    }
    return {
      cm,
      pal: palette,
      iterations,
      error: error / N,
      reserved: reservations.length,
    };
  }
  function facets(cm, W, H, pri) {
    const N = W * H,
      id = new Int32Array(N).fill(-1),
      od = new Int32Array(N),
      off = [0],
      fields = [];
    let tail = 0;
    for (let s = 0; s < N; s++) {
      if (id[s] >= 0) continue;
      const f = {
          id: fields.length,
          color: cm[s],
          area: 0,
          perimeter: 0,
          priority: 0,
          bbox: [W, H, 0, 0],
          neighbors: new Map(),
        },
        start = tail;
      id[s] = f.id;
      od[tail++] = s;
      for (let head = start; head < tail; head++) {
        const p = od[head],
          x = p % W,
          y = Math.floor(p / W);
        f.area++;
        f.priority = Math.max(f.priority, pri?.[p] || 0);
        f.bbox[0] = Math.min(f.bbox[0], x);
        f.bbox[1] = Math.min(f.bbox[1], y);
        f.bbox[2] = Math.max(f.bbox[2], x);
        f.bbox[3] = Math.max(f.bbox[3], y);
        for (const nb of [
          x ? p - 1 : -1,
          x < W - 1 ? p + 1 : -1,
          y ? p - W : -1,
          y < H - 1 ? p + W : -1,
        ]) {
          if (nb < 0 || cm[nb] !== f.color) {
            f.perimeter++;
            continue;
          }
          if (id[nb] < 0) {
            id[nb] = f.id;
            od[tail++] = nb;
          }
        }
      }
      f.compactness = (4 * Math.PI * f.area) / (f.perimeter * f.perimeter);
      fields.push(f);
      off.push(tail);
    }
    const D = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = i % W,
        y = Math.floor(i / W);
      D[i] =
        !x ||
        !y ||
        x === W - 1 ||
        y === H - 1 ||
        cm[i - 1] !== cm[i] ||
        cm[i + 1] !== cm[i] ||
        cm[i - W] !== cm[i] ||
        cm[i + W] !== cm[i]
          ? 0.5
          : 1e6;
      for (const nb of [x < W - 1 ? i + 1 : -1, y < H - 1 ? i + W : -1])
        if (nb >= 0 && id[i] !== id[nb]) {
          const a = fields[id[i]],
            b = fields[id[nb]];
          a.neighbors.set(b.id, (a.neighbors.get(b.id) || 0) + 1);
          b.neighbors.set(a.id, (b.neighbors.get(a.id) || 0) + 1);
        }
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (x) D[i] = Math.min(D[i], D[i - 1] + 1);
        if (y) {
          D[i] = Math.min(D[i], D[i - W] + 1);
          if (x) D[i] = Math.min(D[i], D[i - W - 1] + Math.SQRT2);
          if (x < W - 1) D[i] = Math.min(D[i], D[i - W + 1] + Math.SQRT2);
        }
      }
    for (let y = H - 1; y >= 0; y--)
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (x < W - 1) D[i] = Math.min(D[i], D[i + 1] + 1);
        if (y < H - 1) {
          D[i] = Math.min(D[i], D[i + W] + 1);
          if (x) D[i] = Math.min(D[i], D[i + W - 1] + Math.SQRT2);
          if (x < W - 1) D[i] = Math.min(D[i], D[i + W + 1] + Math.SQRT2);
        }
      }
    const best = new Float32Array(fields.length),
      pos = new Int32Array(fields.length);
    for (let i = 0; i < N; i++)
      if (D[i] > best[id[i]]) {
        best[id[i]] = D[i];
        pos[id[i]] = i;
      }
    return { W, H, id, od, off, n: fields.length, fields, D, best, pos };
  }
  function cleanStrips(cm, W, H, pri, protect) {
    let changed = 0;
    const out = cm.slice();
    const locked = new Set(),
      a = protect?.some((v) => v) ? facets(cm, W, H, pri) : null;
    if (a)
      for (let p = 0; p < cm.length; p++) if (protect[p]) locked.add(a.id[p]);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        if (pri?.[p] >= 3 || (a && locked.has(a.id[p]))) continue;
        const l = cm[p - 1],
          r = cm[p + 1],
          u = cm[p - W],
          d = cm[p + W];
        const target =
          l === r && cm[p] !== l ? l : u === d && cm[p] !== u ? u : undefined;
        if (
          target !== undefined &&
          ![p - 1, p + 1, p - W, p + W].some(
            (q) =>
              cm[q] === target && ((a && locked.has(a.id[q])) || pri?.[q] >= 3),
          )
        ) {
          out[p] = target;
          changed++;
        }
      }
    cm.set(out);
    return changed;
  }
  // px is the actual working raster density in pixels/cm (including small inputs).
  // Explicit maxFacets overrides the area-based budget for reproducible comparisons.
  function physicalBudget(W, H, opts) {
    const px = opts.px;
    if (!Number.isFinite(px) || px <= 0)
      throw Error("Gęstość rastra musi być dodatnia (px/cm).");
    for (const key of ["minAreaMm2", "fieldsPerDm2"])
      if (
        opts[key] !== undefined &&
        (!Number.isFinite(opts[key]) || opts[key] <= 0)
      )
        throw Error(key + " musi być dodatnią liczbą.");
    if (
      opts.maxFacets !== undefined &&
      (!Number.isInteger(opts.maxFacets) || opts.maxFacets < 1)
    )
      throw Error("Budżet pól musi być dodatnią liczbą całkowitą.");
    const mmPerPixel = 10 / px;
    return {
      mmPerPixel,
      minAreaMm2: opts.minAreaMm2 ?? null,
      minAreaPixels:
        opts.minAreaMm2 === undefined
          ? null
          : opts.minAreaMm2 / mmPerPixel ** 2,
      canvasAreaDm2: (W * H) / (px * px * 100),
      targetFacets:
        opts.maxFacets ??
        Math.max(
          1,
          Math.round(((W * H) / (px * px * 100)) * (opts.fieldsPerDm2 ?? 41)),
        ),
    };
  }
  // Shared decision contract. Early micro cleanup has no measured glyph yet;
  // later production repair supplies actual glyph and brush QA in this report.
  // Source evidence is independent of palette quantization. Inspect only
  // changed pixels and boundaries actually removed by this recoloring.
  function regionSourceEvidence(r, pixels, color) {
    if (!r.sourceRGB) return { available: false };
    if (r.sourceRGB.length !== r.cm.length * 3)
      throw Error("Invalid source RGB dimensions");
    const changed = new Set(pixels),
      cache = new Map();
    const source = (p) => {
      if (!cache.has(p))
        cache.set(p, lab(Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3))));
      return cache.get(p);
    };
    const palette = r.pal.map((p) => p.l || lab(p.c));
    let errorDelta = 0,
      boundaryLoss = 0,
      boundaryCount = 0,
      changedPixels = 0;
    for (const p of changed) {
      if (r.cm[p] === color) continue;
      changedPixels++;
      errorDelta +=
        Math.sqrt(delta2(source(p), palette[color])) -
        Math.sqrt(delta2(source(p), palette[r.cm[p]]));
      const x = p % r.W;
      for (const q of [
        x ? p - 1 : -1,
        x < r.W - 1 ? p + 1 : -1,
        p - r.W,
        p + r.W,
      ]) {
        if (q < 0 || q >= r.cm.length || changed.has(q) || r.cm[q] !== color)
          continue;
        boundaryLoss += Math.sqrt(delta2(source(p), source(q)));
        boundaryCount++;
      }
    }
    return {
      available: true,
      changedPixels,
      errorDelta,
      meanErrorDelta: errorDelta / Math.max(1, changedPixels),
      removedBoundaryMean: boundaryLoss / Math.max(1, boundaryCount),
      removedBoundaryCount: boundaryCount,
    };
  }
  // One source-loss account across stages: reconstruct from originalCM rather
  // than resetting the allowance at each cleanup/repair boundary. Improvements
  // on other pixels never cancel positive damage. Sessions own source inputs;
  // proposals are private and reject stale maps before applying an edit.
  function sourceLedger(r, { reportOnly = false } = {}) {
    const own = (a) => (reportOnly ? a : a?.slice());
    const N = r.cm.length,
      reference = own(r.originalCM || r.repairReferenceCM || r.cm),
      rgb = own(r.sourceRGB),
      L = own(r.sourceLabs),
      pri = own(r.pri),
      palette = r.pal.map((p) => ({
        c: (p.c || p.l).slice(),
        l: (p.l || lab(p.c)).slice(),
      })),
      available = !!(rgb || L),
      values = reportOnly ? null : new Float64Array(N),
      labs = new Map(),
      proposals = new WeakMap(),
      limits = { meanLoss: 2.4, semanticMeanLoss: 1.2 };
    // Tag 3 is tonal animal marking/texture, not an eye or anatomical anchor.
    // Pixel volume is diagnostic: many tiny low-loss edits can be better than
    // one large high-loss edit. Local production patch-volume caps still apply.
    // A broad, heuristic coat/texture mask must not exhaust the anatomy budget
    // before mandatory label repair. It keeps ordinary source weight; measured
    // anatomy retains the fourfold weight and its separate contrast guards.
    const semanticWeight = (p) => (pri?.[p] === 3 ? 1 : pri?.[p] >= 4 ? 4 : 0);
    if (
      (rgb && rgb.length !== N * 3) ||
      (L && L.length !== N * 3) ||
      reference.some((c) => c >= palette.length)
    )
      throw Error("Invalid source ledger dimensions");
    const source = (p) => {
        if (L) return L.subarray(p * 3, p * 3 + 3);
        if (!labs.has(p))
          labs.set(p, lab(Array.from(rgb.subarray(p * 3, p * 3 + 3))));
        return labs.get(p);
      },
      changed = (p, c) =>
        !palette[c].c.every((v, k) => v === palette[reference[p]].c[k]),
      loss = (p, c) =>
        available && changed(p, c)
          ? Math.max(
              0,
              Math.sqrt(delta2(source(p), palette[c].l)) -
                Math.sqrt(delta2(source(p), palette[reference[p]].l)),
            )
          : 0;
    let total = 0,
      semantic = 0,
      pixels = 0,
      version = 0;
    for (let p = 0; p < N; p++) {
      const value = loss(p, r.cm[p]);
      if (values) values[p] = value;
      total += value;
      semantic += value * semanticWeight(p);
      pixels += changed(p, r.cm[p]);
    }
    const report = (t = total, s = semantic, n = pixels) => ({
      available,
      basis: r.originalCM
        ? "original quantization in current palette"
        : r.repairReferenceCM
          ? "repair reference in current palette"
          : "invocation map",
      meanPositiveLoss: t / N,
      semanticMeanPositiveLoss: s / N,
      changedFraction: n / N,
      limits: { ...limits },
    });
    if (reportOnly) return { report };
    function propose(ids, paintAt) {
      const points = [...new Set(ids)],
        edits = [];
      let t = total,
        s = semantic,
        n = pixels;
      for (const p of points) {
        if (!Number.isInteger(p) || p < 0 || p >= N)
          throw Error("Invalid ledger pixel");
        const color = paintAt(p);
        if (!Number.isInteger(color) || color < 0 || color >= palette.length)
          throw Error("Invalid ledger paint");
        const v = loss(p, color),
          d = v - values[p];
        t += d;
        s += d * semanticWeight(p);
        n += Number(changed(p, color)) - Number(changed(p, r.cm[p]));
        edits.push({ p, color, before: r.cm[p], value: v });
      }
      const fits = (next, old, cap) => next <= cap || next <= old,
        result = {
          before: report(),
          after: report(t, s, n),
          admissible:
            !available ||
            (fits(t, total, N * limits.meanLoss) &&
              fits(s, semantic, N * limits.semanticMeanLoss)),
        };
      proposals.set(result, {
        edits,
        t,
        s,
        n,
        version,
        admissible: result.admissible,
      });
      return result;
    }
    function preview(ids, color) {
      return propose(ids, () => color);
    }
    function previewMap(map, ids) {
      if (map.length !== N) throw Error("Invalid ledger map");
      return propose(ids, (p) => map[p]);
    }
    function apply(proposal, mandatoryCleanup = false, writeToMap = true) {
      const v = proposals.get(proposal);
      if (
        !v ||
        (!v.admissible && !mandatoryCleanup) ||
        v.version !== version ||
        v.edits.some((e) => r.cm[e.p] !== e.before)
      )
        throw Error("Stale or inadmissible source proposal");
      for (const e of v.edits) {
        if (writeToMap) r.cm[e.p] = e.color;
        values[e.p] = e.value;
      }
      total = v.t;
      semantic = v.s;
      pixels = v.n;
      version++;
      proposals.delete(proposal);
    }
    return { preview, previewMap, apply, report };
  }
  // Alternative maps own separate histories from the same original assignment.
  // Mandatory excess may persist, but an optional replacement cannot increase
  // it. Positive losses remain accounted independently of source improvements.
  function sourceAccountAdmissible(before, after) {
    if (!before?.available || !after?.available) return false;
    return [
      ["meanPositiveLoss", "meanLoss"],
      ["semanticMeanPositiveLoss", "semanticMeanLoss"],
    ].every(
      ([value, limit]) =>
        Number.isFinite(before[value]) &&
        Number.isFinite(after[value]) &&
        before[value] >= 0 &&
        after[value] >= 0 &&
        Number.isFinite(before.limits?.[limit]) &&
        before.limits[limit] >= 0 &&
        before.limits[limit] === after.limits?.[limit] &&
        after[value] <= Math.max(before.limits[limit], before[value]) + 1e-8,
    );
  }
  function evaluateRegionChange(e) {
    const improvement = e.blockingAfter.length < e.blockingBefore.length;
    const source = e.sourceEvidence;
    const visualLoss = source?.available
      ? Math.max(0, source.meanErrorDelta) + source.removedBoundaryMean
      : e.fidelityMean || 0;
    const score =
      visualLoss +
      (e.semanticPenalty || 0) +
      (e.warningPenalty || 0) -
      (e.labelReward || 0) -
      (e.shapeReward || 0);
    return {
      ...e,
      visualLoss,
      score,
      admissible:
        !e.manualConflict &&
        e.featurePreserved &&
        e.sourceBudget?.admissible !== false &&
        (improvement ||
          (!!e.advisoryCleanup && e.geometryGain > 0) ||
          e.fidelityImprovement > 0) &&
        (!e.sourceLimits ||
          (source?.available &&
            Math.max(0, source.meanErrorDelta) <= e.sourceLimits.maxMeanLoss &&
            (e.sourceLimits.maxBoundaryMean === undefined ||
              source.removedBoundaryMean <= e.sourceLimits.maxBoundaryMean) &&
            (e.sourceLimits.totalLoss === undefined ||
              e.sourceLimits.totalLoss <= e.sourceLimits.maxTotalLoss))) &&
        (!e.requireResolvedUnion || e.blockingAfter.length === 0),
    };
  }
  const evaluateMerge = evaluateRegionChange;
  // Measured sparse part contrasts, never synthetic anatomical landmarks.
  // Only NEW losses reject optional edits; already uncertain evidence does
  // not become a hard lock on every component of an eye/eyebrow.
  function semanticContrastFailures(e, cm, palette, edit = null) {
    const labs = palette.map((p) => p.l || lab(p.c)),
      failures = [];
    const luminance = (p) =>
      labs[
        edit?.recolor !== false && edit?.pixels.has(p) ? edit.color : cm[p]
      ][0];
    for (const [index, f] of (e?.features || []).entries()) {
      if (
        edit &&
        !f.foreground.some((p) => edit.pixels.has(p)) &&
        !f.background.some((p) => edit.pixels.has(p))
      )
        continue;
      const bg =
          f.background.reduce((s, p) => s + luminance(p), 0) /
          f.background.length,
        sign = Math.sign(f.sourceContrast),
        retained = f.foreground.filter(
          (p) => sign * (luminance(p) - bg) > 4,
        ).length;
      if (retained < f.foreground.length * 0.25) failures.push(index);
    }
    return failures;
  }
  function preservesMeasuredFeatures(r, pixels, color) {
    if (!r.semanticEvidence?.features?.length) return true;
    const edit = { pixels: new Set(pixels), color },
      before = new Set(
        semanticContrastFailures(r.semanticEvidence, r.cm, r.pal, edit),
      );
    // Evaluate the same touched features, first without recoloring.
    const original = semanticContrastFailures(r.semanticEvidence, r.cm, r.pal, {
      ...edit,
      recolor: false,
    });
    return [...before].every((i) => original.includes(i));
  }
  // Private to one synchronous stage. Index immutable evidence, but evaluate
  // the LIVE map on every proposal: earlier accepted edits never go stale.
  function measuredFeatureGuard(r) {
    const features = (r.semanticEvidence?.features || []).map((f) => ({
      ...f,
      foreground: f.foreground.slice(),
      background: f.background.slice(),
    }));
    if (!features.length) return () => true;
    const owners = new Map();
    features.forEach((f, i) => {
      for (const p of [...f.foreground, ...f.background]) {
        if (!owners.has(p)) owners.set(p, new Set());
        owners.get(p).add(i);
      }
    });
    return (pixels, color) => {
      const touched = new Set(),
        relevant = new Set();
      for (const p of pixels)
        if (owners.has(p)) {
          relevant.add(p);
          for (const i of owners.get(p)) touched.add(i);
        }
      if (!touched.size) return true;
      const e = { features: [...touched].map((i) => features[i]) },
        edit = { pixels: relevant, color };
      const before = new Set(
        semanticContrastFailures(e, r.cm, r.pal, { ...edit, recolor: false }),
      );
      return semanticContrastFailures(e, r.cm, r.pal, edit).every((i) =>
        before.has(i),
      );
    };
  }
  // One catchlight policy for early reduction and late production repair.
  // An early incremental graph supplies its current pixel iterator explicitly.
  function isEyeHighlight(r, id, pixels, options = {}) {
    const f = r.a.fields[id];
    if (f.area <= 1 || (f.area * 100) / r.px ** 2 > 30) return false;
    let pupil = 0,
      darker = 0,
      boundary = 0;
    if (!pixels) pixels = r.a.od.subarray(r.a.off[id], r.a.off[id + 1]);
    for (const p of pixels)
      pupil +=
        r.pri?.[p] === 15 || (!options.requirePupil && r.pri?.[p] === 12);
    if (pupil < f.area / 2) return false;
    for (const [n, contact] of f.neighbors) {
      boundary += contact;
      if (r.pal[f.color].l[0] - r.pal[r.a.fields[n].color].l[0] >= 12)
        darker += contact;
    }
    return boundary > 0 && darker >= boundary * 0.75;
  }
  function featureInstances(r) {
    const { W, H, pri } = r,
      seen = new Uint8Array(W * H),
      features = [];
    const family = (t) => ([7, 12, 15].includes(t) ? 100 : t >= 3 ? t : 0);
    const adjacent = (p) =>
      [p % W ? p - 1 : -1, p % W < W - 1 ? p + 1 : -1, p - W, p + W].filter(
        (q) => q >= 0 && q < W * H,
      );
    for (let seed = 0; seed < seen.length; seed++) {
      const kind = family(pri?.[seed]);
      if (!kind || seen[seed]) continue;
      const pixels = [seed],
        components = new Map();
      seen[seed] = 1;
      for (let j = 0; j < pixels.length; j++) {
        const p = pixels[j],
          tag = pri[p];
        if (!components.has(tag)) components.set(tag, new Map());
        const fields = components.get(tag),
          id = r.a.id[p];
        fields.set(id, (fields.get(id) || 0) + 1);
        for (const q of adjacent(p))
          if (!seen[q] && family(pri[q]) === kind) {
            seen[q] = 1;
            pixels.push(q);
          }
      }
      // A solitary detector fleck is not evidence of a complete anatomical part.
      const supported =
        pixels.length >= Math.max(4, Math.ceil(2.75 * (r.px / 10) ** 2));
      const parts = [...components].map(([tag, fields]) => {
        const [id] = [...fields].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
        const candidates = pixels.filter(
          (p) => pri[p] === tag && r.a.id[p] === id,
        );
        const anchor = candidates.reduce(
          (best, p) => (r.a.D[p] > r.a.D[best] ? p : best),
          candidates[0],
        );
        return { tag, seed: anchor, color: r.a.fields[id].color };
      });
      features.push({
        id: features.length + 1,
        kind,
        supported,
        parts,
        pixels,
      });
    }
    return features;
  }
  function preservesFeature(r, source, color, features) {
    const next = (p) => (r.a.id[p] === source ? color : r.cm[p]);
    for (const feature of features) {
      // Only a part whose live anchor belongs to source can veto this edit.
      // Each anchor was selected from feature.pixels. Testing all those pixels
      // for every tiny source is redundant; the per-part check below is exact
      // even after incremental absorption changes the anchor's component id.
      if (!feature.supported) continue;
      for (const part of feature.parts) {
        if (r.a.id[part.seed] !== source) continue;
        const originalColor = r.cm[part.seed];
        const remains = feature.pixels.filter(
          (p) =>
            r.pri[p] === part.tag &&
            r.a.id[p] !== source &&
            Math.sqrt(delta2(r.pal[r.cm[p]].l, r.pal[originalColor].l)) <= 12,
        ).length;
        if (remains >= Math.max(2, 0.25 * r.a.fields[source].area)) continue;
        const others = feature.parts.filter((v) => v.tag !== part.tag);
        if (others.length) {
          if (
            others.some(
              (v) => r.cm[v.seed] !== originalColor && next(v.seed) === color,
            )
          )
            return false;
        } else {
          const inside = new Set(feature.pixels.map((p) => r.a.id[p]));
          const exterior = [...r.a.fields[source].neighbors.keys()].filter(
            (id) => !inside.has(id),
          );
          if (
            exterior.some((id) => r.a.fields[id].color === color) &&
            remains === 0 &&
            Math.sqrt(delta2(r.pal[originalColor].l, r.pal[color].l)) > 4
          )
            return false;
        }
      }
    }
    return true;
  }
  function difficultyPreset(level = 3) {
    level = Number(level);
    if (!Number.isInteger(level) || level < 1 || level > 5)
      throw Error("Poziom trudności musi wynosić od 1 do 5.");
    const [label, factor] = [
      ["Bardzo łatwy", 0.6],
      ["Łatwy", 0.8],
      ["Standardowy", 1],
      ["Trudny", 1.25],
      ["Ekspercki", 1.5],
    ][level - 1];
    return { level, label, factor };
  }
  // Product calibration, not paintability minima. Area is physical; source
  // limits only tighten the existing shared account, never reset or relax it.
  function difficultyDetailPolicy(level) {
    level = difficultyPreset(level).level;
    const [areaMm2, maxMeanLoss, maxBoundaryMean, changedFraction] = [
      [180, 3, 8, 0.06],
      [120, 2.5, 7, 0.04],
      [80, 2, 6, 0.025],
      [35, 1, 4, 0.01],
      [0, 0, 0, 0],
    ][level - 1];
    return { level, areaMm2, maxMeanLoss, maxBoundaryMean, changedFraction };
  }
  function simplifyVisualDetail(cm, W, H, pal, opts) {
    if (opts.difficulty === undefined || opts.difficultyCleanup === false)
      return null;
    const policy = difficultyDetailPolicy(opts.difficulty);
    if (!policy.areaMm2 || !opts.glyphFootprint || !opts.sourceLabs)
      return { policy, merged: 0, changedPixels: 0 };
    const result = reduce(cm, W, H, pal, {
      ...opts,
      visualDetailLevel: policy.level,
      textureMode: true,
      regionAwareReduction: true,
      regionObjective: true,
      budgetOnly: false,
      minAreaMm2: undefined,
      fieldsPerDm2: undefined,
      minFacetPixels: 0,
      maxFacets: W * H + 1,
    });
    return { policy, ...result, changedPixels: result.earlyThinPixels };
  }
  function sceneFieldBudget(W, H, opts, L) {
    if (!["auto", "custom"].includes(opts.fieldBudgetMode)) return null;
    const areaDm2 = (W * H) / (opts.px * opts.px * 100);
    if (!Number.isFinite(areaDm2) || areaDm2 <= 0)
      throw Error("Nieprawidłowy rozmiar płótna.");
    if (opts.fieldBudgetMode === "custom") {
      const limit = Number(opts.fieldBudgetLimit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 10000)
        throw Error("Własny limit musi wynosić od 1 do 10000 pól.");
      return { mode: "custom", limit, areaDm2 };
    }
    // Average blocks at about 5 mm: texture noise must not inflate the budget.
    const step = Math.max(4, Math.round(opts.px * 0.5)),
      bw = Math.ceil(W / step),
      bh = Math.ceil(H / step),
      means = new Float64Array(bw * bh * 3),
      counts = new Uint32Array(bw * bh);
    let important = 0;
    for (let p = 0; p < W * H; p++) {
      const b =
        Math.floor((p % W) / step) + Math.floor(Math.floor(p / W) / step) * bw;
      counts[b]++;
      for (let c = 0; c < 3; c++) means[b * 3 + c] += L[p * 3 + c];
      if (opts.pri?.[p] >= 3) important++;
    }
    for (let b = 0; b < counts.length; b++)
      for (let c = 0; c < 3; c++) means[b * 3 + c] /= counts[b];
    let edges = 0,
      total = 0;
    for (let b = 0; b < counts.length; b++)
      for (const q of [
        b % bw < bw - 1 ? b + 1 : -1,
        b + bw < counts.length ? b + bw : -1,
      ])
        if (q >= 0) {
          edges += Math.min(
            1,
            Math.sqrt(
              delta2(
                means.subarray(b * 3, b * 3 + 3),
                means.subarray(q * 3, q * 3 + 3),
              ),
            ) / 20,
          );
          total++;
        }
    const structure = edges / Math.max(1, total),
      subjects =
        Math.max(0, opts.sceneFaces || 0) + Math.max(0, opts.sceneAnimals || 0),
      detailFraction = important / (W * H);
    const density =
      60 +
      18 * structure +
      Math.min(16, Math.max(0, subjects - 1) * 4) +
      Math.min(10, detailFraction * 50);
    const difficulty = difficultyPreset(opts.difficulty),
      baseLimit = clamp(Math.round((areaDm2 * density) / 50) * 50, 200, 6000);
    return {
      mode: "auto",
      limit: clamp(
        Math.round((baseLimit * difficulty.factor) / 50) * 50,
        200,
        9000,
      ),
      baseLimit,
      difficulty: difficulty.level,
      difficultyFactor: difficulty.factor,
      areaDm2,
      density,
      structure,
      subjects,
      detailFraction,
      version: 2,
    };
  }
  // Count alone must not reject an otherwise validated automatic result.
  // This plans metadata only; callers must first complete production QA.
  function expertFieldBudget(budget, actual) {
    if (!budget || budget.mode !== "auto" || actual <= budget.limit)
      return null;
    if (!Number.isInteger(actual) || actual < 1 || actual > 10000000)
      throw Error("Nieprawidłowa liczba pól.");
    const previous = difficultyPreset(budget.difficulty),
      baseLimit = budget.baseLimit ?? budget.limit / previous.factor;
    if (!Number.isFinite(baseLimit) || baseLimit <= 0)
      throw Error("Nieprawidłowy limit pól.");
    const expertLimit = clamp(
        Math.round((baseLimit * 1.5) / 50) * 50,
        200,
        9000,
      ),
      limit = Math.max(expertLimit, Math.ceil(actual / 50) * 50);
    return {
      ...budget,
      baseLimit,
      limit,
      actual,
      exceeded: false,
      difficulty: 5,
      difficultyFactor: 1.5,
      version: 2,
      adjustment: {
        requestedDifficulty:
          budget.adjustment?.requestedDifficulty ?? previous.level,
        requestedLimit: budget.adjustment?.requestedLimit ?? budget.limit,
        expertLimit,
        extraAllowance: limit > expertLimit,
        reason: "preserveValidatedImage",
      },
    };
  }
  function reduce(cm, W, H, palette, opts) {
    if (opts.minAreaMm2 !== undefined || opts.fieldsPerDm2 !== undefined)
      return reduceGeometry(cm, W, H, palette, opts);
    const physical =
      opts.minAreaMm2 !== undefined || opts.fieldsPerDm2 !== undefined
        ? physicalBudget(W, H, opts)
        : null;
    const visualPolicy =
        opts.visualDetailLevel === undefined
          ? null
          : difficultyDetailPolicy(opts.visualDetailLevel),
      textureMode = opts.textureMode === true,
      pri = opts.pri,
      measuredPreservation = measuredFeatureGuard({
        cm,
        pal: palette,
        semanticEvidence: opts.semanticEvidence,
      }),
      protect = opts.protect,
      px = opts.px || 16,
      pixelMode =
        (physical?.minAreaPixels !== null && !!physical) ||
        Number.isFinite(opts.minFacetPixels),
      minArea =
        physical?.minAreaPixels ??
        (pixelMode
          ? opts.minFacetPixels
          : [4, 2.5, 1.5, 0.9, 0.5][clamp(opts.detail || 3, 1, 5) - 1] *
            px *
            px),
      max = physical?.targetFacets ?? (opts.maxFacets || 1500),
      width = ((opts.brushMm || 1) * px) / 10;
    let merged = 0,
      conflicts = 0,
      earlyThinMerges = 0,
      earlyThinPixels = 0,
      earlyThinCandidates = 0,
      budgetPixels = 0,
      budgetLoss = 0,
      bridgeChecks = 0,
      bridgeRejected = 0,
      bridgeSkipped = 0,
      bridgeScannedPixels = 0,
      bridgeMeasuredPixels = 0,
      bridgeCacheHits = 0,
      glyphChecks = 0,
      groupGlyphChecks = 0,
      groupGlyphProofs = 0;
    const textureChecks = textureMode
      ? {
          neighbors: 0,
          instanceRejected: 0,
          shapeRejected: 0,
          sourceRejected: 0,
          evaluated: 0,
          meanLossMin: null,
          boundaryMeanMin: null,
        }
      : null;
    const footprint =
        opts.regionObjective === false && !opts.budgetOnly
          ? null
          : opts.glyphFootprint,
      footprints = opts.budgetOnly ? opts.glyphFootprintsByColor : null;
    const ledger =
      opts.sharedSourceBudget === false || !(opts.sourceLabs || opts.sourceRGB)
        ? null
        : sourceLedger({
            cm,
            pal: palette,
            originalCM: opts.originalCM,
            sourceLabs: opts.sourceLabs,
            sourceRGB: opts.sourceRGB,
            pri,
          });
    if (
      footprint &&
      ![footprint.width, footprint.height].every(
        (v) => Number.isInteger(v) && v >= 1 && v <= 1024,
      )
    )
      throw Error("Invalid glyph footprint");
    if (
      footprints &&
      (footprints.length !== palette.length ||
        !footprints.every((b) =>
          [b?.width, b?.height].every(
            (v) => Number.isInteger(v) && v >= 1 && v <= 1024,
          ),
        ))
    )
      throw Error("Invalid paint glyph footprints");
    // Incremental region graph: every merge immediately repairs neighbor contacts.
    // Pixel linked lists avoid per-region JS pixel arrays and full-image rebuilds per edit.
    for (let pass = 0; pass < 3; pass++) {
      const a = facets(cm, W, H, pri),
        next = new Int32Array(cm.length).fill(-1),
        nodes = a.fields,
        heap = [],
        bridgeCache = new Map();
      const semanticState = { a, cm, W, H, pri, px, pal: palette },
        features = featureInstances(semanticState);
      const texturePixels = textureMode ? new Int32Array(cm.length) : null;
      if (texturePixels)
        for (const feature of features)
          if (feature.kind === 3 && feature.supported)
            for (const p of feature.pixels) texturePixels[p] = feature.id;
      const textureOwner = (f) => {
        if (
          !texturePixels ||
          (visualPolicy
            ? f.priority === 1 || f.priority >= 4
            : f.priority !== 3)
        )
          return 0;
        if (f.textureVersion === f.version) return f.textureOwner;
        const tag = pri?.[f.head] || 0;
        let owner =
          visualPolicy && tag !== 3 ? -(tag + 1) : texturePixels[f.head];
        for (let p = f.head; owner && p >= 0; p = next[p])
          if (
            visualPolicy && tag !== 3
              ? (pri?.[p] || 0) !== tag
              : texturePixels[p] !== owner
          )
            owner = 0;
        f.textureVersion = f.version;
        return (f.textureOwner = owner);
      };
      let count = a.n,
        changed = 0;
      // Positive evidence only: a complete integer rectangle contains the
      // measured widest glyph + margin. Failure is unknown, never a blocker.
      // Existing recipient pixels only grow, so a true certificate survives.
      const glyphFitsUnion = (f, extra = null, paintSpecific = false) => {
        const box =
          (paintSpecific && footprints?.[f.color]) ||
          footprint ||
          footprints?.[f.color];
        if (!box) return false;
        const extras = Array.isArray(extra) ? extra : extra ? [extra] : [],
          members =
            extras.length > 1
              ? new Set([f.id, ...extras.map((v) => v.id)])
              : null,
          [x0, y0, x1, y1] = extras.reduce(
            (box, n) =>
              box.map((v, k) =>
                k < 2 ? Math.min(v, n.bbox[k]) : Math.max(v, n.bbox[k]),
              ),
            f.bbox,
          ),
          seeds = [
            a.pos[f.id],
            f.glyphSeed,
            ...extras.map((n) => a.pos[n.id]),
            ...(members
              ? extras.map(
                  (n) =>
                    Math.floor((n.bbox[1] + n.bbox[3]) / 2) * W +
                    Math.floor((n.bbox[0] + n.bbox[2]) / 2),
                )
              : []),
            Math.floor((y0 + y1) / 2) * W + Math.floor((x0 + x1) / 2),
          ].filter(Number.isInteger);
        for (const [w, h] of [
          [box.width, box.height],
          [box.height, box.width],
        ]) {
          if (w > x1 - x0 + 1 || h > y1 - y0 + 1) continue;
          for (const seed of seeds)
            for (const dx of [0, 1])
              for (const dy of [0, 1]) {
                const x = Math.floor((seed % W) + 0.5 - w / 2) + dx,
                  y = Math.floor(Math.floor(seed / W) + 0.5 - h / 2) + dy;
                if (x < x0 || y < y0 || x + w - 1 > x1 || y + h - 1 > y1)
                  continue;
                let fits = true;
                for (let yy = y; yy < y + h && fits; yy++)
                  for (let xx = x; xx < x + w; xx++) {
                    const id = a.id[yy * W + xx];
                    if (
                      members
                        ? !members.has(id)
                        : id !== f.id && id !== extras[0]?.id
                    ) {
                      fits = false;
                      break;
                    }
                  }
                if (fits) return true;
              }
        }
        return false;
      };
      const certifyGlyph = (f) => {
        if (
          (!footprint && !footprints) ||
          f.glyphKnown ||
          f.glyphVersion === f.version
        )
          return;
        f.glyphVersion = f.version;
        glyphChecks++;
        f.glyphKnown = glyphFitsUnion(f);
        f.paintGlyphKnown = footprints ? glyphFitsUnion(f, null, true) : false;
      };
      const compare = (a, b) => a.rank - b.rank || a.area - b.area;
      const push = (f) => {
        certifyGlyph(f);
        const nearest = opts.budgetOnly
          ? Math.min(
              100,
              ...[...f.neighbors.keys()].map((id) =>
                Math.sqrt(
                  delta2(palette[f.color].l, palette[nodes[id].color].l),
                ),
              ),
            )
          : 0;
        const entry = {
          id: f.id,
          rank: !opts.budgetOnly
            ? 0
            : f.glyphKnown
              ? 2
              : f.paintGlyphKnown
                ? 1
                : footprint || footprints
                  ? 0
                  : 2,
          area: opts.budgetOnly
            ? f.area * (0.25 + nearest) * (1 + f.priority / 2)
            : f.area,
          version: f.version,
        };
        heap.push(entry);
        let i = heap.length - 1;
        while (i) {
          const p = (i - 1) >> 1;
          if (compare(heap[p], entry) <= 0) break;
          heap[i] = heap[p];
          i = p;
        }
        heap[i] = entry;
      };
      const pop = () => {
        const first = heap[0],
          last = heap.pop();
        if (heap.length) {
          let i = 0;
          while (i * 2 + 1 < heap.length) {
            let child = i * 2 + 1;
            if (
              child + 1 < heap.length &&
              compare(heap[child + 1], heap[child]) < 0
            )
              child++;
            if (compare(heap[child], last) >= 0) break;
            heap[i] = heap[child];
            i = child;
          }
          heap[i] = last;
        }
        return first;
      };
      for (const f of nodes) {
        f.active = true;
        f.version = 0;
        f.radius = a.best[f.id];
        f.head = a.od[a.off[f.id]];
        f.tail = a.od[a.off[f.id + 1] - 1];
        f.locked = false;
        for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++) {
          const pixel = a.od[q];
          if (protect?.[pixel]) f.locked = true;
          if (q + 1 < a.off[f.id + 1]) next[pixel] = a.od[q + 1];
        }
        push(f);
      }
      function absorb(source, target) {
        const contact = source.neighbors.get(target.id) || 0;
        for (let p = source.head; p >= 0; p = next[p]) {
          cm[p] = target.color;
          a.id[p] = target.id;
        }
        next[target.tail] = source.head;
        target.tail = source.tail;
        target.area += source.area;
        // A proof for a different paint number cannot be inherited blindly.
        if (footprint || !footprints) target.glyphKnown ||= source.glyphKnown;
        target.glyphSeed = source.glyphSeed ?? a.pos[source.id];
        // An old maximum is not the radius of the union. In area-only mode
        // no radius is consumed; otherwise measure lazily before its next use.
        target.radius = null;
        target.bbox = [
          Math.min(target.bbox[0], source.bbox[0]),
          Math.min(target.bbox[1], source.bbox[1]),
          Math.max(target.bbox[2], source.bbox[2]),
          Math.max(target.bbox[3], source.bbox[3]),
        ];
        target.perimeter += source.perimeter - 2 * contact;
        target.compactness =
          (4 * Math.PI * target.area) / target.perimeter ** 2;
        target.priority = Math.max(target.priority, source.priority);
        target.locked = target.locked || source.locked;
        target.neighbors.delete(source.id);
        for (const [nid, length] of source.neighbors) {
          if (nid === target.id) continue;
          const neighbor = nodes[nid];
          if (!neighbor.active) continue;
          neighbor.neighbors.delete(source.id);
          neighbor.neighbors.set(
            target.id,
            (neighbor.neighbors.get(target.id) || 0) + length,
          );
          target.neighbors.set(nid, (target.neighbors.get(nid) || 0) + length);
          neighbor.version++;
          push(neighbor);
        }
        source.active = false;
        source.neighbors.clear();
        target.version++;
        push(target);
        count--;
        merged++;
        changed++;
      }
      function refreshRadius(f) {
        if (f.radius !== null) return;
        const [x0, y0, x1, y1] = f.bbox,
          w = x1 - x0 + 1,
          h = y1 - y0 + 1;
        const local = new Int32Array(w * h).fill(-1);
        for (let p = f.head; p >= 0; p = next[p])
          local[(Math.floor(p / W) - y0) * w + (p % W) - x0] = f.id;
        const distances = distanceGrid(local, w, h);
        f.radius = 0;
        for (let p = f.head; p >= 0; p = next[p]) {
          const d = distances[(Math.floor(p / W) - y0) * w + (p % W) - x0];
          if (d > f.radius) f.radius = d;
        }
      }
      // Experimental budget guard: only joins of separate substantial recipients.
      // Bound diagnostic work; a skipped check is not reported as proof of safety.
      function createsNarrowBridge(f, n) {
        const minimum = Math.ceil(
          Math.max(6.45, 4 * (opts.brushMm || 1) ** 2) * (px / 10) ** 2,
        );
        const recipients = [...f.neighbors.keys()]
          .map((id) => nodes[id])
          .filter((v) => v.active && v.color === n.color);
        if (recipients.filter((v) => v.area >= minimum).length < 2)
          return false;
        const group = [f, ...recipients],
          x0 = Math.min(...group.map((v) => v.bbox[0])) - 1,
          y0 = Math.min(...group.map((v) => v.bbox[1])) - 1,
          w = Math.max(...group.map((v) => v.bbox[2])) - x0 + 2,
          h = Math.max(...group.map((v) => v.bbox[3])) - y0 + 2;
        if (w * h > 200000 || bridgeScannedPixels + w * h > cm.length * 2) {
          bridgeSkipped++;
          return false;
        }
        bridgeChecks++;
        bridgeScannedPixels += w * h;
        // Include every participating shape/version, not just the chosen neighbor.
        // Keep the logical scan budget unchanged so caching cannot alter decisions.
        const key =
          f.id + ":" + group.map((v) => v.id + "/" + v.version).join(",");
        if (opts.bridgeGuardReference !== true && bridgeCache.has(key)) {
          bridgeCacheHits++;
          const result = bridgeCache.get(key);
          if (result) bridgeRejected++;
          return result;
        }
        bridgeMeasuredPixels += w * h;
        const mask = new Uint8Array(w * h);
        const fill = (v) => {
          for (let p = v.head; p >= 0; p = next[p])
            mask[(Math.floor(p / W) - y0) * w + (p % W) - x0] = 1;
        };
        for (const v of recipients) fill(v);
        const cores = () => {
          const a = facets(mask, w, h),
            counts =
              opts.bridgeGuardReference === true
                ? (() => {
                    const q = quality(a, [], px, opts.brushMm || 1);
                    return q.widthMetricReliable
                      ? q.fields.map((f) => f.substantialBrushCores)
                      : null;
                  })()
                : sampledNarrowNeckMetrics(a, px, opts.brushMm || 1);
          if (!counts) return null;
          return Math.max(
            0,
            ...a.fields.filter((v) => v.color === 1).map((v) => counts[v.id]),
          );
        };
        const before = cores();
        fill(f);
        const after = cores();
        if (before === null || after === null) {
          bridgeSkipped++;
          return false;
        }
        const result = after > 1 && after > before;
        bridgeCache.set(key, result);
        if (result) bridgeRejected++;
        return result;
      }
      const labelRadius =
        ((6 / 72) *
          2.54 *
          px *
          Math.hypot(String(palette.length).length * 0.7, 1)) /
          2 +
        (0.15 * px) / 10;
      while (heap.length) {
        const entry = pop(),
          f = nodes[entry.id];
        if (!f.active || entry.version !== f.version) continue;
        if (textureMode && !textureOwner(f)) continue;
        if (opts.budgetOnly && count <= max) break;
        if (!pixelMode) refreshRadius(f);
        const threshold = pixelMode
            ? minArea
            : minArea *
              (f.priority >= 8
                ? 0.03
                : f.priority >= 3
                  ? 0.12
                  : f.priority === 1
                    ? opts.faceDetails
                      ? 0.6
                      : 1.4
                    : 1),
          small =
            f.area < threshold ||
            (!pixelMode && f.radius < Math.max(width / 2, labelRadius));
        // Width is a candidate hint, never an unconditional physical minimum.
        // Only low-contrast strands may take this early path; texture mode
        // additionally requires the same supported instance and a glyph proof.
        // Palette centroid distance is not source boundary strength: texture
        // proposals use measured positive source loss and removed edge contrast.
        // Exact rotated glyph QA remains in consolidation and production repair.
        const advisory = !small && count <= max;
        if (advisory) {
          if (
            !pixelMode ||
            opts.regionAwareReduction !== true ||
            !opts.sourceLabs ||
            (textureMode ? !visualPolicy && f.glyphKnown : f.priority >= 3) ||
            f.locked ||
            f.area >
              (textureMode
                ? (visualPolicy?.areaMm2 ?? opts.textureAreaMm2 ?? 12) *
                  (px / 10) ** 2
                : Math.max(64, minArea * 32)) ||
            earlyThinPixels + f.area >
              cm.length * (visualPolicy?.changedFraction ?? 0.005)
          )
            continue;
          if (!textureMode) {
            refreshRadius(f);
            const font = ((opts.minFontPt || 4.5) / 72) * 2.54 * px;
            if (f.radius >= font * 0.25 + (0.15 * px) / 10) continue;
          }
          earlyThinCandidates++;
        }
        if (f.locked) {
          conflicts++;
          continue;
        }
        let target = null,
          targetProposal = null,
          targetLoss = 0,
          targetGlyphRank = -1,
          best = -Infinity;
        // Recoloring f already coalesces ALL adjacent recipients of the chosen
        // paint. Certify that actual union, not an arbitrary pair. Restrict new
        // proposals to ordinary sources and groups of at most three fields;
        // a failed rectangle search is unknown, never a deletion rule.
        const groupProofs = new Map();
        const targetFits = (n, paintSpecific = false) => {
          const legacy = () =>
            n.glyphKnown || glyphFitsUnion(n, f, paintSpecific);
          if (legacy()) return true;
          if (
            opts.groupGlyphObjective === false ||
            f.priority >= 3 ||
            f.glyphKnown ||
            (!footprint && !footprints)
          )
            return false;
          const key = n.color + ":" + Number(paintSpecific);
          if (groupProofs.has(key)) return groupProofs.get(key);
          const recipients = [...f.neighbors.keys()]
            .map((id) => nodes[id])
            .filter((v) => v.active && v.color === n.color);
          if (
            recipients.length !== 2 ||
            recipients.some((v) => v.priority >= 3)
          )
            return false;
          const area = f.area + recipients.reduce((s, v) => s + v.area, 0),
            perimeter =
              f.perimeter +
              recipients.reduce(
                (s, v) => s + v.perimeter - 2 * f.neighbors.get(v.id),
                0,
              ),
            compact = (4 * Math.PI * area) / (perimeter * perimeter);
          // A tiny label box in a bridge cannot justify two long thin lobes.
          // Require relative compactness, not an absolute width minimum.
          if (
            compact + 1e-12 <
            Math.max(...recipients.map((v) => v.compactness))
          )
            return false;
          groupGlyphChecks++;
          const fits =
            recipients.some((v) => v.glyphKnown) ||
            glyphFitsUnion(
              n,
              [f, ...recipients.filter((v) => v.id !== n.id)],
              paintSpecific,
            );
          if (fits) groupGlyphProofs++;
          groupProofs.set(key, fits);
          return fits;
        };
        const highlight = isEyeHighlight(
          semanticState,
          f.id,
          (function* () {
            for (let p = f.head; p >= 0; p = next[p]) yield p;
          })(),
          { requirePupil: true },
        );
        for (const [nid, contact] of f.neighbors) {
          const n = nodes[nid];
          if (!n.active) continue;
          const color = Math.sqrt(
            delta2(palette[f.color].l, palette[n.color].l),
          );
          // Reject obviously unsuitable optional targets before scanning feature
          // anchors or component pixels; those checks can dominate runtime.
          if (textureChecks && advisory) {
            textureChecks.neighbors++;
            if (textureOwner(n) !== textureOwner(f))
              textureChecks.instanceRejected++;
          }
          if (
            advisory &&
            (textureMode
              ? textureOwner(n) !== textureOwner(f)
              : color > 6 || n.priority >= 3)
          )
            continue;
          if (
            opts.semanticScanReference !== true &&
            opts.budgetOnly &&
            (!opts.sourceLabs ||
              color > (f.priority >= 3 ? 12 : 24) ||
              budgetPixels + f.area > cm.length * 0.2)
          )
            continue;
          const targetHighlight = isEyeHighlight(
            semanticState,
            n.id,
            (function* () {
              for (let p = n.head; p >= 0; p = next[p]) yield p;
            })(),
            { requirePupil: true },
          );
          if (
            n.locked ||
            (highlight &&
              palette[f.color].l[0] - palette[n.color].l[0] >= 12) ||
            (targetHighlight &&
              palette[n.color].l[0] - palette[f.color].l[0] >= 12) ||
            ((opts.semanticScanReference === true || f.priority >= 3) &&
              !preservesFeature(semanticState, f.id, n.color, features))
          )
            continue;
          if (
            !measuredPreservation(
              (function* () {
                for (let p = f.head; p >= 0; p = next[p]) yield p;
              })(),
              n.color,
            )
          )
            continue;
          // An ordinary neighbor may share the paint of a nearby eye detail.
          // Do not bridge them and erase the semantic boundary indirectly.
          if (pri || protect) {
            let safe = true;
            for (let p = f.head; p >= 0 && safe; p = next[p]) {
              const x = p % W;
              for (const q of [
                x ? p - 1 : -1,
                x < W - 1 ? p + 1 : -1,
                p >= W ? p - W : -1,
                p + W < cm.length ? p + W : -1,
              ])
                if (
                  q >= 0 &&
                  nodes[a.id[q]].locked &&
                  cm[q] !== cm[p] &&
                  cm[q] === n.color
                ) {
                  safe = false;
                  break;
                }
            }
            if (!safe) continue;
          }

          const perimeter = f.perimeter + n.perimeter - 2 * contact,
            compact =
              (4 * Math.PI * (f.area + n.area)) / (perimeter * perimeter),
            legacyScore =
              contact / (1 + (color * (f.priority >= 3 ? 2 : 1)) / 10) +
              compact * 2;
          let score = legacyScore;
          let lossForTarget = 0,
            glyphRank = 0;
          const proposal = ledger?.preview(
            (function* () {
              for (let p = f.head; p >= 0; p = next[p]) yield p;
            })(),
            n.color,
          );
          if (proposal && !proposal.admissible) continue;
          if (
            !opts.budgetOnly &&
            !advisory &&
            opts.regionObjective !== false &&
            opts.sourceLabs
          ) {
            let loss = 0,
              boundary = 0,
              edges = 0;
            for (let p = f.head; p >= 0; p = next[p]) {
              const v = opts.sourceLabs.subarray(p * 3, p * 3 + 3);
              loss +=
                Math.sqrt(delta2(v, palette[n.color].l)) -
                Math.sqrt(delta2(v, palette[f.color].l));
              const x = p % W;
              for (const q of [
                x ? p - 1 : -1,
                x < W - 1 ? p + 1 : -1,
                p - W,
                p + W,
              ])
                if (q >= 0 && q < cm.length && a.id[q] === n.id) {
                  boundary += Math.sqrt(
                    delta2(v, opts.sourceLabs.subarray(q * 3, q * 3 + 3)),
                  );
                  edges++;
                }
            }
            const unionFits = footprint && targetFits(n),
              decision = evaluateRegionChange({
                manualConflict: false,
                featurePreserved: true,
                blockingBefore: ["smallField"],
                blockingAfter: [],
                sourceBudget: proposal,
                sourceEvidence: {
                  available: true,
                  meanErrorDelta: loss / f.area,
                  removedBoundaryMean: boundary / Math.max(1, edges),
                },
                geometryGain: contact,
                shapeReward: compact * 2,
                // Prefer a proven numberable union for ordinary small fields,
                // but only within one extra source/boundary score unit.
                // This is a bounded tradeoff, not a veto on unproven geometry
                // and not permission to erase measured semantic features.
                labelReward: unionFits
                  ? !f.glyphKnown &&
                    f.priority < 3 &&
                    opts.baseGlyphPriority !== false
                    ? 2
                    : 1
                  : 0,
              });
            if (!decision.admissible) continue;
            score = -decision.score + contact / f.perimeter;
          }
          if (opts.budgetOnly) {
            if (
              !opts.sourceLabs ||
              color > (f.priority >= 3 ? 12 : 24) ||
              budgetPixels + f.area > cm.length * 0.2
            )
              continue;
            const L = opts.sourceLabs;
            let loss = 0,
              boundary = 0,
              edges = 0;
            for (let p = f.head; p >= 0; p = next[p]) {
              const v = L.subarray(p * 3, p * 3 + 3),
                after = Math.sqrt(delta2(v, palette[n.color].l));
              loss += Math.max(
                0,
                after - Math.sqrt(delta2(v, palette[f.color].l)),
                after -
                  Math.sqrt(delta2(v, palette[(opts.originalCM || cm)[p]].l)),
              );
              const x = p % W;
              for (const q of [
                x ? p - 1 : -1,
                x < W - 1 ? p + 1 : -1,
                p - W,
                p + W,
              ])
                if (q >= 0 && q < cm.length && a.id[q] === n.id) {
                  boundary += Math.sqrt(
                    delta2(v, L.subarray(q * 3, q * 3 + 3)),
                  );
                  edges++;
                }
            }
            const visualLoss = loss / f.area + boundary / Math.max(1, edges),
              decision = evaluateRegionChange({
                manualConflict: false,
                featurePreserved: true,
                blockingBefore: [],
                blockingAfter: [],
                advisoryCleanup: true,
                geometryGain: contact,
                shapeReward: compact * 2,
                labelReward:
                  (footprint || footprints) &&
                  !f.glyphKnown &&
                  (n.glyphKnown ||
                    (footprints && f.priority < 3 && targetFits(n, true)))
                    ? 1
                    : 0,
                semanticPenalty: (visualLoss * f.priority) / 3,
                sourceEvidence: {
                  available: true,
                  meanErrorDelta: loss / f.area,
                  removedBoundaryMean: boundary / Math.max(1, edges),
                },
                sourceLimits: {
                  maxMeanLoss: f.priority >= 3 ? 3 : 8,
                  totalLoss: budgetLoss + loss,
                  maxTotalLoss: cm.length * 0.8,
                },
              });
            if (!decision.admissible) continue;
            if (footprints && !f.glyphKnown && f.priority < 3)
              glyphRank = targetFits(n) ? 2 : targetFits(n, true) ? 1 : 0;

            score = -decision.score + contact / f.perimeter;
            lossForTarget = loss;
          }
          if (advisory) {
            let advisoryCompactness = compact;
            if (
              [...f.neighbors.keys()].some(
                (id) =>
                  nodes[id].active &&
                  nodes[id].color === n.color &&
                  (textureMode
                    ? textureOwner(nodes[id]) !== textureOwner(f)
                    : nodes[id].priority >= 3),
              )
            )
              continue;
            if (textureMode) {
              const recipients = [...f.neighbors.keys()]
                  .map((id) => nodes[id])
                  .filter((v) => v.active && v.color === n.color),
                group = [f, ...recipients],
                area = group.reduce((sum, v) => sum + v.area, 0),
                perimeter =
                  group.reduce((sum, v) => sum + v.perimeter, 0) -
                  2 *
                    recipients.reduce(
                      (sum, v) => sum + f.neighbors.get(v.id),
                      0,
                    ),
                compactness = (4 * Math.PI * area) / (perimeter * perimeter);
              advisoryCompactness = compactness;
              if (
                // Do not create a new connection between separate recipients.
                // An island may slightly reduce its recipient's isoperimetric
                // compactness while removing a whole unreadable field; that
                // ratio alone is not evidence of worse paintability.
                recipients.length !== 1 ||
                !(
                  recipients.some((v) => v.glyphKnown) ||
                  glyphFitsUnion(n, [
                    f,
                    ...recipients.filter((v) => v.id !== n.id),
                  ])
                )
              ) {
                textureChecks.shapeRejected++;
                continue;
              }
            }
            const L = opts.sourceLabs;
            let loss = 0,
              boundary = 0,
              edges = 0;
            for (let p = f.head; p >= 0; p = next[p]) {
              const source = L.subarray(p * 3, p * 3 + 3);
              // No cancellation by improvements; compare to original quantization too.
              const after = Math.sqrt(delta2(source, palette[n.color].l));
              loss += Math.max(
                0,
                after - Math.sqrt(delta2(source, palette[f.color].l)),
                after -
                  Math.sqrt(
                    delta2(source, palette[(opts.originalCM || cm)[p]].l),
                  ),
              );
              const x = p % W;
              for (const q of [
                x ? p - 1 : -1,
                x < W - 1 ? p + 1 : -1,
                p - W,
                p + W,
              ])
                if (
                  q >= 0 &&
                  q < cm.length &&
                  (textureMode ? cm[q] === n.color : a.id[q] === n.id)
                ) {
                  boundary += Math.sqrt(
                    delta2(source, L.subarray(q * 3, q * 3 + 3)),
                  );
                  edges++;
                }
            }
            if (!edges) continue;
            if (textureChecks) {
              textureChecks.evaluated++;
              textureChecks.meanLossMin = Math.min(
                textureChecks.meanLossMin ?? Infinity,
                loss / f.area,
              );
              textureChecks.boundaryMeanMin = Math.min(
                textureChecks.boundaryMeanMin ?? Infinity,
                boundary / edges,
              );
              if (
                loss / f.area > (visualPolicy?.maxMeanLoss ?? 3) ||
                boundary / edges > (visualPolicy?.maxBoundaryMean ?? 5)
              )
                textureChecks.sourceRejected++;
            }
            const decision = evaluateRegionChange({
              manualConflict: false,
              featurePreserved: true,
              blockingBefore: [],
              blockingAfter: [],
              advisoryCleanup: true,
              geometryGain: contact,
              shapeReward: advisoryCompactness * 2,
              sourceEvidence: {
                available: true,
                meanErrorDelta: loss / f.area,
                removedBoundaryMean: boundary / edges,
              },
              // Same local loss cap as semantic budget edits, with a stricter
              // measured edge cap and the shared cumulative source account.
              sourceLimits: {
                maxMeanLoss: visualPolicy?.maxMeanLoss ?? (textureMode ? 3 : 1),
                maxBoundaryMean: visualPolicy?.maxBoundaryMean ?? 5,
              },
            });
            if (!decision.admissible) continue;
            score = -decision.score + contact / f.perimeter;
          }
          if (
            glyphRank > targetGlyphRank ||
            (glyphRank === targetGlyphRank && score > best)
          ) {
            if (
              opts.budgetOnly &&
              opts.preventNarrowBridges === true &&
              createsNarrowBridge(f, n)
            )
              continue;
            best = score;
            targetGlyphRank = glyphRank;
            target = n;
            targetProposal = proposal;
            targetLoss = lossForTarget;
          }
        }
        if (!target) {
          if (!advisory) conflicts++;
          continue;
        }
        if (advisory) {
          earlyThinMerges++;
          earlyThinPixels += f.area;
        }
        if (opts.budgetOnly) {
          budgetPixels += f.area;
          budgetLoss += targetLoss;
        }
        if (targetProposal) ledger.apply(targetProposal);
        absorb(f, target);
        // Newly connected fields with the same color are a single component.
        let same;
        while (
          (same = [...target.neighbors.keys()]
            .map((i) => nodes[i])
            .find((n) => n.active && n.color === target.color))
        )
          absorb(same, target);
      }
      if (!changed) break;
    }
    return {
      merged,
      conflicts,
      earlyThinMerges,
      earlyThinPixels,
      earlyThinCandidates,
      budgetPixels,
      budgetLoss,
      bridgeChecks,
      bridgeRejected,
      bridgeSkipped,
      bridgeScannedPixels,
      bridgeMeasuredPixels,
      bridgeCacheHits,
      glyphChecks,
      groupGlyphChecks,
      groupGlyphProofs,
      ...(textureChecks ? { textureChecks } : {}),
      sourceBudget: ledger?.report() || null,
    };
  }
  function semanticNoiseCleanup(cm, W, H, palette, opts) {
    const a = facets(cm, W, H, opts.pri),
      ledger = sourceLedger({ cm, pal: palette, ...opts }),
      measuredPreservation = measuredFeatureGuard({
        cm,
        pal: palette,
        ...opts,
      }),
      locked = new Set();
    for (let p = 0; p < cm.length; p++)
      if (opts.protect?.[p]) locked.add(a.id[p]);
    let changed = 0;
    // Sequential edits avoid simultaneous erosion of opposite sides of a strand.
    // Three matching neighbors remove isolated noise/terminal spurs, not a
    // two-sided contour or a bridge. Keep semantic transitions and manual fields.
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const p = y * W + x;
        if (locked.has(a.id[p])) continue;
        const ns = [p - 1, p + 1, p - W, p + W];
        const counts = new Map();
        for (const q of ns) counts.set(cm[q], (counts.get(cm[q]) || 0) + 1);
        const target = [...counts].find(([c, n]) => c !== cm[p] && n >= 3)?.[0];
        if (target === undefined) continue;
        const tag = opts.pri?.[p] >= 3 ? opts.pri[p] : 0;
        if (
          ns.some(
            (q) =>
              cm[q] === target &&
              (locked.has(a.id[q]) ||
                (opts.pri?.[q] >= 3 ? opts.pri[q] : 0) !== tag),
          )
        )
          continue;
        const fidelity = Math.sqrt(
          delta2(palette[(opts.originalCM || cm)[p]].l, palette[target].l),
        );
        if (fidelity > 8) continue;
        const decision = evaluateRegionChange({
          manualConflict: false,
          featurePreserved: measuredPreservation([p], target),
          blockingBefore: [],
          blockingAfter: [],
          advisoryCleanup: true,
          geometryGain: 2,
          fidelityMean: fidelity,
          sourceBudget: ledger.preview([p], target),
        });
        if (!decision.admissible) continue;
        ledger.apply(decision.sourceBudget);
        changed++;
      }
    return changed;
  }
  function microfieldCleanup(cm, W, H, palette, opts) {
    const pri = opts.pri,
      measuredPreservation = measuredFeatureGuard({
        cm,
        pal: palette,
        ...opts,
      }),
      protect = opts.protect,
      px = opts.px;
    if (!Number.isFinite(px) || px <= 0)
      throw Error("Microfield cleanup requires px/cm");
    const hardMinAreaMm2 = opts.hardMinAreaMm2 ?? 2.75;
    if (!Number.isFinite(hardMinAreaMm2) || hardMinAreaMm2 <= 0)
      throw Error("Invalid hard microfield area");
    const minArea = hardMinAreaMm2 * (px / 10) ** 2;
    const original = opts.originalCM || cm.slice();
    const ledger = sourceLedger({
      cm,
      pal: palette,
      ...opts,
      originalCM: original,
    });
    let pixelsChanged = 0,
      semanticMerged = 0;
    let merged = 0,
      conflicts = 0;
    // Incremental region graph: every merge immediately repairs neighbor contacts.
    // Pixel linked lists avoid per-region JS pixel arrays and full-image rebuilds per edit.
    for (let pass = 0; pass < 1; pass++) {
      const a = facets(cm, W, H, pri),
        next = new Int32Array(cm.length).fill(-1),
        nodes = a.fields,
        heap = [];
      const semanticState = { a, cm, W, H, pri, px, pal: palette },
        features = featureInstances(semanticState);
      let count = a.n,
        changed = 0;
      const push = (f) => {
        const entry = { id: f.id, area: f.area, version: f.version };
        heap.push(entry);
        let i = heap.length - 1;
        while (i) {
          const p = (i - 1) >> 1;
          if (heap[p].area <= entry.area) break;
          heap[i] = heap[p];
          i = p;
        }
        heap[i] = entry;
      };
      const pop = () => {
        const first = heap[0],
          last = heap.pop();
        if (heap.length) {
          let i = 0;
          while (i * 2 + 1 < heap.length) {
            let child = i * 2 + 1;
            if (
              child + 1 < heap.length &&
              heap[child + 1].area < heap[child].area
            )
              child++;
            if (heap[child].area >= last.area) break;
            heap[i] = heap[child];
            i = child;
          }
          heap[i] = last;
        }
        return first;
      };
      for (const f of nodes) {
        f.active = true;
        f.version = 0;
        f.tags = new Set();
        f.head = a.od[a.off[f.id]];
        f.tail = a.od[a.off[f.id + 1] - 1];
        f.locked = false;
        f.deferred = false;
        for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++) {
          const pixel = a.od[q];
          f.tags.add(pri?.[pixel] >= 3 ? pri[pixel] : 0);
          if (protect?.[pixel]) f.locked = true;
          if (opts.deferMerge?.[pixel]) f.deferred = true;
          if (q + 1 < a.off[f.id + 1]) next[pixel] = a.od[q + 1];
        }
        push(f);
      }
      function absorb(source, target) {
        const contact = source.neighbors.get(target.id) || 0;
        for (let p = source.head; p >= 0; p = next[p]) {
          if (cm[p] !== target.color) pixelsChanged++;
          cm[p] = target.color;
          a.id[p] = target.id;
        }
        next[target.tail] = source.head;
        target.tail = source.tail;
        target.area += source.area;
        for (const tag of source.tags) target.tags.add(tag);
        target.perimeter += source.perimeter - 2 * contact;
        target.priority = Math.max(target.priority, source.priority);
        target.locked = target.locked || source.locked;
        target.deferred ||= source.deferred;
        target.neighbors.delete(source.id);
        for (const [nid, length] of source.neighbors) {
          if (nid === target.id) continue;
          const neighbor = nodes[nid];
          if (!neighbor.active) continue;
          neighbor.neighbors.delete(source.id);
          neighbor.neighbors.set(
            target.id,
            (neighbor.neighbors.get(target.id) || 0) + length,
          );
          target.neighbors.set(nid, (target.neighbors.get(nid) || 0) + length);
          neighbor.version++;
          push(neighbor);
        }
        source.active = false;
        source.neighbors.clear();
        target.version++;
        push(target);
        count--;
        merged++;
        changed++;
      }
      while (heap.length) {
        const entry = pop(),
          f = nodes[entry.id];
        if (!f.active || entry.version !== f.version) continue;
        // Exact area/perimeter are refreshed after every union. A one-cell strand
        // has perimeter ~= 2*area+2; no stale radius or binary 1 mm rule is used.
        const thin =
          f.area >= minArea &&
          f.area <= minArea * 8 &&
          f.perimeter >= 1.8 * f.area &&
          f.area >= 4;
        const mandatory =
          opts.resolveHardMicrofields && (f.area === 1 || f.area < minArea);
        if (f.area !== 1 && f.area >= minArea && !thin) continue;
        if (f.deferred) continue;
        if (f.locked) {
          conflicts++;
          continue;
        }
        let target = null,
          sourceProposal = null,
          best = null;
        for (const [nid, contact] of f.neighbors) {
          const n = nodes[nid];
          if (!n.active || n.locked) continue;
          // Priority codes are not anatomical instance IDs. Preserve any
          // observed class boundary, but permit shade islands within a class.
          const same =
            f.tags.size === 1 &&
            n.tags.size === 1 &&
            [...f.tags][0] === [...n.tags][0];
          if (
            !mandatory &&
            (opts.semanticScanReference === true || f.priority >= 3) &&
            !preservesFeature(semanticState, f.id, n.color, features)
          )
            continue;
          let safe = true,
            cost = 0;
          for (let p = f.head; p >= 0 && safe; p = next[p]) {
            const tag = pri?.[p] >= 3 ? pri[p] : 0;
            cost += Math.sqrt(
              delta2(palette[original[p]].l, palette[n.color].l),
            );
            const x = p % W;
            for (const q of [
              x ? p - 1 : -1,
              x < W - 1 ? p + 1 : -1,
              p >= W ? p - W : -1,
              p + W < cm.length ? p + W : -1,
            ]) {
              if (q < 0 || cm[q] !== n.color) continue;
              const qt = pri?.[q] >= 3 ? pri[q] : 0;
              if (protect?.[q]) {
                safe = false;
                break;
              }
            }
          }
          if (!safe) continue;
          cost /= f.area;
          // A genuine high-contrast tiny feature is not assumed to be noise.
          if (!mandatory && cost > (f.priority >= 3 ? 18 : 32)) continue;
          const joins = [...f.neighbors.keys()]
            .map((i) => nodes[i])
            .filter((v) => v.active && v.color === n.color);
          if (joins.some((v) => v.locked)) continue;
          const unionArea = f.area + joins.reduce((s, v) => s + v.area, 0);
          const unionPerimeter =
            f.perimeter +
            joins.reduce(
              (s, v) => s + v.perimeter - 2 * (f.neighbors.get(v.id) || 0),
              0,
            );
          const compact =
            (4 * Math.PI * unionArea) / (unionPerimeter * unionPerimeter);
          // Reject a merge that only extends an already thin strand.
          if (thin && unionPerimeter / unionArea >= f.perimeter / f.area)
            continue;
          const proposal = ledger.preview(
            (function* () {
              for (let p = f.head; p >= 0; p = next[p]) yield p;
            })(),
            n.color,
          );
          const decision = evaluateMerge({
            blockingBefore: [f, ...joins]
              .filter((v) => v.area === 1 || v.area < minArea)
              .map(() => "hardMicrofield"),
            blockingAfter: unionArea < minArea ? ["hardMicrofield"] : [],
            warningsBefore: [],
            warningsAfter: [],
            labelFitMarginBefore: null,
            labelFitMarginAfter: null,
            fidelityCost: cost,
            fidelityMean: cost,
            sourceEvidence: regionSourceEvidence(
              { cm, W, H, pal: palette, sourceRGB: opts.sourceRGB },
              (function* () {
                for (let p = f.head; p >= 0; p = next[p]) yield p;
              })(),
              n.color,
            ),
            semanticPenalty: same ? 0 : cost,
            shapeReward: 0.2 * compact,
            semanticCost: same ? 0 : cost,
            geometryGain: f.perimeter / f.area - unionPerimeter / unionArea,
            brushGain: null,
            manualConflict: joins.some((v) => v.locked) || f.locked,
            featurePreserved:
              mandatory ||
              (preservesFeature(semanticState, f.id, n.color, features) &&
                measuredPreservation(
                  (function* () {
                    for (let p = f.head; p >= 0; p = next[p]) yield p;
                  })(),
                  n.color,
                )),
            advisoryCleanup: thin,
            sourceBudget: mandatory ? undefined : proposal,
          });
          if (!decision.admissible) continue;
          const rank = opts.sourceRGB
            ? [decision.score, -contact, nid]
            : mandatory && f.priority < 3
              ? [-contact, cost, -compact, nid]
              : [same ? 0 : 1, cost, -contact, -compact, nid];
          if (
            !best ||
            rank.some(
              (v, i) =>
                v < best[i] && rank.slice(0, i).every((w, j) => w === best[j]),
            )
          ) {
            best = rank;
            target = n;
            sourceProposal = proposal;
          }
        }
        if (!target) {
          conflicts++;
          continue;
        }
        if (sourceProposal) ledger.apply(sourceProposal, mandatory, false);
        if (f.priority >= 3) semanticMerged++;
        absorb(f, target);
        // Newly connected fields with the same color are a single component.
        let same;
        while (
          (same = [...target.neighbors.keys()]
            .map((i) => nodes[i])
            .find((n) => n.active && n.color === target.color))
        )
          absorb(same, target);
        opts.onMicroMerge?.({
          seed: target.head,
          area: target.area,
          perimeter: target.perimeter,
          sourceArea: entry.area,
        });
      }
      if (!changed) break;
    }
    const after = facets(cm, W, H, pri);
    return {
      merged,
      semanticMerged,
      conflicts,
      pixelsChanged,
      hardMinAreaMm2,
      remainingHardMicrofields: after.fields.filter((f) => f.area < minArea)
        .length,
    };
  }
  // Physical-mode reducer. Geometry is measured on the complete candidate union,
  // not inferred from max(old radii). Cached measurements are invalidated on absorb.
  function reduceGeometry(cm, W, H, palette, opts = {}) {
    const budget = physicalBudget(W, H, opts),
      px = opts.px,
      brush = opts.brushMm ?? 1,
      minArea = budget.minAreaMm2 ?? 0,
      fractionLimit = opts.maxInaccessibleFraction ?? 0.15,
      original = opts.originalCM || cm.slice(),
      pri = opts.pri,
      protect = opts.protect,
      labs = palette.map((p) => p.l || lab(p.c)),
      a = facets(cm, W, H, pri),
      nodes = a.fields,
      initialQuality = quality(a, [], px, brush, { minAreaMm2: minArea }),
      next = new Int32Array(cm.length).fill(-1),
      heap = [],
      repair = opts.failedFields ? new Set(opts.failedFields) : null;
    let count = a.n,
      merged = 0,
      pixels = 0,
      trials = 0;
    const reasons = {
      manual: 0,
      semantic: 0,
      color: 0,
      geometry: 0,
      changeBudget: 0,
    };
    const cost = (m) =>
      Math.max(0, 1 - m.areaMm2 / Math.max(minArea, 1e-12)) * 3 +
      (m.brushInaccessibleFraction ?? 0) * 4;
    const bad = (f) =>
      f.metric.areaMm2 + 1e-9 < minArea ||
      f.metric.brushInaccessibleFraction > fractionLimit;
    function measure(group) {
      const ids = new Set(group.map((f) => f.id));
      const area = group.reduce((s, f) => s + f.area, 0);
      let perimeter = group.reduce((s, f) => s + f.perimeter, 0);
      for (const f of group)
        for (const [id, length] of f.neighbors)
          if (ids.has(id)) perimeter -= length;
      // At an unresolved brush sampling density there is no brush/radius decision.
      // Area and perimeter of the union are exact from the current contact graph;
      // leave radius unknown rather than retaining an obsolete maximum.
      if (!initialQuality.widthMetricReliable) {
        return {
          areaMm2: area * (10 / px) ** 2,
          perimeterMm: (perimeter * 10) / px,
          compactness: (4 * Math.PI * area) / perimeter ** 2,
          maxInscribedDiameterMm: null,
          brushInaccessibleFraction: null,
          inaccessibleAreaMm2: null,
        };
      }
      if (group.length > 1) {
        // A brush opening depends only on points within twice its radius.
        // Recompute both old and proposed geometry in a padded changed region;
        // subtract unchanged crop-edge effects, retaining exact whole-field counts.
        const halo = Math.ceil(((brush * px) / 10) * 2) + 3,
          b = group[0].bbox,
          x0 = Math.max(0, b[0] - halo),
          y0 = Math.max(0, b[1] - halo),
          x1 = Math.min(W - 1, b[2] + halo),
          y1 = Math.min(H - 1, b[3] + halo),
          w = x1 - x0 + 3,
          h = y1 - y0 + 3,
          union = new Uint8Array(w * h);
        let oldLocal = 0;
        for (const f of group) {
          const mask = new Uint8Array(w * h);
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++)
              if (a.id[y * W + x] === f.id) {
                const i = (y - y0 + 1) * w + x - x0 + 1;
                mask[i] = 1;
                union[i] = 1;
              }
          oldLocal += measureMask(
            mask,
            w,
            h,
            px,
            brush,
            initialQuality.brushSamplingScale,
          ).inaccessibleAreaMm2;
        }
        const measured = measureMask(
            union,
            w,
            h,
            px,
            brush,
            initialQuality.brushSamplingScale,
          ),
          inaccessible =
            group.reduce((s, f) => s + refresh(f).inaccessibleAreaMm2, 0) +
            measured.inaccessibleAreaMm2 -
            oldLocal;
        return {
          areaMm2: area * (10 / px) ** 2,
          perimeterMm: (perimeter * 10) / px,
          compactness: (4 * Math.PI * area) / perimeter ** 2,
          maxInscribedDiameterMm: null,
          brushInaccessibleFraction: clamp(
            inaccessible / (area * (10 / px) ** 2),
            0,
            1,
          ),
          inaccessibleAreaMm2: clamp(inaccessible, 0, area * (10 / px) ** 2),
        };
      }
      const box = [W, H, 0, 0];
      for (const f of group) {
        box[0] = Math.min(box[0], f.bbox[0]);
        box[1] = Math.min(box[1], f.bbox[1]);
        box[2] = Math.max(box[2], f.bbox[2]);
        box[3] = Math.max(box[3], f.bbox[3]);
      }
      const w = box[2] - box[0] + 3,
        h = box[3] - box[1] + 3,
        mask = new Uint8Array(w * h);
      let seed = 0;
      for (const f of group)
        for (let p = f.head; p >= 0; p = next[p]) {
          seed = (Math.floor(p / W) - box[1] + 1) * w + (p % W) - box[0] + 1;
          mask[seed] = 1;
        }
      return measureMask(
        mask,
        w,
        h,
        px,
        brush,
        initialQuality.brushSamplingScale,
      );
    }
    function refresh(f) {
      if (!f.metric) f.metric = measure([f]);
      return f.metric;
    }
    function push(f) {
      if (!f.active) return;
      refresh(f);
      const item = {
        id: f.id,
        version: f.version,
        key:
          -(cost(f.metric) + (f.failed ? 3 : 0)) + (f.area / cm.length) * 0.001,
      };
      let i = heap.length;
      heap.push(item);
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p].key <= item.key) break;
        heap[i] = heap[p];
        i = p;
      }
      heap[i] = item;
    }
    function pop() {
      const first = heap[0],
        last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let c = i * 2 + 1;
          if (c + 1 < heap.length && heap[c + 1].key < heap[c].key) c++;
          if (heap[c].key >= last.key) break;
          heap[i] = heap[c];
          i = c;
        }
        heap[i] = last;
      }
      return first;
    }
    for (const f of nodes) {
      f.active = true;
      f.version = 0;
      f.head = a.od[a.off[f.id]];
      f.tail = a.od[a.off[f.id + 1] - 1];
      f.metric = initialQuality.fields[f.id];
      f.failed = !!repair?.has(f.id);
      f.locked = false;
      f.tag = null;
      f.originalColors = new Set();
      for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++) {
        const p = a.od[q],
          tag = pri?.[p] >= 3 ? pri[p] : 0;
        if (f.tag === null) f.tag = tag;
        else if (f.tag !== tag) f.tag = -1;
        f.locked ||= !!protect?.[p];
        f.originalColors.add(original[p]);
        if (q + 1 < a.off[f.id + 1]) next[p] = a.od[q + 1];
      }
      push(f);
    }
    function absorb(source, target) {
      const contact = source.neighbors.get(target.id) || 0;
      for (let p = source.head; p >= 0; p = next[p]) {
        cm[p] = target.color;
        a.id[p] = target.id;
      }
      next[target.tail] = source.head;
      target.tail = source.tail;
      target.area += source.area;
      target.perimeter += source.perimeter - 2 * contact;
      target.bbox = [
        Math.min(target.bbox[0], source.bbox[0]),
        Math.min(target.bbox[1], source.bbox[1]),
        Math.max(target.bbox[2], source.bbox[2]),
        Math.max(target.bbox[3], source.bbox[3]),
      ];
      for (const c of source.originalColors) target.originalColors.add(c);
      target.neighbors.delete(source.id);
      for (const [id, length] of source.neighbors) {
        if (id === target.id) continue;
        const n = nodes[id];
        if (!n.active) continue;
        n.neighbors.delete(source.id);
        n.neighbors.set(target.id, (n.neighbors.get(target.id) || 0) + length);
        target.neighbors.set(id, (target.neighbors.get(id) || 0) + length);
        n.version++;
      }
      source.active = false;
      source.neighbors.clear();
      target.metric = null;
      target.version++;
      count--;
      merged++;
    }
    while (heap.length) {
      const entry = pop(),
        f = nodes[entry.id];
      if (!f.active || entry.version !== f.version) continue;
      refresh(f);
      if (repair ? !f.failed : !bad(f) && count <= budget.targetFacets)
        continue;
      if (f.locked) {
        reasons.manual++;
        continue;
      }
      if (f.tag < 0) {
        reasons.semantic++;
        continue;
      }
      if (pixels + f.area > (opts.maxChangedPixels ?? Infinity)) {
        reasons.changeBudget++;
        continue;
      }
      let winner = null,
        best = Infinity;
      const seenPaints = new Set();
      for (const [id] of f.neighbors) {
        const n = nodes[id];
        if (!n.active || seenPaints.has(n.color)) continue;
        seenPaints.add(n.color);
        // Include every newly connected component of the recipient paint.
        const group = [
          f,
          ...[...f.neighbors.keys()]
            .map((i) => nodes[i])
            .filter((v) => v.active && v.color === n.color),
        ];
        const contact = group
          .slice(1)
          .reduce((sum, v) => sum + f.neighbors.get(v.id), 0);
        if (group.some((v) => v.locked)) {
          reasons.manual++;
          continue;
        }
        if (group.some((v) => v.tag !== f.tag)) {
          reasons.semantic++;
          continue;
        }
        const maxDelta =
          f.tag > 0
            ? (opts.semanticMaxDelta ?? 24)
            : (opts.maxMergeDelta ?? 32);
        if (
          [...f.originalColors].some(
            (c) => delta2(labs[c], labs[n.color]) > maxDelta ** 2,
          )
        ) {
          reasons.color++;
          continue;
        }
        let safe = true;
        for (let p = f.head; p >= 0 && safe; p = next[p]) {
          const x = p % W;
          for (const q of [
            x ? p - 1 : -1,
            x < W - 1 ? p + 1 : -1,
            p >= W ? p - W : -1,
            p + W < cm.length ? p + W : -1,
          ])
            if (
              q >= 0 &&
              cm[q] !== cm[p] &&
              cm[q] === n.color &&
              (protect?.[q] ||
                ((pri?.[p] >= 3 || pri?.[q] >= 3) && pri?.[p] !== pri?.[q]))
            ) {
              safe = false;
              break;
            }
        }
        if (!safe) {
          reasons.semantic++;
          continue;
        }
        const m = measure(group);
        trials++;
        const before = group.map((v) => refresh(v)),
          inaccessibleBefore = before.reduce(
            (s, v) => s + (v.inaccessibleAreaMm2 ?? 0),
            0,
          ),
          lossBefore = before.reduce((s, v) => s + cost(v), 0),
          gain = lossBefore - cost(m),
          inaccessibleGain = inaccessibleBefore - (m.inaccessibleAreaMm2 ?? 0);
        // Never accept a known brush regression, even to meet the field count.
        if (inaccessibleGain < -1e-7 || (bad(f) && gain <= 1e-8)) {
          reasons.geometry++;
          continue;
        }
        const perimeterBefore = group.reduce((s, v) => s + v.perimeter, 0),
          color = delta2(labs[f.color], labs[n.color]),
          score =
            color / (1 + contact / Math.sqrt(f.area)) / 100 -
            gain * 4 -
            inaccessibleGain / Math.max(minArea, 1) -
            (perimeterBefore - (m.perimeterMm * px) / 10) /
              Math.max(1, perimeterBefore);
        if (score < best) {
          best = score;
          winner = { n, group, m, gain, inaccessibleGain };
        }
      }
      if (!winner) continue;
      pixels += f.area;
      const { n, group, m, gain, inaccessibleGain } = winner;
      for (const v of group) if (v !== n && v.active) absorb(v, n);
      n.metric = m;
      // Actual glyphs are remeasured by the caller before another repair batch.
      n.failed = false;
      for (const id of n.neighbors.keys()) push(nodes[id]);
      push(n);
      opts.onMerge?.({
        source: f.id,
        target: n.id,
        remaining: count,
        metric: { ...m },
        gain,
        inaccessibleGain,
      });
    }
    return {
      merged,
      pixels,
      conflicts: Object.values(reasons).reduce((s, v) => s + v, 0),
      geometryTrials: trials,
      mergeRejections: reasons,
      remainingFacets: count,
      overBudget: Math.max(0, count - budget.targetFacets),
    };
  }
  // Same chamfer/opening convention as quality(), without building background
  // components for every candidate. Mask must have a one-pixel zero padding.
  function measureMask(mask, W, H, px, brushMm, scale = 1) {
    if (scale > 1)
      return measureMask(
        expandGrid(mask, W, H, scale, Uint8Array),
        W * scale,
        H * scale,
        px * scale,
        brushMm,
      );
    const D = new Float32Array(mask.length).fill(0.5),
      mm = 10 / px,
      r = (brushMm * px) / 20;
    let area = 0,
      perimeter = 0,
      best = 0;
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!mask[i]) continue;
        area++;
        const edges = 4 - mask[i - 1] - mask[i + 1] - mask[i - W] - mask[i + W];
        perimeter += edges;
        D[i] = edges ? 0.5 : 1e6;
      }
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!mask[i]) continue;
        D[i] = Math.min(
          D[i],
          D[i - 1] + 1,
          D[i - W] + 1,
          D[i - W - 1] + Math.SQRT2,
          D[i - W + 1] + Math.SQRT2,
        );
      }
    for (let y = H - 2; y > 0; y--)
      for (let x = W - 2; x > 0; x--) {
        const i = y * W + x;
        if (!mask[i]) continue;
        D[i] = Math.min(
          D[i],
          D[i + 1] + 1,
          D[i + W] + 1,
          D[i + W - 1] + Math.SQRT2,
          D[i + W + 1] + Math.SQRT2,
        );
        best = Math.max(best, D[i]);
      }
    let inaccessible = null;
    if ((brushMm * px) / 10 >= 2) {
      const reach = new Float32Array(mask.length).fill(Infinity);
      for (let i = 0; i < mask.length; i++)
        if (mask[i] && D[i] >= r) reach[i] = 0;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (!mask[i]) continue;
          reach[i] = Math.min(
            reach[i],
            reach[i - 1] + 1,
            reach[i - W] + 1,
            reach[i - W - 1] + Math.SQRT2,
            reach[i - W + 1] + Math.SQRT2,
          );
        }
      inaccessible = 0;
      for (let y = H - 2; y > 0; y--)
        for (let x = W - 2; x > 0; x--) {
          const i = y * W + x;
          if (!mask[i]) continue;
          reach[i] = Math.min(
            reach[i],
            reach[i + 1] + 1,
            reach[i + W] + 1,
            reach[i + W - 1] + Math.SQRT2,
            reach[i + W + 1] + Math.SQRT2,
          );
          if (reach[i] > r + 0.5) inaccessible++;
        }
    }
    return {
      areaMm2: area * mm * mm,
      perimeterMm: perimeter * mm,
      compactness: (4 * Math.PI * area) / (perimeter * perimeter),
      maxInscribedDiameterMm: 2 * best * mm,
      brushInaccessibleFraction:
        inaccessible === null ? null : inaccessible / area,
      inaccessibleAreaMm2:
        inaccessible === null ? null : inaccessible * mm * mm,
    };
  }
  function refineFieldColors(cm, W, H, palette, L, options = {}) {
    const a = facets(cm, W, H, options.pri);
    const measuredPreservation = measuredFeatureGuard({
      cm,
      pal: palette,
      ...options,
    });
    const ledger = sourceLedger({
      cm,
      pal: palette,
      ...options,
      sourceLabs: L,
    });
    const protectedField = new Uint8Array(a.n);
    if (options.protect)
      for (let i = 0; i < cm.length; i++)
        if (options.protect[i]) protectedField[a.id[i]] = 1;
    let changed = 0,
      gain = 0;
    for (const f of a.fields) {
      if (f.priority >= 3 || protectedField[f.id]) continue;
      const mean = [0, 0, 0];
      for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++) {
        const i = a.od[q];
        for (let c = 0; c < 3; c++) mean[c] += L[i * 3 + c] / f.area;
      }
      let best = f.color;
      for (let j = 0; j < palette.length; j++) {
        // Do not erase an important boundary by adopting its protected neighbor's paint.
        if (
          [...f.neighbors.keys()].some(
            (n) =>
              (a.fields[n].priority >= 3 || protectedField[n]) &&
              a.fields[n].color === j,
          )
        )
          continue;
        if (delta2(mean, palette[j].l) < delta2(mean, palette[best].l) - 1e-8)
          best = j;
      }
      if (best === f.color) continue;
      let before = 0,
        after = 0;
      for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++) {
        const i = a.od[q],
          color = L.subarray(i * 3, i * 3 + 3);
        before += Math.sqrt(delta2(color, palette[f.color].l));
        after += Math.sqrt(delta2(color, palette[best].l));
      }
      // Accept only an actual decrease in mean Delta E, not just squared cost.
      if (after >= before - 1e-6) continue;
      const decision = evaluateRegionChange({
        manualConflict: false,
        featurePreserved: measuredPreservation(
          a.od.subarray(a.off[f.id], a.off[f.id + 1]),
          best,
        ),
        blockingBefore: [],
        blockingAfter: [],
        fidelityImprovement: (before - after) / f.area,
        sourceBudget: ledger.preview(
          a.od.subarray(a.off[f.id], a.off[f.id + 1]),
          best,
        ),
        sourceEvidence: {
          available: true,
          meanErrorDelta: (after - before) / f.area,
          removedBoundaryMean: 0,
        },
      });
      if (!decision.admissible) continue;
      ledger.apply(decision.sourceBudget);
      changed++;
      gain += before - after;
    }
    return { recoloredFields: changed, colorErrorGain: gain / cm.length };
  }
  function process(
    data,
    W,
    H,
    options,
    progress = () => {},
    preparedLabs = null,
  ) {
    options = { regionAwareReduction: true, ...options };
    if (
      !Number.isInteger(W) ||
      !Number.isInteger(H) ||
      W < 1 ||
      H < 1 ||
      W * H > 10000000 ||
      data.length !== W * H * 4
    )
      throw Error("Nieprawidłowe wymiary lub dane obrazu.");
    if (
      options.colors !== undefined &&
      (!Number.isInteger(options.colors) ||
        options.colors < 1 ||
        options.colors > 250)
    )
      throw Error("Liczba kolorów musi być całkowita (1–250).");
    // Explicit benchmark instrumentation only; no extra scans in normal builds.
    const topologyTrace = [];
    let topologyTraceMs = 0;
    const clock = () => Date.now() - topologyTraceMs;
    const trace = (stage, cm) => {
      if (options.traceTopology !== true) return;
      const started = Date.now(),
        a = facets(cm, W, H, options.pri),
        qa = quality(a, [], options.px, options.brushMm || 1),
        necks = qa.fields.filter((f) => f.narrowNeck);
      topologyTrace.push({
        stage,
        fields: a.n,
        narrowNecks: qa.widthMetricReliable ? necks.length : null,
        ordinaryNarrowNecks: qa.widthMetricReliable
          ? necks.filter((f) => !(f.semanticImportance >= 3)).length
          : null,
        substantialCores: qa.widthMetricReliable
          ? necks.reduce((n, f) => n + f.substantialBrushCores, 0)
          : null,
        brushInaccessibleFraction: qa.brushInaccessibleFraction,
        widthMetricReliable: qa.widthMetricReliable,
        elapsedMs: Date.now() - started,
      });
      topologyTraceMs += Date.now() - started;
    };
    const start = clock();
    if (
      options.minFacetPixels !== undefined &&
      (!Number.isInteger(options.minFacetPixels) || options.minFacetPixels < 0)
    )
      throw Error(
        "Minimalna powierzchnia pola musi być nieujemną liczbą całkowitą pikseli.",
      );
    progress("Dobór kolorów");
    const L = preparedLabs || imageLabs(data, W * H),
      q = quantize(data, W, H, options, L),
      qt = clock();
    trace("quantization", q.cm);
    progress("Porządkowanie pól");
    const originalCM = options.originalCM || q.cm.slice();
    const sourceRGB = new Uint8Array(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      sourceRGB[i * 3] = data[i * 4];
      sourceRGB[i * 3 + 1] = data[i * 4 + 1];
      sourceRGB[i * 3 + 2] = data[i * 4 + 2];
    }
    let strips = 0;
    // Historical strip passes remain available for controlled ablations.
    // The shared cleanup below runs after base segmentation, before any QA/repair.
    for (
      let i = 0;
      i <
      (options.stripCleanupPasses ??
        (Number.isFinite(options.minFacetPixels) ||
        options.minAreaMm2 !== undefined
          ? 0
          : 2));
      i++
    )
      strips += cleanStrips(q.cm, W, H, options.pri, options.protect);
    trace("strips", q.cm);
    const reductionStart = clock();
    const reduction = reduce(q.cm, W, H, q.pal, {
      ...options,
      originalCM,
      sourceLabs: L,
    });
    trace("reduction", q.cm);
    const refinementStart = clock();
    const refinement =
      options.refineColors !== false &&
      options.minAreaMm2 === undefined &&
      options.fieldsPerDm2 === undefined
        ? refineFieldColors(q.cm, W, H, q.pal, L, { ...options, originalCM })
        : {};
    trace("refinement", q.cm);
    const noiseStart = clock();
    const semanticNoise =
      options.microfieldCleanup === false
        ? 0
        : semanticNoiseCleanup(q.cm, W, H, q.pal, {
            ...options,
            originalCM,
            sourceLabs: L,
          });
    trace("semanticNoise", q.cm);
    const microStart = clock();
    const microfields =
      options.microfieldCleanup === false
        ? null
        : microfieldCleanup(q.cm, W, H, q.pal, {
            ...options,
            originalCM,
            sourceRGB,
          });
    trace("microfields", q.cm);
    const textureStart = clock();
    const textureCleanup =
      options.textureRegionCleanup !== false &&
      options.glyphFootprint &&
      options.pri?.some((t) => t === 3)
        ? reduce(q.cm, W, H, q.pal, {
            ...options,
            textureMode: true,
            regionAwareReduction: true,
            budgetOnly: false,
            minAreaMm2: undefined,
            fieldsPerDm2: undefined,
            minFacetPixels: 0,
            maxFacets: W * H + 1,
            originalCM,
            sourceLabs: L,
          })
        : null;
    trace("textureCleanup", q.cm);
    const detailStart = clock();
    const visualDetail = simplifyVisualDetail(q.cm, W, H, q.pal, {
      ...options,
      originalCM,
      sourceLabs: L,
    });
    trace("visualDetail", q.cm);
    const budgetStart = clock();
    const fieldBudget = sceneFieldBudget(W, H, options, L);
    let numberHintById, budgetCandidate;
    if (fieldBudget) {
      const budgetFacets = facets(q.cm, W, H, options.pri),
        before = budgetFacets.n;
      if (before > fieldBudget.limit && options.glyphFootprints) {
        numberHintById = initialPaintNumbers(budgetFacets, q.pal);
      }
      const candidateCM = numberHintById ? q.cm.slice() : null;
      const reduced =
        before > fieldBudget.limit
          ? reduce(q.cm, W, H, q.pal, {
              ...options,
              minAreaMm2: undefined,
              fieldsPerDm2: undefined,
              minFacetPixels: 0,
              maxFacets: fieldBudget.limit,
              budgetOnly: true,
              regionAwareReduction: false,
              sourceLabs: L,
              originalCM,
            })
          : { merged: 0, budgetPixels: 0, budgetLoss: 0 };
      if (candidateCM) {
        const candidateStart = clock();
        const candidateReduced = reduce(candidateCM, W, H, q.pal, {
          ...options,
          minAreaMm2: undefined,
          fieldsPerDm2: undefined,
          minFacetPixels: 0,
          maxFacets: fieldBudget.limit,
          budgetOnly: true,
          regionAwareReduction: false,
          sourceLabs: L,
          originalCM,
          glyphFootprintsByColor: q.pal.map(
            (p) => options.glyphFootprints[numberHintById[paintId(p)] - 1],
          ),
        });
        const error = (cm) => {
          let total = 0,
            semantic = 0;
          for (let p = 0; p < cm.length; p++) {
            const d = Math.sqrt(
              delta2(L.subarray(p * 3, p * 3 + 3), q.pal[cm[p]].l),
            );
            total += d;
            semantic +=
              d * (options.pri?.[p] >= 3 ? 4 : options.pri?.[p] > 0 ? 1.5 : 1);
          }
          return { total, semantic };
        };
        const baselineError = error(q.cm),
          candidateError = error(candidateCM);
        const sourceImproved = candidateError.total <= baselineError.total,
          sourceAdmissible = sourceAccountAdmissible(
            reduced.sourceBudget,
            candidateReduced.sourceBudget,
          ),
          safe =
            options.numberBudgetTradeoff !== false
              ? sourceAdmissible
              : sourceImproved;
        fieldBudget.numberAware = {
          candidateMs: clock() - candidateStart,
          sourceImproved,
          sourceAdmissible,
          candidateEligible: safe,
          sourceDeltaE:
            (candidateError.total - baselineError.total) / q.cm.length,
          semanticWeightedErrorDelta:
            (candidateError.semantic - baselineError.semantic) / q.cm.length,
          selected: false,
        };
        if (safe && !candidateCM.every((v, i) => v === q.cm[i]))
          budgetCandidate = { cm: candidateCM, reduced: candidateReduced };
      }
      Object.assign(fieldBudget, {
        before,
        actual: facets(q.cm, W, H, options.pri).n,
        reduced,
        elapsedMs: clock() - budgetStart,
      });
      fieldBudget.exceeded = fieldBudget.actual > fieldBudget.limit;
    }
    trace("fieldBudget", q.cm);
    let paintabilityBudget;
    if (
      options.minAreaMm2 !== undefined ||
      options.fieldsPerDm2 !== undefined
    ) {
      const actual = facets(q.cm, W, H, options.pri);
      paintabilityBudget = physicalBudget(W, H, options);
      paintabilityBudget.actualFacets = actual.n;
      paintabilityBudget.overBudget = Math.max(
        0,
        actual.n - paintabilityBudget.targetFacets,
      );
      paintabilityBudget.unmetReason = paintabilityBudget.overBudget
        ? "Protection or no admissible merge; inspect semantic/manual masks"
        : null;
    }
    const sourceAccountStarted = clock(),
      sourceBudget = sourceLedger(
        {
          cm: q.cm,
          pal: q.pal,
          originalCM,
          sourceLabs: L,
          pri: options.pri,
        },
        { reportOnly: true },
      ).report(),
      sourceAccountMs = clock() - sourceAccountStarted;
    progress("Gotowe");
    return {
      budgetCandidate,
      ...q,
      W,
      H,
      px: options.px,
      pri: options.pri,
      protect: options.protect,
      originalCM,
      sourceRGB,
      fieldBudget,
      stats: {
        ...(options.traceTopology === true
          ? { topologyTrace, topologyTraceMs }
          : {}),
        stageTimings: {
          quantizationMs: qt - start,
          stripCleanupMs: reductionStart - qt,
          reductionMs: refinementStart - reductionStart,
          refinementMs: noiseStart - refinementStart,
          semanticNoiseMs: microStart - noiseStart,
          microfieldMs: textureStart - microStart,
          textureCleanupMs: detailStart - textureStart,
          visualDetailMs: budgetStart - detailStart,
          fieldBudgetMs: fieldBudget?.elapsedMs || 0,
          sourceAccountMs,
        },
        quantizationMs: qt - start,
        totalMs: clock() - start,
        strips,
        microfields,
        semanticNoise,
        textureCleanup,
        visualDetail,
        ...reduction,
        ...refinement,
        sourceBudget,
        ...(paintabilityBudget ? { paintabilityBudget } : {}),
      },
    };
  }
  function rdp(points, epsilon) {
    if (points.length < 3) return points;
    const [a, b] = [points[0], points[points.length - 1]],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      den = dx * dx + dy * dy;
    let max = 0,
      index = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i],
        t = den
          ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / den, 0, 1)
          : 0,
        d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      if (d > max) {
        max = d;
        index = i;
      }
    }
    if (max > epsilon)
      return rdp(points.slice(0, index + 1), epsilon)
        .slice(0, -1)
        .concat(rdp(points.slice(index), epsilon));
    return [a, b];
  }
  function smoothingAmount(mode, tolerance) {
    const strength =
      { gentle: 0.24, medium: 0.34, strong: 0.44, long: 0.44 }[mode] || 0;
    return Math.min(strength, Math.max(0, tolerance) / Math.SQRT2);
  }
  // Filter an entire shared chain with a triangular nine-vertex window.
  // Clamp against the ORIGINAL grid, never accumulate displacement.
  function smoothLongChain(points, amount) {
    const anchors = new Set([0, points.length - 1]);
    for (let j = 3; j < points.length - 3; j++) {
      const p = points[j],
        before = points[j - 3],
        after = points[j + 3];
      const straightBefore =
        Math.abs(p[0] - before[0]) + Math.abs(p[1] - before[1]) === 3 &&
        (p[0] === before[0] || p[1] === before[1]);
      const straightAfter =
        Math.abs(p[0] - after[0]) + Math.abs(p[1] - after[1]) === 3 &&
        (p[0] === after[0] || p[1] === after[1]);
      if (
        straightBefore &&
        straightAfter &&
        (p[0] - before[0]) * (after[0] - p[0]) +
          (p[1] - before[1]) * (after[1] - p[1]) ===
          0
      )
        anchors.add(j);
    }
    let current = points;
    // Two bounded passes reduce residual stair oscillation along longer runs.
    for (let pass = 0; pass < 2; pass++) {
      current = current.map((p, j) => {
        if (anchors.has(j)) return points[j];
        let x = 0,
          y = 0,
          total = 0;
        for (
          let k = Math.max(0, j - 4);
          k <= Math.min(points.length - 1, j + 4);
          k++
        ) {
          // Do not average across an intentional corner.
          let crosses = false;
          for (let n = Math.min(j, k) + 1; n < Math.max(j, k); n++)
            if (anchors.has(n)) crosses = true;
          if (crosses) continue;
          const w = 5 - Math.abs(k - j);
          x += current[k][0] * w;
          y += current[k][1] * w;
          total += w;
        }
        return [
          points[j][0] + clamp(x / total - points[j][0], -amount, amount),
          points[j][1] + clamp(y / total - points[j][1], -amount, amount),
        ];
      });
    }
    return current;
  }
  function geometry(a, W, H, tolerance = 0, options = {}) {
    const locked = new Set(options.lockedFields || []),
      manual = new Set();
    if (options.protect)
      for (let p = 0; p < W * H; p++)
        if (options.protect[p]) {
          locked.add(a.id[p]);
          manual.add(a.id[p]);
        }
    const edges = [],
      vertices = new Map(),
      stride = W + 1,
      key = (x, y) => y * stride + x,
      xy = (k) => [k % stride, Math.floor(k / stride)];
    function edge(s, t, right, left) {
      const i = edges.length;
      edges.push({ s, t, right, left });
      for (const k of [s, t]) {
        if (!vertices.has(k)) vertices.set(k, []);
        vertices.get(k).push(i);
      }
    }
    for (let y = 0; y <= H; y++)
      for (let x = 0; x < W; x++) {
        const top = y ? a.id[(y - 1) * W + x] : -1,
          bottom = y < H ? a.id[y * W + x] : -1;
        if (top !== bottom) edge(key(x, y), key(x + 1, y), bottom, top);
      }
    for (let x = 0; x <= W; x++)
      for (let y = 0; y < H; y++) {
        const left = x ? a.id[y * W + x - 1] : -1,
          right = x < W ? a.id[y * W + x] : -1;
        if (left !== right) edge(key(x, y), key(x, y + 1), left, right);
      }
    const used = new Uint8Array(edges.length),
      chains = [],
      same = (e, f) =>
        (e.right === f.right && e.left === f.left) ||
        (e.right === f.left && e.left === f.right);
    const endpoint = (k) =>
      vertices.get(k).length !== 2 ||
      !same(edges[vertices.get(k)[0]], edges[vertices.get(k)[1]]);
    function walk(i, start) {
      const first = edges[i],
        right = start === first.s ? first.right : first.left,
        left = start === first.s ? first.left : first.right,
        points = [xy(start)];
      let cur = start;
      while (!used[i]) {
        used[i] = 1;
        const e = edges[i];
        cur = cur === e.s ? e.t : e.s;
        points.push(xy(cur));
        if (endpoint(cur) || cur === start) break;
        const next = vertices.get(cur).find((j) => !used[j]);
        if (next === undefined) break;
        i = next;
      }
      // Conservative subpixel tolerance. Endpoints/junctions and outer edges never move.
      let simplified = points;
      const freezeManual =
        options.freezeManualRaw && (manual.has(right) || manual.has(left));
      if (points.length > 2 && !freezeManual) {
        const closed = start === cur;
        if (closed) {
          const mid = Math.floor(points.length / 2);
          simplified = rdp(points.slice(0, mid + 1), Math.min(0.45, tolerance))
            .slice(0, -1)
            .concat(rdp(points.slice(mid), Math.min(0.45, tolerance)));
        } else simplified = rdp(points, Math.min(0.45, tolerance));
      }
      if (
        !freezeManual &&
        tolerance > 0 &&
        right >= 0 &&
        left >= 0 &&
        a.fields[right].priority < 9 &&
        a.fields[left].priority < 9
      ) {
        const rounded = [simplified[0]],
          cut = Math.min(0.3, tolerance);
        for (let j = 1; j < simplified.length - 1; j++) {
          const p = simplified[j],
            before = simplified[j - 1],
            after = simplified[j + 1],
            d0 = Math.hypot(before[0] - p[0], before[1] - p[1]),
            d1 = Math.hypot(after[0] - p[0], after[1] - p[1]),
            r = Math.min(cut, d0 / 3, d1 / 3);
          const entry = [
              p[0] + ((before[0] - p[0]) * r) / d0,
              p[1] + ((before[1] - p[1]) * r) / d0,
            ],
            exit = [
              p[0] + ((after[0] - p[0]) * r) / d1,
              p[1] + ((after[1] - p[1]) * r) / d1,
            ];
          rounded.push(entry);
          rounded.push(exit);
        }
        rounded.push(simplified[simplified.length - 1]);
        simplified = rounded;
      }
      if (
        !freezeManual &&
        smoothingAmount(options.smoothing, tolerance) > 0 &&
        tolerance > 0 &&
        right >= 0 &&
        left >= 0 &&
        a.fields[right].priority < 9 &&
        a.fields[left].priority < 9 &&
        !locked.has(right) &&
        !locked.has(left)
      ) {
        // One bounded averaging pass on the raw grid chain removes stair-step
        // oscillation. Work from immutable neighbours, never smooth repeatedly.
        // Stay within open half-cell tubes around raw grid edges, even at
        // maximum strength. Fixed junctions and one pass prevent drift.
        const amount = smoothingAmount(options.smoothing, tolerance);
        simplified =
          options.smoothing === "long"
            ? smoothLongChain(points, amount)
            : points.map((p, j) =>
                j === 0 || j === points.length - 1
                  ? p
                  : [
                      p[0] +
                        amount *
                          (points[j - 1][0] + points[j + 1][0] - 2 * p[0]),
                      p[1] +
                        amount *
                          (points[j - 1][1] + points[j + 1][1] - 2 * p[1]),
                    ],
              );
      }
      chains.push({
        right,
        left,
        points: simplified,
        raw: points,
        start,
        end: cur,
      });
    }
    for (let i = 0; i < edges.length; i++)
      if (!used[i] && (endpoint(edges[i].s) || endpoint(edges[i].t)))
        walk(i, endpoint(edges[i].s) ? edges[i].s : edges[i].t);
    for (let i = 0; i < edges.length; i++) if (!used[i]) walk(i, edges[i].s);
    const links = Array.from({ length: a.n }, () => []);
    chains.forEach((c, i) => {
      if (c.right >= 0)
        links[c.right].push({
          i,
          points: c.points,
          raw: c.raw,
          start: c.start,
          end: c.end,
        });
      if (c.left >= 0)
        links[c.left].push({
          i,
          points: c.points.slice().reverse(),
          raw: c.raw.slice().reverse(),
          start: c.end,
          end: c.start,
        });
    });
    const direction = (p, q) =>
        q[0] > p[0] ? 0 : q[1] > p[1] ? 1 : q[0] < p[0] ? 2 : 3,
      paths = [];
    for (const ls of links) {
      const pending = new Set(ls),
        loops = [];
      while (pending.size) {
        let link = pending.values().next().value;
        const start = link.start,
          points = [];
        let guard = 0;
        while (link && pending.has(link)) {
          pending.delete(link);
          points.push(...link.points.slice(0, -1));
          if (link.end === start) break;
          const incoming = direction(
              link.raw[link.raw.length - 2],
              link.raw[link.raw.length - 1],
            ),
            candidates = [...pending].filter((c) => c.start === link.end);
          candidates.sort((a, b) => {
            const rank = (c) =>
              [1, 0, 3, 2].indexOf(
                (direction(c.raw[0], c.raw[1]) - incoming + 4) % 4,
              );
            return rank(a) - rank(b);
          });
          link = candidates[0];
          if (++guard > ls.length)
            throw Error("Nieprawidłowa topologia granic");
        }
        if (points.length >= 3) loops.push(points);
      }
      paths.push(loops);
    }
    return {
      chains,
      paths,
      edges: edges.length,
      points: chains.reduce((s, c) => s + c.points.length, 0),
    };
  }
  function inside(loops, x, y) {
    let yes = false;
    for (const ring of loops)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i],
          b = ring[j];
        if (
          a[1] > y !== b[1] > y &&
          x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
        )
          yes = !yes;
      }
    return yes;
  }
  function labelFits(loops, x, y, w, h, pad) {
    const x0 = x - w / 2 - pad,
      x1 = x + w / 2 + pad,
      y0 = y - h / 2 - pad,
      y1 = y + h / 2 + pad;
    for (const p of [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x, y],
    ])
      if (!inside(loops, ...p)) return false;
    // Any boundary entering the label rectangle invalidates it, including holes.
    for (const ring of loops)
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        let lo = 0,
          hi = 1,
          hit = true;
        for (const [d, v0, v1, origin] of [
          [b[0] - a[0], x0, x1, a[0]],
          [b[1] - a[1], y0, y1, a[1]],
        ]) {
          if (Math.abs(d) < 1e-12) {
            if (origin < v0 || origin > v1) {
              hit = false;
              break;
            }
          } else {
            const t0 = (v0 - origin) / d,
              t1 = (v1 - origin) / d;
            lo = Math.max(lo, Math.min(t0, t1));
            hi = Math.min(hi, Math.max(t0, t1));
            if (lo > hi) {
              hit = false;
              break;
            }
          }
        }
        if (hit) return false;
      }
    return true;
  }
  // Only for a NEW project: propose short paint numbers using measured glyph
  // demand, then verify the actual digits. Never sacrifice a readable field.
  function initialLabelNumbers(
    a,
    g,
    cm,
    palette,
    numberById,
    px,
    measure,
    minFontPt,
    baseline,
  ) {
    const num = Object.fromEntries(
      palette.map((p, i) => [i, numberById[p.id]]),
    );
    const original =
      baseline || labels(a, g, cm, num, px, measure, {}, minFontPt);
    const before = original.filter((l) => l.unresolved).length;
    const unchanged = {
      numberById,
      labels: original,
      before,
      after: before,
      accepted: false,
    };
    if (!before || new Set(palette.map((p) => p.id)).size <= 9)
      return unchanged;
    const trial = (value) =>
      labels(
        a,
        g,
        cm,
        Object.fromEntries(palette.map((_, i) => [i, value])),
        px,
        measure,
        {},
        minFontPt,
      );
    const one = trial(1),
      two = trial(22),
      gains = new Map();
    for (const f of a.fields)
      if (!one[f.id].unresolved && two[f.id].unresolved) {
        const id = palette[f.color].id;
        gains.set(id, (gains.get(id) || 0) + 1);
      }
    const ids = [...new Set(palette.map((p) => p.id))].sort(
      (a, b) =>
        (gains.get(b) || 0) - (gains.get(a) || 0) ||
        numberById[a] - numberById[b],
    );
    const numbers = Object.values(numberById).sort((a, b) => a - b);
    const candidate = Object.fromEntries(ids.map((id, i) => [id, numbers[i]]));
    const candidateNum = Object.fromEntries(
      palette.map((p, i) => [i, candidate[p.id]]),
    );
    const checked = labels(a, g, cm, candidateNum, px, measure, {}, minFontPt);
    const after = checked.filter((l) => l.unresolved).length;
    if (
      after >= before ||
      checked.some((l, i) => l.unresolved && !original[i].unresolved)
    )
      return unchanged;
    return {
      numberById: candidate,
      labels: checked,
      before,
      after,
      accepted: true,
    };
  }
  function labelIndicator(text, font, angle = 0) {
    return /^(6|9)$/.test(String(text)) && Math.abs(angle % 360) > 1e-8
      ? {
          x: -0.18 * font,
          y: 0.55 * font,
          width: 0.36 * font,
          height: 0.06 * font,
        }
      : null;
  }
  function labelMetrics(text, font, measure, angle = 0) {
    const size = measure(text, font),
      mark = labelIndicator(text, font, angle);
    return mark
      ? {
          width: Math.max(size.width, mark.width),
          height: Math.max(size.height, 2 * (mark.y + mark.height)),
        }
      : size;
  }
  function numberLabelSVG(l, color) {
    const mark = labelIndicator(l.text, l.font, l.angle);
    const text = String(l.text).replace(
      /[<>&"]/g,
      (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c],
    );
    return `<g transform="translate(${l.x} ${l.y}) rotate(${l.angle || 0})" fill="${color}"><text x="0" y="0" font-size="${l.font}">${text}</text>${mark ? `<rect data-number-indicator="true" x="${mark.x}" y="${mark.y}" width="${mark.width}" height="${mark.height}"/>` : ""}</g>`;
  }
  function* rankedLabelPixels(points, distances) {
    // Enumerate exactly the stable descending sort, but stop as soon as the
    // placement has enough separated candidates. Ordinals preserve original
    // traversal order on ties (which is not necessarily pixel index order).
    if (
      points.length < 256 ||
      points.some((p) => !Number.isFinite(distances[p]))
    ) {
      yield* points.sort((p, q) => distances[q] - distances[p]);
      return;
    }
    const heap = Uint32Array.from(points, (_, i) => i),
      higher = (a, b) =>
        distances[points[a]] > distances[points[b]] ||
        (distances[points[a]] === distances[points[b]] && a < b),
      down = (from, size) => {
        const value = heap[from];
        let i = from;
        for (let child = i * 2 + 1; child < size; child = i * 2 + 1) {
          if (child + 1 < size && higher(heap[child + 1], heap[child])) child++;
          if (!higher(heap[child], value)) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = value;
      };
    for (let i = Math.floor(heap.length / 2) - 1; i >= 0; i--)
      down(i, heap.length);
    for (let size = heap.length; size;) {
      yield points[heap[0]];
      heap[0] = heap[--size];
      if (size) down(0, size);
    }
  }
  function labels(
    a,
    g,
    cm,
    num,
    px,
    measure,
    overrides = {},
    minFontPt = 6,
    selected = null,
  ) {
    // Font metrics depend on text/font within one synchronous placement, not
    // on candidate coordinates or rotation. Never reuse across calls/fonts.
    const originalMeasure = measure,
      metrics = new Map();
    measure = (text, font) => {
      let sizes = metrics.get(text);
      if (!sizes) metrics.set(text, (sizes = new Map()));
      if (!sizes.has(font)) sizes.set(font, originalMeasure(text, font));
      return sizes.get(font);
    };
    const result = [];
    for (let r = 0; r < a.n; r++) {
      if (selected && !selected.has(r)) continue;
      const p = a.pos[r],
        text = String(num[cm[p]]),
        fontMin = (clamp(minFontPt, 4, 12) / 72) * 2.54 * px,
        fontMax = Math.min(px * 0.6, Math.max(fontMin, a.best[r])),
        o = overrides[r],
        candidates = o
          ? [[o.x, o.y]]
          : [[(p % a.W) + 0.5, Math.floor(p / a.W) + 0.5]];
      let chosen = null;
      if (!o) {
        const best = [];
        for (let q = a.off[r]; q < a.off[r + 1]; q++) {
          const i = a.od[q];
          if (a.D[i] >= fontMin * 0.5) best.push(i);
        }
        for (const i of rankedLabelPixels(best, a.D)) {
          const x = (i % a.W) + 0.5,
            y = Math.floor(i / a.W) + 0.5;
          if (
            candidates.every(
              (p) => Math.hypot(x - p[0], y - p[1]) > fontMin * 0.5,
            )
          )
            candidates.push([x, y]);
          if (candidates.length >= 24) break;
        }
      }
      const fonts = [];
      for (let f = fontMax; f > fontMin; f -= Math.max(0.2, px * 0.03))
        fonts.push(f);
      fonts.push(fontMin);
      for (const font of fonts) {
        if (chosen) break;
        for (const [x, y] of candidates) {
          for (const angle of [0, 90]) {
            const size = labelMetrics(text, font, measure, angle),
              width = angle ? size.height : size.width,
              height = angle ? size.width : size.height;
            if (labelFits(g.paths[r], x, y, width, height, (0.15 * px) / 10)) {
              chosen = {
                r,
                text,
                x,
                y,
                font,
                width,
                height,
                angle,
              };
              break;
            }
          }
          if (chosen) break;
        }
      }
      // Pixel-centre sampling can miss a valid glyph in an even-width neck.
      // Search subpixel placements only after ordinary positions fail. This
      // changes neither contours nor the minimum font/margin.
      if (!chosen && !o) {
        const font = fontMin;
        search: for (const [cx, cy] of candidates)
          for (const dx of [0, -0.5, 0.5])
            for (const dy of [0, -0.5, 0.5]) {
              if (dx === 0 && dy === 0) continue;
              const x = cx + dx,
                y = cy + dy;
              for (const angle of [0, 90]) {
                const size = labelMetrics(text, font, measure, angle),
                  width = angle ? size.height : size.width,
                  height = angle ? size.width : size.height;
                if (
                  labelFits(g.paths[r], x, y, width, height, (0.15 * px) / 10)
                ) {
                  chosen = { r, text, x, y, font, width, height, angle };
                  break search;
                }
              }
            }
      }
      // Exhaust the cheap axis-aligned search before checking a denser set of
      // centres and feature-axis orientations. Every accepted placement still
      // passes the exact polygon-with-holes test, with unchanged font and pad.
      if (!chosen && !o) {
        const size = labelMetrics(text, fontMin, measure),
          points = [];
        let sx = 0,
          sy = 0,
          sxx = 0,
          syy = 0,
          sxy = 0;
        const area = a.off[r + 1] - a.off[r];
        for (let q = a.off[r]; q < a.off[r + 1]; q++) {
          const i = a.od[q],
            x = (i % a.W) + 0.5,
            y = Math.floor(i / a.W) + 0.5;
          sx += x;
          sy += y;
          sxx += x * x;
          syy += y * y;
          sxy += x * y;
          // Later candidates move by half a pixel in each axis. A strict
          // centre-distance filter would exclude valid even-width regions.
          if (a.D[i] >= Math.min(size.width, size.height) / 2 - Math.SQRT1_2)
            points.push(i);
        }
        const centres = [];
        for (const i of rankedLabelPixels(points, a.D)) {
          const x = (i % a.W) + 0.5,
            y = Math.floor(i / a.W) + 0.5;
          if (
            centres.every(
              (p) =>
                Math.hypot(p[0] - x, p[1] - y) > Math.max(0.5, fontMin / 4),
            )
          )
            centres.push([x, y]);
          if (centres.length >= 128) break;
        }
        const axis =
          (Math.atan2(
            2 * (sxy - (sx * sy) / area),
            sxx - (sx * sx) / area - syy + (sy * sy) / area,
          ) *
            90) /
          Math.PI;
        extended: for (const angle of [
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
          const size = labelMetrics(text, fontMin, measure, angle),
            rad = (angle * Math.PI) / 180,
            c = Math.cos(rad),
            s = Math.sin(rad);
          const loops = g.paths[r].map((ring) =>
            ring.map(([x, y]) => [c * x + s * y, -s * x + c * y]),
          );
          for (const [cx, cy] of centres)
            for (const dx of [0, -0.5, 0.5])
              for (const dy of [0, -0.5, 0.5]) {
                const x = cx + dx,
                  y = cy + dy;
                if (
                  labelFits(
                    loops,
                    c * x + s * y,
                    -s * x + c * y,
                    size.width,
                    size.height,
                    (0.15 * px) / 10,
                  )
                ) {
                  chosen = {
                    r,
                    text,
                    x,
                    y,
                    font: fontMin,
                    width: size.width,
                    height: size.height,
                    angle,
                  };
                  break extended;
                }
              }
        }
      }
      if (chosen) {
        const size = labelMetrics(text, fontMin, measure, chosen.angle),
          width = size.width,
          height = size.height,
          rad = (chosen.angle * Math.PI) / 180,
          c = Math.cos(rad),
          s = Math.sin(rad),
          loops = g.paths[r].map((ring) =>
            ring.map(([x, y]) => [c * x + s * y, -s * x + c * y]),
          );
        let low = 0.15,
          high = 2.15;
        for (let n = 0; n < 8; n++) {
          const m = (low + high) / 2;
          if (
            labelFits(
              loops,
              c * chosen.x + s * chosen.y,
              -s * chosen.x + c * chosen.y,
              width,
              height,
              (m * px) / 10,
            )
          )
            low = m;
          else high = m;
        }
        chosen.fitMarginMm = low - 0.15;
      }
      result.push(
        chosen || {
          r,
          text,
          x: (p % a.W) + 0.5,
          y: Math.floor(p / a.W) + 0.5,
          font: fontMin,
          unresolved: true,
        },
      );
    }
    return result;
  }
  // One disjoint batch; callers remeasure actual glyphs after rebuilding geometry.
  // Semantic regions may only simplify similar shades inside the same class.
  // Their visible outer boundaries and manually protected fields remain intact.
  function mergeUnreadable(
    cm,
    a,
    palette,
    failed,
    protect,
    maxDelta = Infinity,
    maxPixels = Infinity,
    pri = null,
    originalCM = null,
    geometryOptions = null,
  ) {
    if (geometryOptions)
      return reduceGeometry(cm, a.W, a.H, palette, {
        ...geometryOptions,
        pri,
        protect,
        originalCM: originalCM || cm.slice(),
        failedFields: failed,
        maxChangedPixels: maxPixels,
        maxFacets: a.n,
        maxMergeDelta: Math.min(geometryOptions.maxMergeDelta ?? 32, maxDelta),
      });
    const locked = new Uint8Array(a.n),
      moved = new Uint8Array(a.n),
      recipient = new Uint8Array(a.n),
      tag = new Uint8Array(a.n),
      manual = new Uint8Array(a.n);
    for (const f of a.fields) {
      locked[f.id] = f.priority >= 7 ? 1 : 0;
      if (pri && f.priority >= 7) {
        let uniform = true;
        for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++)
          if (pri[a.od[q]] !== f.priority) {
            uniform = false;
            break;
          }
        if (uniform) {
          locked[f.id] = 0;
          tag[f.id] = f.priority;
        }
      }
      if (protect)
        for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++)
          if (protect[a.od[q]]) {
            locked[f.id] = 1;
            manual[f.id] = 1;
            break;
          }
    }
    let merged = 0,
      pixels = 0;
    const labs = palette.map((p) => p.l || lab(p.c));
    const pending = [...new Set(failed)]
      .map((id) => a.fields[id])
      .filter(Boolean)
      .sort((a, b) => a.area - b.area || a.id - b.id);
    for (const f of pending) {
      if (
        locked[f.id] ||
        moved[f.id] ||
        recipient[f.id] ||
        pixels + f.area > maxPixels
      )
        continue;
      let target = null,
        best = Infinity;
      for (const [id, contact] of f.neighbors) {
        if (moved[id] || tag[id] !== tag[f.id]) continue;
        if (locked[id] && !(pri && !manual[id] && !tag[id])) continue;
        const n = a.fields[id],
          d = delta2(labs[f.color], labs[n.color]);
        if (d > maxDelta * maxDelta) continue;
        if (tag[f.id] && d > 24 * 24) continue;
        if (pri || protect) {
          let safe = true;
          for (let q = a.off[f.id]; q < a.off[f.id + 1] && safe; q++) {
            const p = a.od[q],
              x = p % a.W;
            if (
              tag[f.id] &&
              originalCM &&
              delta2(labs[originalCM[p]], labs[n.color]) > 24 * 24
            ) {
              safe = false;
              break;
            }
            for (const v of [
              x ? p - 1 : -1,
              x < a.W - 1 ? p + 1 : -1,
              p >= a.W ? p - a.W : -1,
              p + a.W < cm.length ? p + a.W : -1,
            ])
              if (
                v >= 0 &&
                (((pri?.[p] >= 7 || pri?.[v] >= 7) && pri?.[v] !== pri?.[p]) ||
                  protect?.[p] ||
                  protect?.[v]) &&
                cm[v] !== cm[p] &&
                cm[v] === n.color
              ) {
                safe = false;
                break;
              }
          }
          if (!safe) continue;
        }
        const cost = d / (1 + contact / Math.sqrt(f.area));
        if (cost < best) {
          best = cost;
          target = n;
        }
      }
      if (!target) continue;
      for (let q = a.off[f.id]; q < a.off[f.id + 1]; q++)
        cm[a.od[q]] = target.color;
      moved[f.id] = 1;
      recipient[target.id] = 1;
      merged++;
      pixels += f.area;
    }
    return { merged, pixels };
  }
  function paintId(p) {
    return (
      p.id ||
      "paint-" + p.c.map((v) => v.toString(16).padStart(2, "0")).join("")
    );
  }
  function initialPaintNumbers(a, palette) {
    const demand = new Map();
    for (const f of a.fields) {
      const id = paintId(palette[f.color]);
      demand.set(
        id,
        (demand.get(id) || 0) +
          (f.priority >= 3 ? 20 : 1) / (1 + a.best[f.id] ** 2),
      );
    }
    const ids = [...new Set(palette.map(paintId))].sort(
      (a, b) =>
        (demand.get(b) || 0) - (demand.get(a) || 0) || a.localeCompare(b),
    );
    return Object.fromEntries(ids.map((id, i) => [id, i + 1]));
  }
  function stableNumbers(palette, previous = {}) {
    const result = Object.assign(
      Object.create(null),
      Object.fromEntries(
        Object.entries(previous).filter(
          ([, v]) => Number.isInteger(v) && v > 0 && v < 100000,
        ),
      ),
    );
    let next = Math.max(0, ...Object.values(result)) + 1;
    palette
      .map((p, i) => i)
      .sort((a, b) => palette[b].l[0] - palette[a].l[0])
      .forEach((i) => {
        if (!result[palette[i].id]) result[palette[i].id] = next++;
      });
    return result;
  }
  function pathData(loops) {
    return loops
      .map(
        (p) =>
          "M" +
          p.map((v) => v.map((x) => +x.toFixed(3)).join(" ")).join("L") +
          "Z",
      )
      .join("");
  }
  function expandGrid(grid, W, H, scale, Type = Int32Array) {
    const out = new Type(W * H * scale * scale),
      w = W * scale;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++)
        out.fill(
          grid[y * W + x],
          y * scale * w + x * scale,
          y * scale * w + (x + 1) * scale,
        );
      for (let j = 1; j < scale; j++)
        out.copyWithin((y * scale + j) * w, y * scale * w, (y * scale + 1) * w);
    }
    return out;
  }
  function distanceGrid(id, W, H) {
    const D = new Float32Array(id.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        D[i] =
          !x ||
          !y ||
          x === W - 1 ||
          y === H - 1 ||
          id[i] !== id[i - 1] ||
          id[i] !== id[i + 1] ||
          id[i] !== id[i - W] ||
          id[i] !== id[i + W]
            ? 0.5
            : 1e6;
        if (x) D[i] = Math.min(D[i], D[i - 1] + 1);
        if (y) {
          D[i] = Math.min(D[i], D[i - W] + 1);
          if (x) D[i] = Math.min(D[i], D[i - W - 1] + Math.SQRT2);
          if (x < W - 1) D[i] = Math.min(D[i], D[i - W + 1] + Math.SQRT2);
        }
      }
    for (let y = H - 1; y >= 0; y--)
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        if (x < W - 1) D[i] = Math.min(D[i], D[i + 1] + 1);
        if (y < H - 1) {
          D[i] = Math.min(D[i], D[i + W] + 1);
          if (x) D[i] = Math.min(D[i], D[i + W - 1] + Math.SQRT2);
          if (x < W - 1) D[i] = Math.min(D[i], D[i + W + 1] + Math.SQRT2);
        }
      }
    return D;
  }
  // Advisory topology of brush-sized interiors, not a physical paintability proof.
  // Small cores and short pinches do not qualify as two substantial lobes.
  function narrowNeckMetrics(a, px, brushMm, details = null) {
    const N = a.id.length,
      W = a.W,
      radius = (brushMm * px) / 20,
      minCorePixels = Math.ceil(
        Math.max(6.45, 4 * brushMm ** 2) * (px / 10) ** 2,
      ),
      owner = new Int32Array(N),
      queue = new Int32Array(N),
      fields = [-1],
      count = new Uint32Array(a.n);
    const neighbors = (p, visit) => {
      if (p % W) visit(p - 1);
      if (p % W < W - 1) visit(p + 1);
      if (p >= W) visit(p - W);
      if (p + W < N) visit(p + W);
    };
    for (let seed = 0; seed < N; seed++) {
      if (owner[seed] || a.D[seed] < radius) continue;
      const component = fields.length,
        field = a.id[seed];
      let head = 0,
        tail = 1;
      queue[0] = seed;
      owner[seed] = component;
      while (head < tail) {
        const p = queue[head++];
        neighbors(p, (q) => {
          if (!owner[q] && a.id[q] === field && a.D[q] >= radius) {
            owner[q] = component;
            queue[tail++] = q;
          }
        });
      }
      if (tail >= minCorePixels) {
        fields.push(field);
        count[field]++;
      } else for (let j = 0; j < tail; j++) owner[queue[j]] = -1;
    }
    if (!count.some((n) => n > 1)) return count;
    const parent = Int32Array.from(fields, (_, i) => i),
      distance = new Uint32Array(N),
      shortGap = (2 * brushMm * px) / 10;
    const root = (id) => {
      while (parent[id] !== id) {
        parent[id] = parent[parent[id]];
        id = parent[id];
      }
      return id;
    };
    let head = 0,
      tail = 0;
    for (let p = 0; p < N; p++)
      if (owner[p] > 0 && count[a.id[p]] > 1) queue[tail++] = p;
    // Multi-source bounded geodesic growth joins cores separated only by a
    // short pinch; growth never crosses another paint or changes the raster.
    while (head < tail) {
      const p = queue[head++];
      neighbors(p, (q) => {
        if (a.id[q] !== a.id[p]) return;
        if (owner[q] > 0) {
          if (distance[p] + distance[q] + 1 <= shortGap) {
            const x = root(owner[p]),
              y = root(owner[q]);
            if (x !== y) parent[y] = x;
          }
        } else if (distance[p] + 1 <= Math.ceil(shortGap / 2)) {
          owner[q] = owner[p];
          distance[q] = distance[p] + 1;
          queue[tail++] = q;
        }
      });
    }
    if (details) {
      for (let p = 0; p < N; p++) if (owner[p] > 0) owner[p] = root(owner[p]);
      Object.assign(details, { owner, D: a.D, W: a.W, fields, scale: 1 });
    }
    count.fill(0);
    for (let i = 1; i < fields.length; i++)
      if (root(i) === i) count[fields[i]]++;
    return count;
  }
  // Same topology sampling policy as quality, without glyph/brush-opening work.
  function sampledNarrowNeckMetrics(a, px, brushMm, details = null) {
    const width = (brushMm * px) / 10,
      scale = Math.ceil(2 / width);
    if (
      width > 0 &&
      width < 2 &&
      scale <= 4 &&
      a.W &&
      a.id.length * scale * scale <= 16000000
    ) {
      const W = a.W * scale,
        H = a.H * scale,
        id = expandGrid(a.id, a.W, a.H, scale);
      const result = narrowNeckMetrics(
        { W, H, id, D: distanceGrid(id, W, H), n: a.n },
        px * scale,
        brushMm,
        details,
      );
      if (details) details.scale = scale;
      return result;
    }
    return width >= 2 && a.W
      ? narrowNeckMetrics(a, px, brushMm, details)
      : null;
  }
  // A bounded geodesic proposal on the same pixel cells as brush QA. It is
  // NOT a safety certificate; full source/semantic/glyph/geometry QA follows.
  function terminalTailPatch(a, px, brushMm, id, scale = 1) {
    const f = a.fields[id],
      [x0, y0, x1, y1] = f.bbox,
      w = x1 - x0 + 3,
      h = y1 - y0 + 3,
      W = w * scale,
      H = h * scale;
    if (W * H > 1000000) return new Set();
    const mask = new Uint8Array(w * h);
    for (let j = a.off[id]; j < a.off[id + 1]; j++) {
      const p = a.od[j];
      mask[(Math.floor(p / a.W) - y0 + 1) * w + (p % a.W) - x0 + 1] = 1;
    }
    const grid = scale > 1 ? expandGrid(mask, w, h, scale, Uint8Array) : mask,
      local = facets(grid, W, H),
      distance = new Int32Array(W * H).fill(-1),
      queue = new Int32Array(W * H),
      radius = (brushMm * px * scale) / 20,
      limit = (2 * brushMm * px * scale) / 10;
    let head = 0,
      tail = 0;
    for (let p = 0; p < grid.length; p++)
      if (grid[p] && local.D[p] >= radius) {
        distance[p] = 0;
        queue[tail++] = p;
      }
    if (!tail) return new Set();
    while (head < tail) {
      const p = queue[head++];
      for (const q of [
        p % W ? p - 1 : -1,
        p % W < W - 1 ? p + 1 : -1,
        p - W,
        p + W,
      ])
        if (q >= 0 && q < grid.length && grid[q] && distance[q] < 0) {
          distance[q] = distance[p] + 1;
          queue[tail++] = q;
        }
    }
    const patch = new Set();
    for (let j = a.off[id]; j < a.off[id + 1]; j++) {
      const p = a.od[j],
        x = ((p % a.W) - x0 + 1) * scale,
        y = (Math.floor(p / a.W) - y0 + 1) * scale;
      let far = 0;
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++)
          if (distance[(y + dy) * W + x + dx] > limit) far++;
      if (far >= (scale * scale) / 2) patch.add(p);
    }
    return patch;
  }
  // Additional display labels only. Primary labels and production QA remain 1/field.
  function lobeLabels(a, g, primary, px, brushMm, measure, minFontPt = 4.5) {
    const details = {},
      counts = sampledNarrowNeckMetrics(a, px, brushMm, details),
      result = [];
    if (!counts || !details.owner) return result;
    const { owner, D, W, scale } = details,
      font = (clamp(minFontPt, 4, 12) / 72) * 2.54 * px,
      primaryByField = new Map(primary.map((l) => [l.r, l])),
      positions = new Map();
    const groupAt = (l) =>
      owner[Math.floor(l.y * scale) * W + Math.floor(l.x * scale)];
    for (let p = 0; p < owner.length; p++) {
      const tag = owner[p];
      if (tag <= 0) continue;
      const field = details.fields[tag],
        label = primaryByField.get(field);
      if (
        counts[field] < 2 ||
        !label ||
        label.unresolved ||
        groupAt(label) === tag ||
        D[p] / scale < font * 0.5
      )
        continue;
      if (!positions.has(tag)) positions.set(tag, []);
      positions.get(tag).push(p);
    }
    const overlaps = (l) =>
      [...primary, ...result].some(
        (other) =>
          !other.unresolved &&
          Math.abs(l.x - other.x) <
            (l.width + other.width) / 2 + (0.15 * px) / 10 &&
          Math.abs(l.y - other.y) <
            (l.height + other.height) / 2 + (0.15 * px) / 10,
      );
    for (const [tag, points] of positions) {
      points.sort((p, q) => D[q] - D[p] || p - q);
      const field = details.fields[tag],
        text = primaryByField.get(field).text,
        tried = [];
      search: for (const p of points) {
        const x = ((p % W) + 0.5) / scale,
          y = (Math.floor(p / W) + 0.5) / scale;
        if (tried.some((v) => Math.hypot(x - v[0], y - v[1]) < font * 0.5))
          continue;
        tried.push([x, y]);
        for (const angle of [0, 90]) {
          const size = labelMetrics(text, font, measure, angle),
            width = angle ? size.height : size.width,
            height = angle ? size.width : size.height,
            l = {
              r: field,
              text,
              x,
              y,
              font,
              width,
              height,
              angle,
              repeated: true,
            };
          if (
            !overlaps(l) &&
            labelFits(g.paths[field], x, y, width, height, (0.15 * px) / 10)
          ) {
            result.push(l);
            break search;
          }
        }
        if (tried.length >= 24) break;
      }
    }
    return result;
  }
  // Bounded, continuous Euclidean disk test on the ORIGINAL union of pixel
  // cells. Only suspect whole fields need this; chamfer opening remains a
  // useful advisory metric. A missing sampled center is not a negative proof.
  function pixelCellBrushCore(a, id, px, brushMm, limits = {}) {
    const f = a.fields[id],
      mm = 10 / px,
      radius = brushMm / 2,
      box = f.bbox,
      w = box[2] - box[0] + 1,
      h = box[3] - box[1] + 1,
      pad = 128 * Number.EPSILON * Math.max(1, w * mm, h * mm),
      boxUpper = (Math.min(w, h) * mm) / 2 + pad,
      maxPixels = Math.min(65536, limits.maxBoundaryPixels ?? 65536),
      maxEdges = 8192,
      maxWork = 2000000,
      maxCells = Math.min(2048, limits.maxCells ?? 2048),
      precision = 0.01;
    let visited = 0,
      evaluations = 0,
      bestLower = 0,
      witness = null;
    const result = (status, upper, stopReason) => ({
      status,
      witness,
      clearanceLowerMm: bestLower,
      clearanceUpperMm: status === "fits" ? null : Math.max(0, upper),
      visitedCells: visited,
      distanceEvaluations: evaluations,
      stopReason,
      method: "bounded original pixel-cell Euclidean disk",
    });
    if (boxUpper < radius) return result("tooNarrow", boxUpper, "boundingBox");
    if (!a.W || w * h > maxPixels)
      return result("uncertain", boxUpper, "boundaryBudget");
    const segments = [],
      W = a.W,
      H = a.H,
      belongs = (x, y) =>
        x >= 0 && y >= 0 && x < W && y < H && a.id[y * W + x] === id;
    for (let y = box[1]; y <= box[3]; y++)
      for (let x = box[0]; x <= box[2]; x++)
        if (belongs(x, y)) {
          const u = (x - box[0]) * mm,
            v = (y - box[1]) * mm;
          if (!belongs(x - 1, y)) segments.push([u, v, u, v + mm]);
          if (!belongs(x + 1, y)) segments.push([u + mm, v, u + mm, v + mm]);
          if (!belongs(x, y - 1)) segments.push([u, v, u + mm, v]);
          if (!belongs(x, y + 1)) segments.push([u, v + mm, u + mm, v + mm]);
          if (segments.length > maxEdges)
            return result("uncertain", boxUpper, "boundaryBudget");
        }
    const maxEvaluations = Math.min(
        4097,
        Math.floor(maxWork / Math.max(1, segments.length)),
      ),
      heap = [];
    let discardedUpper = 0;
    function signed(x, y) {
      let d2 = Infinity;
      for (const [x0, y0, x1, y1] of segments) {
        // Axis-aligned pixel-cell edges: exact point/segment distance.
        const dx = x - Math.max(x0, Math.min(x1, x)),
          dy = y - Math.max(y0, Math.min(y1, y));
        d2 = Math.min(d2, dx * dx + dy * dy);
      }
      evaluations++;
      const gx = Math.floor(x / mm) + box[0],
        gy = Math.floor(y / mm) + box[1],
        value = (belongs(gx, gy) ? 1 : -1) * Math.sqrt(d2),
        lower = value - pad;
      bestLower = Math.max(bestLower, lower);
      if (lower >= radius)
        witness = {
          centerMm: [x + box[0] * mm, y + box[1] * mm],
          clearanceLowerMm: lower,
        };
      return value;
    }
    function push(c) {
      let i = heap.length;
      heap.push(c);
      while (i) {
        const parent = (i - 1) >> 1;
        if (heap[parent].upper >= c.upper) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = c;
    }
    function pop() {
      const c = heap[0],
        last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (2 * i + 1 < heap.length) {
          let j = 2 * i + 1;
          if (j + 1 < heap.length && heap[j + 1].upper > heap[j].upper) j++;
          if (heap[j].upper <= last.upper) break;
          heap[i] = heap[j];
          i = j;
        }
        heap[i] = last;
      }
      return c;
    }
    function cell(x0, y0, x1, y1) {
      const reach = Math.hypot(x1 - x0, y1 - y0) / 2,
        upper = Math.min(
          boxUpper,
          signed((x0 + x1) / 2, (y0 + y1) / 2) + reach + pad,
        );
      // Signed distance to a region is 1-Lipschitz, also across holes.
      if (upper >= radius) push({ x0, y0, x1, y1, reach, upper });
      else discardedUpper = Math.max(discardedUpper, upper);
    }
    cell(0, 0, w * mm, h * mm);
    if (!witness && a.pos && evaluations < maxEvaluations) {
      const p = a.pos[id];
      signed(
        ((p % W) - box[0] + 0.5) * mm,
        (Math.floor(p / W) - box[1] + 0.5) * mm,
      );
    }
    while (
      !witness &&
      heap.length &&
      visited < maxCells &&
      evaluations + 2 <= maxEvaluations
    ) {
      const c = pop();
      visited++;
      if (c.reach <= precision) {
        discardedUpper = Math.max(discardedUpper, c.upper);
        continue;
      }
      if (c.x1 - c.x0 >= c.y1 - c.y0) {
        const x = (c.x0 + c.x1) / 2;
        cell(c.x0, c.y0, x, c.y1);
        if (!witness) cell(x, c.y0, c.x1, c.y1);
      } else {
        const y = (c.y0 + c.y1) / 2;
        cell(c.x0, c.y0, c.x1, y);
        if (!witness) cell(c.x0, y, c.x1, c.y1);
      }
    }
    const upper = Math.max(bestLower, discardedUpper, heap[0]?.upper ?? 0),
      status = witness ? "fits" : upper < radius ? "tooNarrow" : "uncertain";
    return result(
      status,
      upper,
      witness
        ? "diskWitness"
        : heap.length
          ? "searchBudget"
          : status === "uncertain"
            ? "measurementPrecision"
            : "exhaustiveBound",
    );
  }
  function quality(a, labels, px, brushMm, options = {}, source = { a, px }) {
    const widthPixels = (brushMm * px) / 10,
      scale = Math.ceil(2 / widthPixels);
    // Evaluate the same pixel-cell geometry on a denser auxiliary lattice.
    // This adds sampling points, not photographic detail; cap temporary memory.
    if (
      widthPixels > 0 &&
      widthPixels < 2 &&
      scale <= 4 &&
      a.W &&
      a.id.length * scale * scale <= 16000000
    ) {
      const W = a.W * scale,
        H = a.H * scale,
        id = expandGrid(a.id, a.W, a.H, scale),
        D = distanceGrid(id, W, H),
        best = new Float32Array(a.n);
      for (let i = 0; i < id.length; i++)
        best[id[i]] = Math.max(best[id[i]], D[i]);
      const fields = a.fields.map((f) => ({
        ...f,
        area: f.area * scale * scale,
        perimeter: f.perimeter * scale,
        bbox: [
          f.bbox[0] * scale,
          f.bbox[1] * scale,
          (f.bbox[2] + 1) * scale - 1,
          (f.bbox[3] + 1) * scale - 1,
        ],
      }));
      const q = quality(
        { W, H, id, D, best, n: a.n, fields },
        labels,
        px * scale,
        brushMm,
        options,
        source,
      );
      q.brushSamplingScale = scale;
      q.brushWidthPixels = widthPixels;
      q.brushMetricMethod = "auxiliary pixel-cell chamfer opening";
      return q;
    }
    const threshold = (brushMm * px) / 20;
    let thin = 0;
    for (const d of a.D) if (d < threshold) thin++;
    // Approximate circular-brush opening, using chamfer distances within each
    // field. Below two pixels per brush width the raster cannot resolve it.
    const reliable = (brushMm * px) / 10 >= 2 && !!a.W;
    const inaccessiblePixels = new Uint32Array(a.n);
    const farPixels = new Uint32Array(a.n),
      farReach = new Float32Array(a.n);
    let inaccessible = null;
    if (reliable) {
      const reach = new Float32Array(a.id.length),
        W = a.W,
        H = a.id.length / W;
      for (let i = 0; i < reach.length; i++)
        reach[i] = a.D[i] >= threshold ? 0 : Infinity;
      const relax = (i, j, cost) => {
        if (a.id[i] === a.id[j]) reach[i] = Math.min(reach[i], reach[j] + cost);
      };
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (x) relax(i, i - 1, 1);
          if (y) {
            relax(i, i - W, 1);
            if (x) relax(i, i - W - 1, Math.SQRT2);
            if (x < W - 1) relax(i, i - W + 1, Math.SQRT2);
          }
        }
      for (let y = H - 1; y >= 0; y--)
        for (let x = W - 1; x >= 0; x--) {
          const i = y * W + x;
          if (x < W - 1) relax(i, i + 1, 1);
          if (y < H - 1) {
            relax(i, i + W, 1);
            if (x) relax(i, i + W - 1, Math.SQRT2);
            if (x < W - 1) relax(i, i + W + 1, Math.SQRT2);
          }
        }
      inaccessible = 0;
      for (let i = 0; i < reach.length; i++)
        // Pixel cells have half-cell extent. Omitting it leaves entire straight
        // rectangle edges falsely unreachable for non-integer brush radii.
        // This corrects lattice phase, not the physical brush diameter.
        if (reach[i] > threshold + 0.5) {
          inaccessible++;
          inaccessiblePixels[a.id[i]]++;
        }
      for (let i = 0; i < reach.length; i++)
        if (Number.isFinite(reach[i]) && reach[i] > (2 * brushMm * px) / 10) {
          farPixels[a.id[i]]++;
          farReach[a.id[i]] = Math.max(farReach[a.id[i]], reach[i]);
        }
      inaccessible /= reach.length;
    }
    const lobes = reliable ? narrowNeckMetrics(a, px, brushMm) : null;
    const mm = 10 / px,
      labelByField = new Map(labels.map((l) => [l.r, l])),
      minArea = options.minAreaMm2 ?? 0,
      limit = options.maxInaccessibleFraction ?? 0.15;
    const fields = a.fields.map((f) => {
      const areaMm2 = f.area * mm * mm,
        fraction = reliable ? inaccessiblePixels[f.id] / f.area : null,
        unresolvedLabel = labelByField.has(f.id)
          ? !!labelByField.get(f.id).unresolved
          : null,
        belowMinArea = areaMm2 + 1e-9 < minArea,
        brushCore =
          reliable && fraction >= 0.99 && 2 * a.best[f.id] * mm < brushMm
            ? pixelCellBrushCore(
                source.a,
                f.id,
                source.px,
                brushMm,
                options.brushCoreLimits,
              )
            : null,
        difficult =
          belowMinArea ||
          unresolvedLabel === true ||
          (fraction !== null && fraction > limit);
      return {
        id: f.id,
        areaMm2,
        perimeterMm: f.perimeter * mm,
        bboxWidthMm: (f.bbox[2] - f.bbox[0] + 1) * mm,
        bboxHeightMm: (f.bbox[3] - f.bbox[1] + 1) * mm,
        maxInscribedDiameterMm: 2 * a.best[f.id] * mm,
        // Keep the sampled maximum and opening unchanged. This certificate
        // answers only whether a disk fits somewhere, not full accessibility.
        brushCore,
        compactness: f.compactness,
        perimeterAreaRatio: (f.perimeter * mm) / areaMm2,
        semanticImportance: f.priority,
        narrowNeck: lobes ? lobes[f.id] > 1 : null,
        substantialBrushCores: lobes ? lobes[f.id] : null,
        terminalTail: reliable
          ? lobes[f.id] === 1 &&
            farPixels[f.id] * mm * mm >= 0.5 * brushMm * brushMm
          : null,
        terminalTailAreaMm2:
          reliable && lobes[f.id] === 1 ? farPixels[f.id] * mm * mm : null,
        terminalTailReachMm: reliable ? farReach[f.id] * mm : null,
        longThinStrip: reliable
          ? 2 * a.best[f.id] * mm < 2 * brushMm &&
            (2 * areaMm2) / (f.perimeter * mm) < brushMm &&
            Math.max(f.bbox[2] - f.bbox[0] + 1, f.bbox[3] - f.bbox[1] + 1) *
              mm >
              2 * Math.sqrt(Math.max(6.45, 4 * brushMm * brushMm))
          : null,
        brushInaccessibleFraction: fraction,
        inaccessibleAreaMm2: reliable
          ? inaccessiblePixels[f.id] * mm * mm
          : null,
        unresolvedLabel,
        belowMinArea,
        difficult,
        // A geometry cost, not a calibrated probability or a skeleton classifier.
        paintabilityCost:
          Math.max(0, minArea / areaMm2 - 1) +
          (fraction ?? 0) * 4 +
          (1 - f.compactness) +
          (unresolvedLabel ? 1 : 0),
      };
    });
    const areas = fields.map((f) => f.areaMm2).sort((a, b) => a - b),
      percentile = (p) =>
        areas.length ? areas[Math.floor((areas.length - 1) * p)] : null;
    return {
      facets: a.n,
      fields,
      difficultFields: fields.filter((f) => f.difficult).length,
      areaMm2: {
        min: percentile(0),
        p10: percentile(0.1),
        p25: percentile(0.25),
        median: percentile(0.5),
      },
      belowAreaMm2: Object.fromEntries(
        [1, 3, 6.45, 10].map((t) => [t, areas.filter((v) => v < t).length]),
      ),
      averageCompactness:
        fields.reduce((s, f) => s + f.compactness, 0) /
        Math.max(1, fields.length),
      widthMetricReliable: reliable,
      brushCoreChecks: Object.fromEntries(
        ["fits", "tooNarrow", "uncertain"].map((status) => [
          status,
          fields.filter((f) => f.brushCore?.status === status).length,
        ]),
      ),
      brushSamplingScale: 1,
      brushEvaluationWidthPixels: widthPixels,
      brushMetricMethod: reliable
        ? "native chamfer opening"
        : "unknown: insufficient sampling or auxiliary memory limit",
      brushInaccessibleFraction: inaccessible,
      brushWidthPixels: (brushMm * px) / 10,
      thinAreaFraction: thin / a.id.length,
      unresolvedLabels: labels.filter((l) => l.unresolved).length,
      labelCoverage: labels.length
        ? labels.filter((l) => !l.unresolved).length / labels.length
        : 1,
    };
  }
  return {
    lab,
    rgb,
    hex,
    random,
    delta2,
    sampleCoordinate,
    paletteKey,
    allowed,
    quantize,
    refineFieldColors,
    sampledNarrowNeckMetrics,
    lobeLabels,
    facets,
    cleanStrips,
    microfieldCleanup,
    semanticNoiseCleanup,
    reduce,
    featureInstances,
    isEyeHighlight,
    evaluateMerge,
    evaluateRegionChange,
    regionSourceEvidence,
    sourceLedger,
    sourceAccountAdmissible,
    terminalTailPatch,
    preservesFeature,
    semanticContrastFailures,
    preservesMeasuredFeatures,
    measuredFeatureGuard,
    reduceGeometry,
    physicalBudget,
    sceneFieldBudget,
    difficultyPreset,
    difficultyDetailPolicy,
    simplifyVisualDetail,
    expertFieldBudget,
    process,
    rdp,
    geometry,
    smoothingAmount,
    smoothLongChain,
    inside,
    labelFits,
    labelIndicator,
    labelMetrics,
    numberLabelSVG,
    initialLabelNumbers,
    labels,
    mergeUnreadable,
    stableNumbers,
    initialPaintNumbers,
    pathData,
    quality,
    pixelCellBrushCore,
  };
}
const PBN = createPBN();
if (typeof module !== "undefined") module.exports = PBN;
