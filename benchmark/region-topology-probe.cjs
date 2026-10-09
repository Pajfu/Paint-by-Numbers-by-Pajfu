// Read-only diagnostic of the current engine, not a repair implementation.
const fs = require("node:fs"),
  P = require("../src/engine/core.js"),
  Q = require("../src/engine/paintability.js");
const measure = (text, font) => ({
  width: text.length * font * 0.7,
  height: font,
});
function refresh(r) {
  r.a = P.facets(r.cm, r.W, r.H);
  r.geometry = P.geometry(r.a, r.W, r.H, 0);
  r.labels = P.labels(r.a, r.geometry, r.cm, r.num, r.px, measure, {}, 4.5);
  r.quality = P.quality(r.a, r.labels, r.px, 1, { minAreaMm2: 6.45 });
}
const records = [];
for (const scale of [1, 2]) {
  const W = 160 * scale,
    H = 80 * scale,
    cm = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const xx = Math.floor(x / scale),
        yy = Math.floor(y / scale);
      if (
        (yy >= 10 &&
          yy < 70 &&
          ((xx >= 10 && xx < 65) || (xx >= 95 && xx < 150))) ||
        (yy === 40 && xx >= 65 && xx < 95)
      )
        cm[y * W + x] = 1;
    }
  const r = {
    W,
    H,
    cm,
    px: 20 * scale,
    brushMm: 1,
    minFontPt: 4.5,
    toleranceMm: 0,
    num: { 0: 1, 1: 2 },
    pal: [
      { c: [80, 80, 80], l: [34, 0, 0] },
      { c: [160, 160, 160], l: [66, 0, 0] },
    ],
  };
  refresh(r);
  const id = r.a.id[40 * scale * W + 20 * scale],
    before = cm.slice();
  const diagnostic = Q.diagnose(r),
    metric = r.quality.fields[id];
  const result = Q.consolidateRegions(r, measure, refresh);
  records.push({
    scale,
    px: r.px,
    neckWidthMm: 0.5,
    neckLengthMm: 15,
    regionAreaMm2: metric.areaMm2,
    terminalTail: Q.terminalTails(r).has(id),
    inaccessibleFraction: metric.brushInaccessibleFraction,
    reasons: diagnostic.fields[id].reasons,
    blockers: diagnostic.fields[id].blocking,
    labelsInRegion: r.labels.filter((l) => l.r === id && !l.unresolved).length,
    consolidationAccepted: result.accepted,
    stopReason: result.stopReason,
    changedPixels: cm.reduce((n, c, i) => n + (c !== before[i]), 0),
  });
}
const report = {
  revision: require("node:child_process")
    .execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: __dirname,
      encoding: "utf8",
    })
    .trim(),
  sourceHashes: Object.fromEntries(
    ["core", "paintability"].map((name) => [
      name,
      require("node:crypto")
        .createHash("sha256")
        .update(fs.readFileSync(__dirname + "/../src/engine/" + name + ".js"))
        .digest("hex"),
    ]),
  ),
  description:
    "Two 27.5 x 30 mm lobes connected by a 0.5 x 15 mm corridor. Approximate glyph metrics; raster topology diagnostic, not final SVG/print validation.",
  records,
};
fs.writeFileSync(
  __dirname + "/region-topology-current.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(records, null, 2));
