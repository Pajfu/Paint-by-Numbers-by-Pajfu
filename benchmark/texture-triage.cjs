// Read-only triage of an existing prepared raster and its native consolidation.
// No quantization, new image generation, contour fitting, gallery or production
// algorithm changes. Private per-field lineage stays in ignored outputs.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  os = require("node:os"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js"),
  Brush = require("../src/engine/contours/brush-core.cjs"),
  Measure = require("../src/engine/contours/geometry-measure.cjs"),
  { chromium } = require("playwright");
const input = process.argv[2],
  key = process.argv[3];
if (!input || !key || !/^[a-z0-9-]+$/.test(key))
  throw Error("Usage: PRIVATE_RESULT scalar-output-key");
const original = JSON.parse(fs.readFileSync(input)),
  saved = original.result;
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
function sampleMask(mask, W, H, px, brushMm) {
  return [2, 4, 8].map((scale) => {
    const w = W * scale,
      h = H * scale,
      cm = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        cm[y * w + x] = mask[Math.floor(y / scale) * W + Math.floor(x / scale)];
    const a = P.facets(cm, w, h),
      id = a.fields.find((v) => v.color === 1).id,
      q = P.quality(a, [], px * scale, brushMm).fields[id];
    return {
      scale,
      widthMm: q.maxInscribedDiameterMm,
      inaccessibleFraction: q.brushInaccessibleFraction,
      whole:
        q.brushInaccessibleFraction >= 0.99 &&
        q.maxInscribedDiameterMm < brushMm,
    };
  });
}
const selected = Object.fromEntries(
  [
    "W",
    "H",
    "px",
    "size",
    "land",
    "pri",
    "protect",
    "pal",
    "originalCM",
    "sourceRGB64",
    "brushMm",
    "minFontPt",
    "smoothing",
    "toleranceMm",
    "numberById",
    "semanticEvidence",
    "fieldBudget",
  ].map((k) => [k, saved[k]]),
);
selected.cm = saved.repairReferenceCM;
assert.equal(
  selected.cm?.length,
  saved.W * saved.H,
  "Snapshot needs the pre-consolidation repair reference",
);
const expected = {
  before: original.summary.beforeConsolidation,
  after: saved.productionRepair.initial,
  operations: saved.productionRepair.accepted.map((v) => ({
    operation: v.operation,
    pixels: v.pixels,
    problemBefore: v.problemBefore,
  })),
  final: {
    fields: original.summary.fields,
    missing: original.summary.unresolved,
  },
};
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const hostBefore = os.freemem();
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const out = path.join("benchmark", "outputs", key),
      cacheFile = path.join(out, "native-replay-private.json"),
      bundleHash = hash(fs.readFileSync("malowanie-po-numerach.html")),
      inputHash = hash(fs.readFileSync(input)),
      reuse = process.argv.includes("--sampling-only"),
      cached = reuse ? JSON.parse(fs.readFileSync(cacheFile)) : null;
    if (cached) {
      assert.equal(cached.htmlHash, bundleHash);
      assert.equal(cached.inputHash, inputHash);
    }
    const result = cached
      ? cached.result
      : await page.evaluate(
          async ({ selected, expected, finalCM }) => {
            const start = performance.now(),
              r = decodeResult(selected),
              preCM = r.cm.slice(),
              context = new OffscreenCanvas(1, 1).getContext("2d"),
              measure = (text, font) => {
                context.font = font + "px sans-serif";
                const m = context.measureText(text);
                return {
                  width: m.width,
                  height: Math.max(
                    font,
                    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
                  ),
                };
              };
            r.repairReferenceCM = preCM.slice();
            rf(r);
            if (
              r.a.n !== expected.before.fields ||
              r.quality.unresolvedLabels !== expected.before.unresolved
            )
              throw Error(
                "Snapshot does not reconstruct the recorded pre-consolidation QA",
              );
            const qaMs = performance.now() - start,
              pre = {
                a: r.a,
                quality: r.quality,
                diagnosis: Paintability.diagnose(r),
              },
              features = PBN.featureInstances(r),
              owners = new Int32Array(r.cm.length),
              sourceLabs = new Map(),
              ledger = PBN.sourceLedger(r),
              pixels = (f) => r.a.od.subarray(r.a.off[f.id], r.a.off[f.id + 1]);
            for (const f of features)
              if (f.kind === 3 && f.supported)
                for (const p of f.pixels) owners[p] = f.id;
            const owner = (f) => {
                const ps = pixels(f),
                  first = owners[ps[0]];
                return first && ps.every((p) => owners[p] === first)
                  ? first
                  : 0;
              },
              locked = (f) => pixels(f).some((p) => !!r.protect?.[p]),
              source = (p) => {
                if (!sourceLabs.has(p))
                  sourceLabs.set(
                    p,
                    Float32Array.from(
                      PBN.lab(
                        Array.from(r.sourceRGB.subarray(p * 3, p * 3 + 3)),
                      ),
                    ),
                  );
                return sourceLabs.get(p);
              },
              sourceEvidence = (f, color) => {
                let loss = 0,
                  boundary = 0,
                  edges = 0;
                for (const p of pixels(f)) {
                  const v = source(p),
                    dist = (c) => Math.sqrt(PBN.delta2(v, r.pal[c].l)),
                    after = dist(color);
                  loss += Math.max(
                    0,
                    after - dist(r.cm[p]),
                    after - dist(r.originalCM[p]),
                  );
                  const x = p % r.W;
                  for (const q of [
                    x ? p - 1 : -1,
                    x < r.W - 1 ? p + 1 : -1,
                    p - r.W,
                    p + r.W,
                  ])
                    if (q >= 0 && q < r.cm.length && r.cm[q] === color) {
                      boundary += Math.sqrt(PBN.delta2(v, source(q)));
                      edges++;
                    }
                }
                return {
                  positiveMeanLoss: loss / f.area,
                  removedBoundaryMean: edges ? boundary / edges : null,
                };
              },
              sourceWeak = (e) =>
                e.positiveMeanLoss <= 3 &&
                e.removedBoundaryMean !== null &&
                e.removedBoundaryMean <= 5;
            const beforeFields = pre.a.fields,
              unresolvedTexture = beforeFields.filter(
                (f) =>
                  f.priority === 3 && pre.quality.fields[f.id].unresolvedLabel,
              ),
              auditStart = performance.now(),
              fieldRows = [];
            let nativeUnionChecks = 0;
            for (const f of unresolvedTexture) {
              const candidates = [],
                owned = owner(f),
                ps = pixels(f),
                area = pre.quality.fields[f.id].areaMm2;
              for (const color of new Set(
                [...f.neighbors.keys()].map((id) => beforeFields[id].color),
              )) {
                const recipients = [...f.neighbors.keys()].filter(
                    (id) => beforeFields[id].color === color,
                  ),
                  sameOwner =
                    !!owned &&
                    recipients.every((id) => owner(beforeFields[id]) === owned),
                  manual =
                    locked(f) ||
                    recipients.some((id) => locked(beforeFields[id])),
                  evidence = sourceEvidence(f, color),
                  weak = sourceWeak(evidence),
                  feature =
                    PBN.preservesFeature(r, f.id, color, features) &&
                    PBN.preservesMeasuredFeatures(r, ps, color),
                  budget = ledger.preview(ps, color).admissible;
                let union = null;
                if (
                  area <= 12 &&
                  sameOwner &&
                  !manual &&
                  weak &&
                  feature &&
                  budget &&
                  recipients.length <= 2
                ) {
                  nativeUnionChecks++;
                  const q = Paintability.unionQuality(
                    r,
                    [f.id, ...recipients],
                    color,
                    measure,
                  );
                  union = {
                    missing: q.unresolvedLabel,
                    blocking: Paintability.blockingReasons(q, r.brushMm).length,
                  };
                }
                candidates.push({
                  color,
                  recipients: recipients.length,
                  sameOwner,
                  manual,
                  weak,
                  feature,
                  budget,
                  ...evidence,
                  union,
                });
              }
              fieldRows.push({
                id: f.id,
                areaMm2: area,
                widthMm: pre.quality.fields[f.id].maxInscribedDiameterMm,
                pureSupportedTexture: !!owned,
                candidates,
              });
            }
            if (!r.cm.every((c, i) => c === preCM[i]))
              throw Error("Read-only candidate audit mutated the raster");
            const candidateAuditMs = performance.now() - auditStart,
              consolidateStart = performance.now(),
              worked = await runPaintabilityBatch(r, {}, "consolidate");
            r.cm.set(worked.cm);
            r.repairState = worked.step.state;
            rf(r);
            const consolidationMs = performance.now() - consolidateStart,
              post = Paintability.diagnose(r);
            if (
              JSON.stringify(post.counts) !==
                JSON.stringify(expected.after.counts) ||
              JSON.stringify(post.fields) !==
                JSON.stringify(expected.after.fields)
            )
              throw Error(
                "Replay does not exactly match recorded post-consolidation diagnosis",
              );
            const lineageStart = performance.now(),
              missingIds = new Set(unresolvedTexture.map((f) => f.id)),
              lateBlockers = [],
              textureRows = fieldRows.map((row) => {
                const ids = new Set(
                  pre.a.od
                    .subarray(pre.a.off[row.id], pre.a.off[row.id + 1])
                    .map((p) => r.a.id[p]),
                );
                return {
                  ...row,
                  descendants: [...ids],
                  postMissing: [...ids].some(
                    (id) => r.quality.fields[id].unresolvedLabel,
                  ),
                  postBlocking: [...ids].some(
                    (id) => post.fields[id].blocking.length > 0,
                  ),
                };
              });
            for (const issue of post.fields.filter((f) => f.blocking.length)) {
              const f = r.a.fields[issue.id],
                q = r.quality.fields[f.id],
                ps = pixels(f),
                ancestors = [...new Set(ps.map((p) => pre.a.id[p]))],
                candidates = [
                  ...new Set(
                    [...f.neighbors.keys()].map((id) => r.a.fields[id].color),
                  ),
                ].map((color) => ({ color, ...sourceEvidence(f, color) }));
              lateBlockers.push({
                id: f.id,
                priority: f.priority,
                areaMm2: q.areaMm2,
                widthMm: q.maxInscribedDiameterMm,
                missing: q.unresolvedLabel,
                whole: issue.blocking.includes("wholeFieldUnpaintable"),
                longThinStrip: !!q.longThinStrip,
                unresolvedTextureAncestors: ancestors.filter((id) =>
                  missingIds.has(id),
                ).length,
                changedPixelsInSavedFinal: ps.filter(
                  (p) => finalCM[p] !== r.cm[p],
                ).length,
                candidates,
                pixels: Array.from(ps),
                baselineRings: r.geometry.paths[f.id].map((ring) => {
                  const mm = ring.map((p) => p.map((v) => (v * 10) / r.px));
                  return [...mm, mm[0].slice()];
                }),
              });
            }
            const hist = (rows, fn) =>
                rows.reduce(
                  (v, r) => ((v[fn(r)] = (v[fn(r)] || 0) + 1), v),
                  {},
                ),
              quantiles = (rows, key) => {
                const a = rows.map((r) => r[key]).sort((a, b) => a - b);
                return a.length
                  ? {
                      min: a[0],
                      p50: a[Math.floor((a.length - 1) * 0.5)],
                      p90: a[Math.floor((a.length - 1) * 0.9)],
                      max: a.at(-1),
                    }
                  : null;
              },
              funnel = [
                ["allUnresolvedTexture", () => true],
                ["areaAtMost12", (f) => f.areaMm2 <= 12],
                [
                  "supportedPureTexture",
                  (f) => f.areaMm2 <= 12 && f.pureSupportedTexture,
                ],
                [
                  "sameInstanceRecipient",
                  (f) =>
                    f.areaMm2 <= 12 &&
                    f.candidates.some((c) => c.sameOwner && !c.manual),
                ],
                [
                  "weakSourceWithinInstance",
                  (f) =>
                    f.areaMm2 <= 12 &&
                    f.candidates.some(
                      (c) => c.sameOwner && !c.manual && c.weak,
                    ),
                ],
                [
                  "sourceAndSemanticAdmissible",
                  (f) =>
                    f.areaMm2 <= 12 &&
                    f.candidates.some(
                      (c) =>
                        c.sameOwner &&
                        !c.manual &&
                        c.weak &&
                        c.feature &&
                        c.budget,
                    ),
                ],
                [
                  "nativeReadableUnionSingleRecipient",
                  (f) =>
                    f.candidates.some(
                      (c) => c.recipients === 1 && c.union && !c.union.missing,
                    ),
                ],
                [
                  "nativeReadableUnionTwoRecipients",
                  (f) =>
                    f.candidates.some(
                      (c) => c.recipients === 2 && c.union && !c.union.missing,
                    ),
                ],
              ];
            const changedLatePixels = r.cm.reduce(
              (n, c, p) => n + Number(c !== finalCM[p]),
              0,
            );
            const publicData = {
              pre: {
                fields: pre.a.n,
                unresolved: pre.quality.unresolvedLabels,
                blocking: pre.diagnosis.blockingTotal,
                unresolvedTexture: unresolvedTexture.length,
                areaMm2: quantiles(textureRows, "areaMm2"),
                widthMm: quantiles(textureRows, "widthMm"),
                pureSupportedTexture: textureRows.filter(
                  (f) => f.pureSupportedTexture,
                ).length,
                funnel: Object.fromEntries(
                  funnel.map(([name, fn]) => [
                    name,
                    textureRows.filter(fn).length,
                  ]),
                ),
                nativeUnionChecks,
              },
              post: {
                fields: r.a.n,
                unresolved: r.quality.unresolvedLabels,
                blocking: post.blockingTotal,
                counts: post.counts,
                textureDescendants: {
                  allReadable: textureRows.filter((f) => !f.postMissing).length,
                  anyMissing: textureRows.filter((f) => f.postMissing).length,
                  anyBlocking: textureRows.filter((f) => f.postBlocking).length,
                },
                blockerPriority: hist(lateBlockers, (f) => f.priority),
                blockerAreaMm2: quantiles(lateBlockers, "areaMm2"),
                blockerWidthMm: quantiles(lateBlockers, "widthMm"),
                readableWholeFieldBlockers: lateBlockers.filter(
                  (f) => f.whole && !f.missing,
                ).length,
                longThinStripBlockers: lateBlockers.filter(
                  (f) => f.longThinStrip,
                ).length,
                blockersWithUnresolvedTextureAncestor: lateBlockers.filter(
                  (f) => f.unresolvedTextureAncestors > 0,
                ).length,
                blockersWithWeakSourceNeighbor: lateBlockers.filter((f) =>
                  f.candidates.some(sourceWeak),
                ).length,
                blockersFullyRepaintedInSavedFinal: lateBlockers.filter(
                  (f) => f.changedPixelsInSavedFinal === r.a.fields[f.id].area,
                ).length,
                consolidationTimings: worked.step.timings,
              },
              late: {
                operations: expected.operations.length,
                byOperation: hist(expected.operations, (f) => f.operation),
                operationsTargetingMissingNumber: expected.operations.filter(
                  (f) => f.problemBefore.includes("unresolvedLabel"),
                ).length,
                operationsTargetingWholeField: expected.operations.filter((f) =>
                  f.problemBefore.includes("wholeFieldUnpaintable"),
                ).length,
                actualChangedPixelsAgainstPostConsolidation: changedLatePixels,
                final: expected.final,
              },
              timings: {
                nativePreQaMs: qaMs,
                candidateAuditMs,
                consolidationMs,
                lineageMs: performance.now() - lineageStart,
                totalMs: performance.now() - start,
              },
            };
            return { publicData, privateData: { textureRows, lateBlockers } };
          },
          { selected, expected, finalCM: saved.cm },
        );
    fs.mkdirSync(out, { recursive: true });
    if (!reuse)
      fs.writeFileSync(
        cacheFile,
        JSON.stringify({ htmlHash: bundleHash, inputHash, result }),
      );
    await page.close();
    const brushStart = performance.now(),
      brushRows = [];
    for (const f of result.privateData.lateBlockers.filter((f) => f.whole)) {
      const xs = f.pixels.map((p) => p % saved.W),
        ys = f.pixels.map((p) => Math.floor(p / saved.W)),
        x0 = Math.min(...xs) - 1,
        y0 = Math.min(...ys) - 1,
        W = Math.max(...xs) - x0 + 2,
        H = Math.max(...ys) - y0 + 2,
        mask = new Uint8Array(W * H);
      for (const p of f.pixels)
        mask[(Math.floor(p / saved.W) - y0) * W + (p % saved.W) - x0] = 1;
      const a = P.facets(mask, W, H),
        field = a.fields.find((v) => v.color === 1),
        raw = P.geometry(a, W, H, 0).paths[field.id].map((ring) => {
          const mm = ring.map((p) => p.map((v) => (v * 10) / saved.px));
          return [...mm, mm[0].slice()];
        }),
        rawCore = Brush.measureFace(raw, { brushMm: saved.brushMm }),
        baselineCore = Brush.measureFace(f.baselineRings, {
          brushMm: saved.brushMm,
        });
      // Independently verify each positive certificate using all polygon edges.
      for (const [rings, cert] of [
        [raw, rawCore],
        [f.baselineRings, baselineCore],
      ])
        if (cert.status === "fits") {
          const p = cert.witness.centerMm;
          assert(P.inside(rings, ...p));
          const d = Math.min(
            ...rings.map((ring) => Measure.nearest(ring, false)(p)),
          );
          assert(d >= saved.brushMm / 2 - 1e-10);
        }
      const samples = sampleMask(mask, W, H, saved.px, saved.brushMm);
      brushRows.push({
        id: f.id,
        priority: f.priority,
        rawCore,
        baselineCore,
        samples,
      });
    }
    result.privateData.brushRows = brushRows;
    result.publicData.brushSampling = {
      scope:
        "Diagnostic only: exact Euclidean disk witness on raw pixel-cell polygon and current baseline polyline; not adaptive final contours or whole-field brush opening. Dense lattice keeps original physical pixel cells unchanged. Positive witnesses independently checked against every polygon edge; absence of witness remains tooNarrow/uncertain as returned by bounded search.",
      brushMm: saved.brushMm,
      wholeFieldBlockers: brushRows.length,
      rawCoreStatus: brushRows.reduce(
        (v, f) => ((v[f.rawCore.status] = (v[f.rawCore.status] || 0) + 1), v),
        {},
      ),
      baselineCoreStatus: brushRows.reduce(
        (v, f) => (
          (v[f.baselineCore.status] = (v[f.baselineCore.status] || 0) + 1),
          v
        ),
        {},
      ),
      baselineFitsByPriority: brushRows
        .filter((f) => f.baselineCore.status === "fits")
        .reduce((v, f) => ((v[f.priority] = (v[f.priority] || 0) + 1), v), {}),
      certifiedFitsFullyRepaintedInSavedFinal: brushRows.filter((f) => {
        const source = result.privateData.lateBlockers.find(
          (v) => v.id === f.id,
        );
        return (
          f.baselineCore.status === "fits" &&
          source.changedPixelsInSavedFinal === source.pixels.length
        );
      }).length,
      changedPixelsInsideCertifiedFits: brushRows
        .filter((f) => f.baselineCore.status === "fits")
        .reduce(
          (n, f) =>
            n +
            result.privateData.lateBlockers.find((v) => v.id === f.id)
              .changedPixelsInSavedFinal,
          0,
        ),
      wholeAtSamplingScale: Object.fromEntries(
        [2, 4, 8].map((s) => [
          s,
          brushRows.filter((f) => f.samples.find((q) => q.scale === s).whole)
            .length,
        ]),
      ),
      elapsedMs: performance.now() - brushStart,
    };
    const controls = [];
    for (const [widthMm, densities] of [
      [1.25, [16, 32, 40]],
      [0.625, [16, 32]],
    ])
      for (const px of densities) {
        const width = Math.round((widthMm * px) / 10),
          height = Math.round((12.5 * px) / 10),
          W = width + 8,
          H = height + 8,
          mask = new Uint8Array(W * H);
        assert.equal((width * 10) / px, widthMm);
        assert.equal((height * 10) / px, 12.5);
        for (let y = 4; y < height + 4; y++)
          for (let x = 4; x < width + 4; x++) mask[y * W + x] = 1;
        const a = P.facets(mask, W, H),
          id = a.fields.find((v) => v.color === 1).id,
          qa = P.quality(a, [], px, 1),
          q = qa.fields[id],
          exactRings = [
            [
              [0, 0],
              [widthMm, 0],
              [widthMm, 12.5],
              [0, 12.5],
              [0, 0],
            ],
          ],
          cert = Brush.measureFace(exactRings, { brushMm: 1 });
        assert.equal(cert.status, widthMm >= 1 ? "fits" : "tooNarrow");
        controls.push({
          physicalWidthMm: widthMm,
          physicalLengthMm: 12.5,
          pxPerCm: px,
          brushMm: 1,
          diskCertificate: cert.status,
          productionWidthMm: q.maxInscribedDiameterMm,
          productionMetricReliable: qa.widthMetricReliable,
          productionSamplingScale: qa.brushSamplingScale,
          productionWhole:
            q.brushInaccessibleFraction >= 0.99 && q.maxInscribedDiameterMm < 1,
          samples: sampleMask(mask, W, H, px, 1),
        });
      }
    result.publicData.syntheticControls = controls;
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(
      path.join(out, "fields-private.json"),
      JSON.stringify(result.privateData),
    );
    const report = {
      scope:
        "Read-only native replay from saved pre-consolidation repairReferenceCM. No image generation or contour rerun. Source/semantic policies are unchanged; candidate geometry is diagnostic only, not an accepted edit. Funnel counts unique fields, not attempts; repeated lineage descendants can overlap. Classification is on the post-budget map, not a counterfactual pre-budget run.",
      htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
      sourceRGBHash: hash(Buffer.from(saved.sourceRGB64, "base64")),
      preMapHash: hash(Buffer.from(selected.cm)),
      savedFinalMapHash: hash(Buffer.from(saved.cm)),
      idleSleepRequested: process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
      reusedNativeReplay: reuse,
      timingCaveat: reuse
        ? "Native replay timings are retained from the fingerprint-checked private cache. Current host memory describes this sampling-only invocation; none of these timings is a controlled speed comparison."
        : "Uncontrolled diagnosis timings only, not a speed comparison.",
      hostFreeMemory: {
        beforeBytes: hostBefore,
        afterBytes: os.freemem(),
        totalBytes: os.totalmem(),
      },
      ...result.publicData,
    };
    fs.writeFileSync(
      path.join("benchmark", key + "-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
