const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
function shape(scale = 1, kind = "neck") {
  const W = 160 * scale,
    H = 80 * scale,
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const xx = Math.floor(x / scale),
        yy = Math.floor(y / scale),
        right = kind === "short" ? 66 : 95;
      const body =
        yy >= 10 &&
        yy < 70 &&
        ((xx >= 10 && xx < 65) || (kind !== "tail" && xx >= right && xx < 150));
      const bridge =
        xx >= 65 &&
        xx < (kind === "tail" ? 70 : right) &&
        (kind === "wide" ? yy >= 35 && yy < 45 : yy === 40);
      if (body || bridge) cm[y * W + x] = 1;
    }
  return {
    W,
    H,
    cm,
    px: 20 * scale,
    brushMm: 1,
    minFontPt: 4.5,
    num: { 0: 1, 1: 2 },
    pal: [
      { c: [80, 80, 80], l: [34, 0, 0] },
      { c: [160, 160, 160], l: [66, 0, 0] },
    ],
  };
}
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    (s, f) => ({ width: s.length * f * 0.7, height: f }),
    {},
    4.5,
  );
  r.quality = P.quality(r.a, r.labels, r.px, 1);
  return r.a.fields.find((f) => f.color === 1).id;
}
test("Long neck between substantial lobes is advisory and physical-scale consistent", () => {
  for (const scale of [1, 2, 3]) {
    const r = shape(scale),
      before = r.cm.slice(),
      id = refresh(r),
      d = Q.diagnose(r);
    assert.equal(r.quality.fields[id].substantialBrushCores, 2);
    assert.equal(r.quality.fields[id].narrowNeck, true);
    assert.ok(d.fields[id].warnings.includes("narrowNeck"));
    assert.deepEqual(d.fields[id].blocking, []);
    assert.equal(Q.terminalTails(r).has(id), false);
    r.protect = new Uint8Array(r.cm.length).fill(1);
    Q.consolidateRegions(
      r,
      (s, f) => ({ width: s.length * f * 0.7, height: f }),
      refresh,
    );
    assert.deepEqual(r.cm, before);
    assert.ok(r.protect.every((v) => v === 1));
  }
});
test("Wide connection, short pinch and short terminal tail are not bottlenecks", () => {
  for (const scale of [1, 2])
    for (const kind of ["wide", "short", "tail"]) {
      const r = shape(scale, kind),
        id = refresh(r);
      assert.equal(
        r.quality.fields[id].narrowNeck,
        false,
        kind + " scale " + scale,
      );
    }
});
test("Insufficient brush sampling is unknown, not a clear topology verdict", () => {
  const r = shape();
  r.px = 1;
  const id = refresh(r);
  assert.equal(r.quality.fields[id].narrowNeck, null);
});
test("Auxiliary lattice preserves the neck decision", () => {
  const r = shape();
  r.px = 10;
  const id = refresh(r);
  assert.equal(r.quality.brushSamplingScale, 2);
  assert.equal(r.quality.fields[id].narrowNeck, true);
});

test("A tiny side island and a ring with another wide route are not bottlenecks", () => {
  for (const kind of ["tiny", "alternate"]) {
    const r = shape();
    for (let y = 0; y < r.H; y++)
      for (let x = 0; x < r.W; x++) {
        if (kind === "tiny" && x >= 95)
          r.cm[y * r.W + x] = y >= 39 && y <= 41 && x < 98 ? 1 : 0;
        if (kind === "alternate" && y >= 10 && y < 20 && x >= 65 && x < 95)
          r.cm[y * r.W + x] = 1;
      }
    const id = refresh(r);
    assert.equal(r.quality.fields[id].narrowNeck, false, kind);
  }
});

test("Repair prefers removing the thin connection and labels both same-paint lobes", () => {
  for (const scale of [1, 2]) {
    const r = shape(scale);
    r.pal[0].l = [50, 0, 0];
    r.pal[1].l = [52, 0, 0];
    refresh(r);
    const before = r.cm.slice(),
      oldCount = r.a.n;
    const step = Q.repairNarrowNecks(r, refresh, {});
    refresh(r);
    assert.equal(
      step.accepted[0]?.operation,
      "split-neck",
      JSON.stringify(step),
    );
    assert.equal(r.a.n, oldCount + 1);
    assert.equal(r.quality.fields.filter((q) => q.narrowNeck).length, 0);
    assert.equal(r.labels.filter((l) => l.unresolved).length, 0);
    assert.equal(r.a.fields.filter((f) => f.color === 1).length, 2);
    assert.equal(
      r.labels.filter(
        (l) => r.a.fields[l.r].color === 1 && String(l.text) === "2",
      ).length,
      2,
    );
    assert.ok(r.cm.some((v, p) => v !== before[p]));
  }
});
test("A strict field budget can select widening instead of adding a field", () => {
  const r = shape();
  r.pal[0].l = [50, 0, 0];
  r.pal[1].l = [52, 0, 0];
  refresh(r);
  r.fieldBudget = { limit: r.a.n };
  const step = Q.repairNarrowNecks(r, refresh, {});
  refresh(r);
  assert.equal(step.accepted[0]?.operation, "widen-neck", JSON.stringify(step));
  assert.equal(
    r.quality.fields.some((q) => q.narrowNeck),
    false,
  );
  assert.equal(r.a.n, r.fieldBudget.limit);
});
test("Neck repair preserves manual components, semantic fields and fidelity budget", () => {
  for (const kind of ["manual", "semantic", "contrast", "budget"]) {
    const r = shape();
    if (kind !== "contrast") {
      r.pal[0].l = [50, 0, 0];
      r.pal[1].l = [52, 0, 0];
    }
    if (kind === "manual") {
      r.protect = new Uint8Array(r.cm.length);
      r.protect[0] = 1;
    }
    if (kind === "semantic") {
      r.pri = new Uint8Array(r.cm.length).fill(12);
    }
    refresh(r);
    if (kind === "semantic") r.a.fields.forEach((f) => (f.priority = 12));
    const before = r.cm.slice(),
      state = kind === "budget" ? { pixels: r.cm.length * 0.08 } : {};
    const step = Q.repairNarrowNecks(r, refresh, state);
    assert.equal(step.accepted.length, 0, kind);
    assert.deepEqual(r.cm, before);
  }
});

test("Final gate rejects lost glyphs and source evidence selects the less damaging repair", () => {
  const r = shape();
  r.pal[0] = { c: [120, 120, 120], l: P.lab([120, 120, 120]) };
  r.pal[1] = { c: [125, 125, 125], l: P.lab([125, 125, 125]) };
  r.sourceRGB = new Uint8Array(r.cm.length * 3).fill(125);
  refresh(r);
  const saved = { ...r, cm: r.cm.slice() };
  const step = Q.repairNarrowNecks(r, refresh, {});
  refresh(r);
  assert.equal(step.accepted[0]?.operation, "widen-neck");
  const target = step.accepted[0].field;
  r.quality.fields[r.a.id[saved.a.pos[target]]].unresolvedLabel = true;
  assert.equal(Q.validateNeckRepair(saved, r, target), false);
});

test("Repair skips the short pinch and chooses the long corridor between core groups", () => {
  const results = [];
  for (let repeat = 0; repeat < 2; repeat++) {
    const r = shape();
    for (let y = 0; y < r.H; y++)
      for (let x = 0; x < r.W; x++) {
        const body =
          y >= 10 &&
          y < 70 &&
          ((x >= 10 && x < 65) || (x >= 66 && x < 90) || (x >= 120 && x < 150));
        r.cm[y * r.W + x] = body || (y === 40 && x >= 65 && x < 120) ? 1 : 0;
      }
    r.pal[0].l = [50, 0, 0];
    r.pal[1].l = [52, 0, 0];
    const id = refresh(r),
      before = r.cm.slice();
    assert.equal(r.quality.fields[id].substantialBrushCores, 2);
    const step = Q.repairNarrowNecks(r, refresh, {});
    assert.equal(
      step.accepted[0]?.operation,
      "split-neck",
      JSON.stringify(step),
    );
    assert.equal(
      r.cm[40 * r.W + 65],
      before[40 * r.W + 65],
      "short pinch retained",
    );
    assert.equal(r.cm[40 * r.W + 105], 0, "long corridor removed");
    refresh(r);
    assert.equal(
      r.quality.fields.some((q) => q.narrowNeck),
      false,
    );
    results.push(Array.from(r.cm));
  }
  assert.deepEqual(results[0], results[1]);
});

test("Component preflight rejects a split over budget without expensive geometry refresh", () => {
  const r = shape();
  r.pal[0].l = [50, 0, 0];
  r.pal[1].l = [52, 0, 0];
  refresh(r);
  r.fieldBudget = { limit: r.a.n };
  let calls = 0;
  const step = Q.repairNarrowNecks(
    r,
    (trial) => {
      calls++;
      refresh(trial);
    },
    {},
  );
  assert.equal(step.accepted[0]?.operation, "widen-neck");
  assert.ok(step.stats.topologyRejected > 0);
  assert.equal(calls, 1);
  assert.equal(step.stats.fullValidations, calls);
});

test("Early budget guard rejects a thin bridge but permits a wide connection", () => {
  for (const kind of ["neck", "wide"]) {
    const base = shape(1, kind),
      pal = [
        { c: [0, 0, 0], l: [0, 0, 0] },
        { c: [125, 125, 125], l: [52, 0, 0] },
        { c: [123, 123, 123], l: [51, 0, 0] },
      ];
    for (let y = 0; y < base.H; y++)
      for (let x = 65; x < 95; x++)
        if (base.cm[y * base.W + x]) base.cm[y * base.W + x] = 2;
    const L = new Float32Array(base.cm.length * 3);
    for (let p = 0; p < base.cm.length; p++) L.set(pal[base.cm[p]].l, p * 3);
    const initial = P.facets(base.cm, base.W, base.H).n;
    const opts = {
      px: 20,
      brushMm: 1,
      budgetOnly: true,
      minFacetPixels: 0,
      maxFacets: initial - 1,
      sourceLabs: L,
      originalCM: base.cm.slice(),
    };
    const old = base.cm.slice(),
      candidate = base.cm.slice();
    P.reduce(old, base.W, base.H, pal, opts);
    const stat = P.reduce(candidate, base.W, base.H, pal, {
      ...opts,
      preventNarrowBridges: true,
    });
    const reference = base.cm.slice();
    const referenceStats = P.reduce(reference, base.W, base.H, pal, {
      ...opts,
      preventNarrowBridges: true,
      bridgeGuardReference: true,
    });
    assert.deepEqual(candidate, reference, "cached decisions match full QA");
    assert.equal(stat.bridgeScannedPixels, referenceStats.bridgeScannedPixels);
    assert.ok(stat.bridgeChecks > 0);
    if (kind === "neck") {
      assert.ok(stat.bridgeCacheHits > 0);
      assert.ok(
        stat.bridgeMeasuredPixels < referenceStats.bridgeMeasuredPixels,
      );
      assert.ok(stat.bridgeRejected > 0);
      assert.deepEqual(candidate, base.cm);
      assert.ok(old.some((c, p) => c !== candidate[p]));
    } else {
      assert.equal(stat.bridgeRejected, 0);
      assert.deepEqual(candidate, old);
    }
  }
});

test("Topology-only sampling matches full brush QA at native and auxiliary scales", () => {
  for (const kind of ["neck", "short", "wide", "tail"]) {
    for (const px of [1, 5, 10, 18.6, 20, 40, 60]) {
      const r = shape(1, kind),
        a = P.facets(r.cm, r.W, r.H);
      const qa = P.quality(a, [], px, 1),
        counts = P.sampledNarrowNeckMetrics(a, px, 1);
      if (!qa.widthMetricReliable) assert.equal(counts, null);
      else
        assert.deepEqual(
          Array.from(counts),
          qa.fields.map((f) => f.substantialBrushCores),
          kind + "/" + px,
        );
    }
  }
});

test("Repeated lobe numbers preserve geometry, primary labels and unresolved QA", () => {
  for (const px of [10, 18.6, 20, 40]) {
    const r = shape();
    r.px = px;
    refresh(r);
    const before = r.cm.slice(),
      primary = structuredClone(r.labels);
    const measure = (text, font) => ({
      width: text.length * font * 0.7,
      height: font,
    });
    const extra = P.lobeLabels(r.a, r.geometry, r.labels, px, 1, measure, 4.5);
    const target = r.a.fields.find((f) => f.color === 1).id;
    assert.equal(extra.filter((l) => l.r === target).length, 1, String(px));
    for (const l of extra) {
      assert.equal(l.text, r.labels.find((p) => p.r === l.r).text);
      assert.ok(
        P.labelFits(
          r.geometry.paths[l.r],
          l.x,
          l.y,
          l.width,
          l.height,
          (0.15 * px) / 10,
        ),
      );
    }
    assert.deepEqual(r.cm, before);
    assert.deepEqual(r.labels, primary);
    r.labels.find((l) => l.r === target).unresolved = true;
    assert.equal(
      P.lobeLabels(r.a, r.geometry, r.labels, px, 1, measure, 4.5).filter(
        (l) => l.r === target,
      ).length,
      0,
    );
  }
});

test("Three substantial lobes receive three copies of the same paint number", () => {
  const r = shape();
  r.W = 230;
  r.H = 80;
  r.cm = new Uint8Array(r.W * r.H);
  for (let y = 10; y < 70; y++)
    for (let x = 10; x < 220; x++)
      if (x < 60 || (x >= 90 && x < 140) || x >= 170 || y === 40)
        r.cm[y * r.W + x] = 1;
  refresh(r);
  const extra = P.lobeLabels(
    r.a,
    r.geometry,
    r.labels,
    r.px,
    1,
    (text, font) => ({ width: font * 0.7 * text.length, height: font }),
    4.5,
  );
  const id = r.a.fields.find((f) => f.color === 1).id;
  assert.equal(extra.filter((l) => l.r === id).length, 2);
  assert.ok(extra.filter((l) => l.r === id).every((l) => l.text === "2"));
});

test("Optional stage tracing preserves the result and reports unknown sampling honestly", () => {
  const data = new Uint8Array(40 * 40 * 4);
  for (let p = 0; p < 1600; p++) {
    data.set(p % 40 < 20 ? [80, 80, 80, 255] : [160, 160, 160, 255], p * 4);
  }
  const opts = { seed: 42, colors: 2, px: 20, minFacetPixels: 16 };
  const plain = P.process(data, 40, 40, opts),
    traced = P.process(data, 40, 40, { ...opts, traceTopology: true });
  assert.deepEqual(traced.cm, plain.cm);
  assert.deepEqual(traced.pal, plain.pal);
  assert.equal(plain.stats.topologyTrace, undefined);
  assert.deepEqual(
    traced.stats.topologyTrace.map((s) => s.stage),
    [
      "quantization",
      "strips",
      "reduction",
      "refinement",
      "semanticNoise",
      "microfields",
      "textureCleanup",
      "visualDetail",
      "fieldBudget",
    ],
  );
  assert.ok(
    traced.stats.topologyTrace.every(
      (s) => s.widthMetricReliable && s.narrowNecks === 0,
    ),
  );
  const unknown = P.process(data, 40, 40, {
    ...opts,
    px: 1,
    traceTopology: true,
  });
  assert.ok(unknown.stats.topologyTrace.every((s) => s.narrowNecks === null));
});
test("Local neck search retains exact full-map path for translated, rotated and multi-core fields", () => {
  for (const scale of [1, 2, 3])
    for (const rotate of [false, true]) {
      const input = shape(scale),
        W = 400 * scale,
        H = 400 * scale,
        cm = new Uint8Array(W * H);
      for (let y = 0; y < input.H; y++)
        for (let x = 0; x < input.W; x++)
          cm[
            (rotate ? x + 40 * scale : y + 40 * scale) * W +
              (rotate ? y + 30 * scale : x + 30 * scale)
          ] = input.cm[y * input.W + x];
      const r = { ...input, W, H, cm };
      r.a = P.facets(cm, W, H);
      const id = r.a.fields.find((f) => f.color === 1).id,
        before = cm.slice();
      assert.deepEqual(
        Q.neckPath(r, id),
        Q.neckPath(r, id, { fullGrid: true }),
      );
      assert(Q.neckPath(r, id)?.length > 0);
      assert.deepEqual(cm, before);
      for (const f of r.a.fields) {
        const fast = Q.terminalTails(r, f.id),
          full = Q.terminalTails(r, f.id, { fullScan: true });
        assert.deepEqual([...fast], [...full]);
        assert.deepEqual(fast.seeds, full.seeds);
      }
    }
});
