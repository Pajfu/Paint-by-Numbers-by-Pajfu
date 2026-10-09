const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(
    __dirname,
    "outputs",
    process.env.PBN_OUTPUT_TAG || "smoothing",
  );
(async () => {
  if (!process.env.PBN_SNAPSHOT) throw Error("PBN_SNAPSHOT is required");
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await b.newPage();
    await page.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const result = await page.evaluate(
      async ({ json, baseline, mode, tolerance }) => {
        const r = JSON.parse(json, (_, v) =>
          v?.typed
            ? new { Uint8Array, Uint16Array, Uint32Array, Float32Array }[
                v.typed
              ](v.data)
            : v,
        );
        r.smoothing = baseline;
        if (tolerance !== null) r.toleranceMm = tolerance;
        rf(r);
        await prepareProduction(r);
        rf(r);
        const oldGeometry = r.geometry,
          oldLabels = r.labels;
        const before = r.cm.slice();
        r.smoothing = mode;
        rf(r);
        const oldReadable = new Set(
          oldLabels.filter((l) => !l.unresolved).map((l) => l.r),
        );
        const candidate = oldGeometry.chains
          .filter(
            (c) =>
              c.left >= 0 &&
              c.right >= 0 &&
              c.raw.length > 40 &&
              r.a.fields[c.left].priority < 9 &&
              r.a.fields[c.right].priority < 9,
          )
          .sort((a, b) => b.raw.length - a.raw.length)[0];
        const center = candidate.raw[Math.floor(candidate.raw.length / 2)],
          side = 120,
          x = Math.max(0, Math.min(r.W - side, center[0] - side / 2)),
          y = Math.max(0, Math.min(r.H - side, center[1] - side / 2));
        const canvas = document.createElement("canvas");
        canvas.width = 960;
        canvas.height = 504;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 960, 504);
        [oldGeometry, r.geometry].forEach((g, i) => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(i * 480, 24, 480, 480);
          ctx.clip();
          ctx.translate(i * 480 - x * 4, 24 - y * 4);
          ctx.scale(4, 4);
          g.paths.forEach((loops, id) => {
            ctx.fillStyle = hex(r.pal[r.a.fields[id].color].c);
            ctx.fill(new Path2D(PBN.pathData(loops)), "evenodd");
          });
          ctx.strokeStyle = "#444";
          ctx.lineWidth = 0.3;
          ctx.beginPath();
          for (const c of g.chains)
            c.points.forEach((p, j) =>
              j ? ctx.lineTo(...p) : ctx.moveTo(...p),
            );
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = "black";
          ctx.font = "16px sans-serif";
          ctx.fillText(i ? mode : baseline, i * 480 + 8, 18);
        });
        return {
          status: r.smoothingStatus,
          fallbackFields: r.smoothingFallbackFields,
          fields: r.a.n,
          beforeMissing: oldLabels.filter((l) => l.unresolved).length,
          afterMissing: r.labels.filter((l) => l.unresolved).length,
          newMissing: r.labels.filter(
            (l) => l.unresolved && oldReadable.has(l.r),
          ).length,
          changedPixels: r.cm.reduce((n, c, i) => n + (c !== before[i]), 0),
          pointsBefore: oldGeometry.points,
          pointsAfter: r.geometry.points,
          png: canvas.toDataURL("image/png").split(",")[1],
        };
      },
      {
        json: fs.readFileSync(process.env.PBN_SNAPSHOT, "utf8"),
        baseline: process.env.PBN_BASELINE || "off",
        mode: process.env.PBN_SMOOTHING || "gentle",
        tolerance: process.env.PBN_TOLERANCE
          ? +process.env.PBN_TOLERANCE
          : null,
      },
    );
    if (result.newMissing !== 0 || result.changedPixels !== 0)
      throw Error(
        "Smoothing regression: " +
          JSON.stringify({
            newMissing: result.newMissing,
            changedPixels: result.changedPixels,
          }),
      );
    fs.writeFileSync(
      path.join(out, "comparison.png"),
      Buffer.from(result.png, "base64"),
    );
    delete result.png;
    fs.writeFileSync(
      path.join(out, "result.json"),
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
