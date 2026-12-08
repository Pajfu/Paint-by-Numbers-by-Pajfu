// Reuse a private frozen final map: no detector rerun, no gallery generation.
const fs = require("node:fs"),
  path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "..");
(async () => {
  const input = process.env.PBN_SNAPSHOT;
  if (!input)
    throw new Error("PBN_SNAPSHOT must name a private final-map snapshot");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const report = await page.evaluate(
      async ({ json, preview, eyeExperiment }) => {
        const r = JSON.parse(json, (_, v) =>
          v?.typed
            ? new { Uint8Array, Uint16Array, Uint32Array, Float32Array }[
                v.typed
              ](v.data)
            : v,
        );
        r.settings = {
          "paintability-mode": { value: "physical" },
          "min-area-mm2": { value: "6.45" },
          "fields-per-dm2": { value: "41" },
        };
        rf(r);
        const before = r.cm.slice(),
          initial = Paintability.diagnose(r);
        const boxes = initial.fields
          .filter((f) => f.blocking.length)
          .slice(0, 8)
          .map((f) => ({ id: f.id, box: r.a.fields[f.id].bbox }));
        const ctx = document.createElement("canvas").getContext("2d");
        const measure = (t, f) => {
          ctx.font = f + "px sans-serif";
          const m = ctx.measureText(t);
          return {
            width: m.width,
            height: Math.max(
              f,
              m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
            ),
          };
        };
        const remaining = initial.fields
          .filter((f) => f.blocking.length)
          .map((f) => {
            const field = r.a.fields[f.id];
            return {
              id: f.id,
              area: field.area,
              color: field.color,
              priority: field.priority,
              neighbors: [...field.neighbors.keys()].map((id) => ({
                id,
                area: r.a.fields[id].area,
                color: r.a.fields[id].color,
                forward: Paintability.evaluateLocalMerge(
                  r,
                  [f.id, id],
                  r.a.fields[id].color,
                  measure,
                ),
                reverse: Paintability.evaluateLocalMerge(
                  r,
                  [id, f.id],
                  field.color,
                  measure,
                ),
              })),
            };
          });
        const eyeGrowth = [];
        if (eyeExperiment) {
          const seeds = r.a.fields
            .filter(
              (f) =>
                f.priority === 15 && r.quality.fields[f.id].unresolvedLabel,
            )
            .map((f) => r.a.pos[f.id]);
          for (const seed of seeds) {
            const diagnostics = {};
            const result = Paintability.growSemanticMicrofield(
              r,
              { seed, tag: 15 },
              Paintability.featureInstances(r),
              measure,
              rf,
              { labelRepair: true, diagnostics },
            );
            eyeGrowth.push({ result, diagnostics });
          }
        }
        await prepareProduction(r);
        const final = Paintability.diagnose(r);
        let changedPixels = 0;
        for (let i = 0; i < before.length; i++)
          changedPixels += before[i] !== r.cm[i];
        let previewPng;
        if (preview && boxes.length) {
          const canvas = document.createElement("canvas"),
            cell = 240;
          canvas.width = cell * 2;
          canvas.height = boxes.length * (cell + 24);
          const c = canvas.getContext("2d");
          c.fillStyle = "white";
          c.fillRect(0, 0, canvas.width, canvas.height);
          c.imageSmoothingEnabled = false;
          boxes.forEach(({ id, box }, row) => {
            const side = Math.max(
                48,
                box[2] - box[0] + 24,
                box[3] - box[1] + 24,
              ),
              x0 = Math.floor((box[0] + box[2] - side) / 2),
              y0 = Math.floor((box[1] + box[3] - side) / 2);
            [before, r.cm].forEach((cm, col) => {
              const small = document.createElement("canvas");
              small.width = small.height = side;
              const sc = small.getContext("2d"),
                pixels = sc.createImageData(side, side);
              for (let y = 0; y < side; y++)
                for (let x = 0; x < side; x++) {
                  const xx = x + x0,
                    yy = y + y0,
                    p = (y * side + x) * 4;
                  const rgb =
                    xx < 0 || xx >= r.W || yy < 0 || yy >= r.H
                      ? [255, 255, 255]
                      : r.pal[cm[yy * r.W + xx]].c;
                  pixels.data.set([...rgb, 255], p);
                }
              sc.putImageData(pixels, 0, 0);
              c.fillStyle = "black";
              c.font = "14px sans-serif";
              c.fillText(
                `${id}: ${col ? "PO" : "PRZED"}`,
                col * cell + 5,
                row * (cell + 24) + 18,
              );
              c.drawImage(
                small,
                col * cell,
                row * (cell + 24) + 24,
                cell,
                cell,
              );
            });
          });
          previewPng = canvas.toDataURL("image/png").split(",")[1];
        }
        return {
          before: {
            fields: initial.fields.length,
            blocking: initial.blockingTotal,
          },
          after: {
            fields: r.a.n,
            blocking: final.blockingTotal,
            counts: final.counts,
          },
          changedPixels,
          changedFraction: changedPixels / before.length,
          remaining,
          eyeGrowth,
          eyeRepair: r.microfieldResolution?.eyeHighlights,
          shapeRepair: r.shapeRepairAttempts,
          repair: r.productionRepair,
          previewPng,
        };
      },
      {
        json: fs.readFileSync(input, "utf8"),
        preview: process.env.PBN_PREVIEW === "1",
        eyeExperiment: process.env.PBN_EYE_EXPERIMENT === "1",
      },
    );
    const output =
      process.env.PBN_REPORT ||
      path.join(path.dirname(input), "remaining-report.json");
    if (report.previewPng)
      fs.writeFileSync(
        output + ".png",
        Buffer.from(report.previewPng, "base64"),
      );
    delete report.previewPng;
    fs.writeFileSync(output, JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify({
        before: report.before,
        after: report.after,
        changedPixels: report.changedPixels,
        stopReason: report.repair.stopReason,
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
