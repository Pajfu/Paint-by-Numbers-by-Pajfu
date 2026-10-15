// Isolated synthetic comparison. Does not run or alter the production pipeline.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const P = require("../src/engine/core.js"),
  C = require("../tests/fixtures/contour-contract.cjs"),
  F = require("./lib/adaptive-contour.cjs");
const options = {
  toleranceMm: Number(
    process.argv.find((a) => a.startsWith("--tolerance="))?.split("=")[1] ||
      0.4,
  ),
  flattenMm: 0.005,
  sampleMm: 0.05,
  autoCorners: true,
  continuous: !process.argv.includes("--legacy"),
};
const began = performance.now(),
  rows = [],
  preview = [],
  curves = new Map();
for (const px of C.resolutions)
  for (const name of Object.keys(C.shapes)) {
    const { W, H, cm, mm } = C.fixture(name, px),
      a = P.facets(cm, W, H),
      physical = (ps) => ps.map((p) => p.map((v) => v * mm));
    const raw = physical(
      P.geometry(a, W, H, 0).chains.find((c) => c.left >= 0 && c.right >= 0)
        .raw,
    );
    let t = performance.now();
    const long = physical(
        P.geometry(a, W, H, 0.4 / mm, { smoothing: "long" }).chains.find(
          (c) => c.left >= 0 && c.right >= 0,
        ).points,
      ),
      longMs = performance.now() - t;
    t = performance.now();
    const fit = F.fitSharedChain(raw, options),
      fitMs = performance.now() - t;
    t = performance.now();
    const flat = F.flattenChain(fit, options.flattenMm);
    const distance = C.boundaryDistance(raw, flat, options.sampleMm);
    let shapeMetrics,
      monotone = true;
    try {
      shapeMetrics = C.measure(raw, flat);
    } catch (e) {
      if (!e.message.includes("Non-monotone")) throw e;
      monotone = false;
      shapeMetrics = {
        note: "Non-monotone candidate: area metric unsupported; not accepted for export",
      };
    }
    const acceptedPieces = fit.segments.filter((s) => !s.rawFallback);
    rows.push({
      name,
      px,
      long: {
        segments: long.length - 1,
        ...C.measure(raw, long),
        geometryMs: longMs,
      },
      prototype: {
        segments: fit.segments.length,
        cubics: fit.segments.filter((s) => s.type === "C").length,
        anchors: fit.anchors.length,
        fallbackSegments: fit.fallbackSegments,
        fitTrials: fit.trials,
        geometryMs: fitMs,
        ...shapeMetrics,
        monotone,
        certifiedPieceErrorUpperMm: Math.max(
          0,
          ...acceptedPieces.map((s) => s.errorUpperMm),
        ),
        measuredCurveErrorUpperMm: distance.upperBoundMm + options.flattenMm,
        endpointExact:
          JSON.stringify(flat[0]) === JSON.stringify(raw[0]) &&
          JSON.stringify(flat.at(-1)) === JSON.stringify(raw.at(-1)),
      },
      measurementMs: performance.now() - t,
    });
    curves.set(name + "/" + px, flat);
    if (px === 16 && ["diagonal", "arc", "noise", "detail"].includes(name))
      preview.push({ name, raw, long, fit });
  }
const resolutionComparisons = [];
for (const name of Object.keys(C.shapes))
  for (const px of [10, 16, 20])
    resolutionComparisons.push({
      name,
      px,
      referencePx: 40,
      ...C.boundaryDistance(
        curves.get(name + "/" + px),
        curves.get(name + "/40"),
        0.05,
      ),
    });
const hash = (file) =>
  crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(__dirname, file)))
    .digest("hex");
const report = {
  schema: 1,
  options,
  prototypeSha256: hash("lib/adaptive-contour.cjs"),
  guideSha256: hash("lib/continuous-guide.cjs"),
  engineSha256: hash("../src/engine/core.js"),
  scope:
    "Open synthetic chains only. Pairwise error bounds are not topology, label, semantic or brush certification. Shape-area integration applies only to monotone flattened candidates. Long timing covers the whole geometry graph, prototype timing one chain including its error checker: not comparable speed measurements. No full-image speed claim.",
  rows,
  resolutionComparisons,
  totalMs: performance.now() - began,
};
const output = path.resolve(
  process.argv[2] ||
    path.join(__dirname, "outputs/adaptive-contour/results.json"),
);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
if (process.argv.includes("--preview")) {
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="780" height="1040"><rect width="100%" height="100%" fill="white"/><style>text{font:15px sans-serif}</style>',
  ];
  preview.forEach((p, row) =>
    ["raw", "long", "prototype"].forEach((mode, col) => {
      const d =
        mode === "prototype"
          ? F.pathData(p.fit)
          : "M" + p[mode].map((v) => v.join(" ")).join("L");
      parts.push(
        `<g transform="translate(${15 + col * 255},${30 + row * 255})"><text>${p.name} / ${mode}${mode === "prototype" ? " " + options.toleranceMm + " mm" : ""}</text><g transform="translate(0,12) scale(3.7)"><rect width="60" height="60" fill="#fafafa" stroke="#ccc" stroke-width=".15"/><path d="${d}" fill="none" stroke="#1468ac" stroke-width=".16"/></g></g>`,
      );
    }),
  );
  parts.push("</svg>");
  const dir = path.join(__dirname, "outputs/adaptive-contour");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `comparison-${options.toleranceMm}.svg`),
    parts.join(""),
  );
}
console.log(
  JSON.stringify(
    {
      cases: rows.length,
      totalMs: report.totalMs,
      nonMonotone: rows
        .filter((r) => !r.prototype.monotone)
        .map((r) => [r.name, r.px]),
      at16: rows
        .filter((r) => r.px === 16)
        .map((r) => ({
          name: r.name,
          segments: [r.long.segments, r.prototype.segments],
          turning: [r.long.absoluteTurningDeg, r.prototype.absoluteTurningDeg],
          cubics: r.prototype.cubics,
          upper: r.prototype.certifiedPieceErrorUpperMm,
        })),
    },
    null,
    2,
  ),
);
