// Diagnose SVG em-box versus actual rendered glyph ink in the same browser.
// Optional private input is cropped in memory; only numeric metrics are saved.
const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
(async () => {
  const input = process.argv[2],
    json = input ? fs.readFileSync(input, "utf8") : null;
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await b.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const report = await page.evaluate(async (json) => {
      const began = performance.now(),
        ctx = document.createElement("canvas").getContext("2d");
      const measure = (text, font) => {
        ctx.font = font + "px sans-serif";
        const m = ctx.measureText(text);
        return {
          width: m.width,
          height: Math.max(
            font,
            m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
          ),
        };
      };
      let cases = [],
        px = 20;
      if (json) {
        const src = JSON.parse(json, (_, v) =>
            v?.typed
              ? new { Uint8Array, Uint16Array, Uint32Array, Float32Array }[
                  v.typed
                ](v.data)
              : v,
          ),
          W = 96,
          H = 96;
        const extract = (a) =>
          a
            ? Uint8Array.from(
                { length: W * H },
                (_, i) => a[(430 + Math.floor(i / W)) * src.W + 220 + (i % W)],
              )
            : undefined;
        const r = {
          W,
          H,
          cm: extract(src.cm),
          pri: extract(src.pri),
          protect: extract(src.protect),
          pal: src.pal,
          px: src.px,
          minFontPt: src.minFontPt || 4.5,
          brushMm: 1,
          toleranceMm: 0.4,
          numberById: src.numberById,
          smoothing: "strong",
        };
        rf(r);
        px = r.px;
        cases = r.labels
          .filter((l) => [12, 27, 70, 101].includes(l.r))
          .map((l) => ({ label: l, loops: r.geometry.paths[l.r] }));
      } else {
        for (const text of ["1", "4", "6", "9", "12", "22"])
          for (const angle of [0, 45, 90])
            cases.push({
              label: { text, angle, x: 0, y: 0, font: (4.5 / 72) * 2.54 * px },
            });
      }
      const rows = [];
      for (const { label: l, loops } of cases) {
        const mm = 10 / px,
          font = l.font * mm,
          metrics = PBN.labelMetrics(l.text, l.font, measure, l.angle),
          qa = {
            x: (-metrics.width * mm) / 2,
            y: (-metrics.height * mm) / 2,
            width: metrics.width * mm,
            height: metrics.height * mm,
          };
        // Indicator retains original angle decision, but render in local glyph frame.
        const mark = PBN.labelIndicator(l.text, font, l.angle);
        const content = `<g font-family="sans-serif" text-anchor="middle" dominant-baseline="central" fill="black"><text x="0" y="0" font-size="${font}">${l.text}</text>${mark ? `<rect x="${mark.x}" y="${mark.y}" width="${mark.width}" height="${mark.height}"/>` : ""}</g>`;
        const extent = Math.max(5, font * 5),
          svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${extent * 2}" height="${extent * 2}" viewBox="${-extent} ${-extent} ${extent * 2} ${extent * 2}">${content}</svg>`;
        const host = document.createElement("div");
        host.innerHTML = svg;
        document.body.append(host);
        await document.fonts.ready;
        const bboxAtScales = [];
        for (const scale of [1, 480 / (96 * mm), 16, 32]) {
          host
            .querySelector("svg")
            .setAttribute("width", String(extent * 2 * scale));
          host
            .querySelector("svg")
            .setAttribute("height", String(extent * 2 * scale));
          const bb = host.querySelector("g").getBBox();
          bboxAtScales.push({
            scale,
            box: { x: bb.x, y: bb.y, width: bb.width, height: bb.height },
          });
        }
        const bbox = bboxAtScales[1].box;
        host.remove();
        const rad = (l.angle * Math.PI) / 180,
          c = Math.cos(rad),
          s = Math.sin(rad);
        let localLoops = loops?.map((r) =>
          r.map(([x, y]) => {
            x = (x - l.x) * mm;
            y = (y - l.y) * mm;
            return [c * x + s * y, -s * x + c * y];
          }),
        );
        if (!localLoops) {
          // Leave 0.02 mm beyond mandatory margin for the independent raster
          // measurement uncertainty (up to two pixels at 128 px/mm).
          const pad = 0.17;
          localLoops = [
            [
              [qa.x - pad, qa.y - pad],
              [qa.x + qa.width + pad, qa.y - pad],
              [qa.x + qa.width + pad, qa.y + qa.height + pad],
              [qa.x - pad, qa.y + qa.height + pad],
            ],
          ];
        }
        const fits = (box, pad) =>
          localLoops
            ? PBN.labelFits(
                localLoops,
                box.x + box.width / 2,
                box.y + box.height / 2,
                box.width,
                box.height,
                pad,
              )
            : null;
        const raster = [];
        for (const scale of [128, 256]) {
          const n = Math.ceil(2 * extent * scale),
            canvas = document.createElement("canvas");
          canvas.width = n;
          canvas.height = n;
          const context = canvas.getContext("2d"),
            url = URL.createObjectURL(
              new Blob([svg], { type: "image/svg+xml" }),
            );
          const img = new Image();
          try {
            img.src = url;
            await img.decode();
            context.drawImage(img, 0, 0, n, n);
          } finally {
            URL.revokeObjectURL(url);
          }
          const data = context.getImageData(0, 0, n, n).data;
          let x0 = n,
            y0 = n,
            x1 = -1,
            y1 = -1;
          for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++)
              if (data[(y * n + x) * 4 + 3] > 0) {
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);
              }
          if (x1 < 0) throw Error("Empty glyph raster");
          const unit = (2 * extent) / n,
            ink = {
              x: x0 * unit - extent,
              y: y0 * unit - extent,
              width: (x1 - x0 + 1) * unit,
              height: (y1 - y0 + 1) * unit,
            };
          raster.push({
            scale,
            ink,
            pixelMm: unit,
            insideQA:
              ink.x >= qa.x - unit &&
              ink.y >= qa.y - unit &&
              ink.x + ink.width <= qa.x + qa.width + unit &&
              ink.y + ink.height <= qa.y + qa.height + unit,
            inkFits: fits(ink, 0),
            inkMarginFits: fits(ink, 0.15 + unit),
          });
        }
        rows.push({
          field: l.r ?? null,
          text: l.text,
          angle: l.angle,
          fontPt: (font * 72) / 25.4,
          qa,
          bbox,
          bboxAtScales,
          qaMarginFits: fits(qa, 0.15),
          bboxMarginFits: fits(bbox, 0.15),
          raster,
        });
      }
      return {
        scope:
          "Same Edge font, SVG central baseline and production indicator. Alpha>0 raster bounds at 128/256 px/mm; conservative ink bounding rectangle plus 0.15 mm and one pixel. Not a proof for all renderers/fonts or exact vector glyph outlines.",
        rows,
        totalMs: performance.now() - began,
      };
    }, json);
    if (!json) {
      assert.equal(report.rows.length, 18);
      assert.ok(
        report.rows.every((r) => r.raster.every((s) => s.insideQA)),
        "Actual ink exceeds production box",
      );
      assert.ok(
        report.rows.some((r) => r.bbox.height > r.qa.height),
        "Fixture must expose em-box excess",
      );
      assert.ok(
        report.rows.every(
          (r) => r.qaMarginFits && r.raster.every((s) => s.inkMarginFits),
        ),
        "Synthetic production QA must enclose ink and margin",
      );
      assert.ok(
        report.rows.some((r) => !r.bboxMarginFits),
        "Reproduce false rejection from SVG bounding box",
      );
    } else assert.equal(report.rows.length, 4);
    report.inputHash = json
      ? crypto.createHash("sha256").update(json).digest("hex")
      : null;
    report.engineHash = crypto
      .createHash("sha256")
      .update(fs.readFileSync(path.join(__dirname, "../src/engine/core.js")))
      .digest("hex");
    fs.writeFileSync(
      path.join(
        __dirname,
        json
          ? "label-envelope-real-results.json"
          : "label-envelope-synthetic-results.json",
      ),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(
      JSON.stringify(
        report.rows.map((r) => ({
          field: r.field,
          text: r.text,
          angle: r.angle,
          qa: r.qaMarginFits,
          svgBox: r.bboxMarginFits,
          ink: r.raster.map((s) => ({
            scale: s.scale,
            insideQA: s.insideQA,
            fits: s.inkFits,
            margin: s.inkMarginFits,
          })),
        })),
        null,
        2,
      ),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
