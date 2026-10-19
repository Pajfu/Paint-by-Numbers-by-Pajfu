// Manual raster deformation. Automatic semantic priorities intentionally do not
// veto a user's gesture; manual locks and digital topology remain hard gates.
const BoundaryEditing = (() => {
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function nearest(points, p) {
    let best = null;
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        length2 = dx * dx + dy * dy;
      if (!length2) continue;
      const t = Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2),
        ),
        point = [a[0] + t * dx, a[1] + t * dy],
        d = distance(point, p);
      if (!best || d < best.distance)
        best = {
          point,
          distance: d,
          index: j,
          normal: [-dy / Math.sqrt(length2), dx / Math.sqrt(length2)],
        };
    }
    return best;
  }
  function prepare(r, chain, point, radiusMm) {
    if (!chain || chain.left < 0 || chain.right < 0)
      throw Error("Brzeg płótna jest nieruchomy.");
    if (!(
      Number.isFinite(radiusMm) &&
      radiusMm >= 1 &&
      radiusMm <= 30 &&
      Number.isFinite(r.px) &&
      r.px > 0
    ))
      throw Error("Ustaw promień edycji od 1 do 30 mm.");
    const pair = [chain.left, chain.right];
    for (let i = 0; i < r.cm.length; i++)
      if (r.protect?.[i] && pair.includes(r.a.id[i]))
        throw Error(
          "Ta krawędź należy do ręcznie chronionego pola. Najpierw usuń jego ochronę.",
        );
    const grip = nearest(chain.raw, point),
      closed =
        chain.start === chain.end &&
        !(r.geometry?.chains || []).some(
          (c) =>
            c !== chain && (c.start === chain.start || c.end === chain.start),
        );
    if (!grip) throw Error("Nie znaleziono krawędzi.");
    const anchors = closed ? [] : [chain.raw[0], chain.raw.at(-1)];
    if (anchors.some((p) => distance(p, grip.point) < 2))
      throw Error(
        "Węzeł łączący krawędzie jest nieruchomy. Chwyć dalej od narożnika.",
      );
    const radius = (radiusMm * r.px) / 10,
      span = Math.max(2, Math.ceil(radius / 4)),
      a = chain.raw[Math.max(0, grip.index - span)],
      b = chain.raw[Math.min(chain.raw.length - 1, grip.index + span)],
      length = distance(a, b),
      normal =
        length > 0
          ? [-(b[1] - a[1]) / length, (b[0] - a[0]) / length]
          : grip.normal,
      frozen = new Set();
    // A pair can meet along several separate chains. Grabbing one must not
    // translate another nearby interface of the same two fields.
    for (const other of r.geometry?.chains || []) {
      if (
        other === chain ||
        !pair.includes(other.left) ||
        !pair.includes(other.right)
      )
        continue;
      for (let j = 1; j < other.raw.length; j++) {
        const p = other.raw[j - 1],
          q = other.raw[j],
          x = Math.min(p[0], q[0]),
          y = Math.min(p[1], q[1]);
        const cells =
          p[0] === q[0]
            ? [y * r.W + x - 1, y * r.W + x]
            : [(y - 1) * r.W + x, y * r.W + x];
        cells.forEach((i) => frozen.add(i));
      }
    }
    return {
      pair,
      colors: pair.map((id) => r.a.fields[id].color),
      center: grip.point,
      normal,
      radius,
      anchors,
      frozen,
      W: r.W,
      H: r.H,
      ids: r.a.id,
      cm: r.cm,
    };
  }
  function displacement(g, delta) {
    // Compact C2 bump. Limit movement to R/3: the free displacement map has
    // Jacobian > 0 (max radial derivative < 1.72/R), so it cannot fold itself.
    const amount = Math.max(
      -g.radius / 3,
      Math.min(g.radius / 3, delta[0] * g.normal[0] + delta[1] * g.normal[1]),
    );
    return [amount * g.normal[0], amount * g.normal[1]];
  }
  function weight(g, p) {
    const u = distance(p, g.center) / g.radius;
    return u >= 1 ? 0 : (1 - u * u) ** 3;
  }
  function preview(g, p, delta) {
    const d = displacement(g, delta),
      w = weight(g, p);
    if (g.anchors.some((a) => distance(a, p) <= 2)) return p;
    return [p[0] + d[0] * w, p[1] + d[1] * w];
  }
  function deform(g, delta) {
    const { W, H, pair, ids, colors } = g,
      d = displacement(g, delta),
      cm = g.cm.slice(),
      changes = new Map(),
      reach = g.radius + Math.hypot(...d) + 2,
      box = [
        Math.max(1, Math.floor(g.center[0] - reach)),
        Math.max(1, Math.floor(g.center[1] - reach)),
        Math.min(W - 2, Math.ceil(g.center[0] + reach)),
        Math.min(H - 2, Math.ceil(g.center[1] + reach)),
      ];
    const inside = (i) => pair.includes(ids[i]);
    for (let y = box[1]; y <= box[3]; y++)
      for (let x = box[0]; x <= box[2]; x++) {
        const i = y * W + x,
          p = [x + 0.5, y + 0.5];
        if (
          !inside(i) ||
          g.frozen.has(i) ||
          !weight(g, p) ||
          g.anchors.some((a) => distance(a, p) <= 2)
        )
          continue;
        // Keep the complete one-cell neighborhood of third fields/junctions fixed.
        let fixed = false;
        for (let Y = -1; Y <= 1; Y++)
          for (let X = -1; X <= 1; X++)
            if (!inside(i + Y * W + X)) fixed = true;
        if (fixed) continue;
        let q = p;
        for (let k = 0; k < 20; k++) {
          const w = weight(g, q);
          q = [p[0] - d[0] * w, p[1] - d[1] * w];
        }
        const X = Math.floor(q[0]),
          Y = Math.floor(q[1]);
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const source = Y * W + X,
          target = ids[source];
        if (!pair.includes(target) || target === ids[i]) continue;
        changes.set(i, target);
        cm[i] = colors[pair.indexOf(target)];
      }
    return { cm, changes, box, displacement: d };
  }
  function validate(g, candidate) {
    const { W, H, ids, pair } = g,
      { changes, box } = candidate;
    if (!changes.size)
      return {
        ok: false,
        reason:
          "Ruch jest mniejszy niż dokładność tego wzoru. Przesuń krawędź nieco dalej.",
      };
    const next = (i) => (changes.has(i) ? changes.get(i) : ids[i]);
    const fail = () => ({
      ok: false,
      reason:
        "Ten ruch rozdzieliłby pole, utworzył dziurę lub naruszył inne połączenie. Zmniejsz ruch albo promień.",
    });
    // Connectivity is checked on component IDs, never just palette indices.
    const seen = new Uint8Array(ids.length),
      queue = new Int32Array(ids.length);
    for (const id of pair) {
      let seed = -1,
        count = 0;
      for (let i = 0; i < ids.length; i++)
        if (next(i) === id) {
          count++;
          seed = i;
        }
      if (seed < 0) return fail();
      let head = 0,
        tail = 1;
      queue[0] = seed;
      seen[seed] = 1;
      while (head < tail) {
        const i = queue[head++],
          x = i % W;
        for (const j of [x ? i - 1 : -1, x + 1 < W ? i + 1 : -1, i - W, i + W])
          if (j >= 0 && j < ids.length && !seen[j] && next(j) === id) {
            seen[j] = 1;
            queue[tail++] = j;
          }
      }
      if (tail !== count) return fail();
    }
    // Euler number of 4-connected foreground (8-connected background).
    // Its local delta detects new/removed holes without scanning the complement.
    const euler = (a, id) => {
      const bits = a.map((v) => +(v === id)),
        n = bits.reduce((a, b) => a + b, 0);
      return n === 1
        ? 1
        : n === 3
          ? -1
          : n === 2 && bits[0] === bits[3] && bits[1] === bits[2]
            ? 2
            : 0;
    };
    const deltaEuler = [0, 0];
    for (let y = Math.max(0, box[1] - 1); y <= Math.min(H - 2, box[3]); y++)
      for (let x = Math.max(0, box[0] - 1); x <= Math.min(W - 2, box[2]); x++) {
        const i = y * W + x,
          cells = [i, i + 1, i + W, i + W + 1],
          before = cells.map((j) => ids[j]),
          after = cells.map(next);
        const cross = (a) => a[0] === a[3] && a[1] === a[2] && a[0] !== a[1];
        if (cross(after) && !cross(before)) return fail();
        pair.forEach(
          (id, k) => (deltaEuler[k] += euler(after, id) - euler(before, id)),
        );
      }
    if (deltaEuler.some((n) => n !== 0)) return fail();
    // A distinct island using the same paint must not silently join this field.
    for (const [i, id] of changes)
      for (const j of [i - 1, i + 1, i - W, i + W])
        if (!pair.includes(ids[j]) && candidate.cm[j] === candidate.cm[i])
          return fail();
    return { ok: true };
  }
  return { nearest, prepare, displacement, preview, deform, validate };
})();
if (typeof module !== "undefined" && module.exports)
  module.exports = BoundaryEditing;
