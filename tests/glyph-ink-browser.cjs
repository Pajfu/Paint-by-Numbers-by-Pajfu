const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const P = require("../src/engine/core.js");
const { glyphInk } = require("../benchmark/lib/glyph-ink.cjs");
const fs = require("node:fs"),
  crypto = require("node:crypto");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    let cases = 0;
    let maxScaleDifferenceMm = 0,
      overTwoPixels = 0;
    for (const text of Array.from({ length: 38 }, (_, i) => String(i + 1)))
      for (const pt of [4.5, 6])
        for (const angle of [0, 45, 90, 135, 180, -90]) {
          const font = (pt * 25.4) / 72,
            extent = font * 1.8;
          const markup = P.numberLabelSVG(
            { text, angle, font, x: 0, y: 0 },
            "black",
          );
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${extent} -${extent} ${extent * 2} ${extent * 2}"><g font-family="sans-serif" text-anchor="middle" dominant-baseline="central">${markup}</g></svg>`;
          const rows = await page.evaluate(glyphInk, { svg, extent });
          assert.equal(rows.length, 2);
          for (const r of rows) assert.ok(r.ink.width > 0 && r.ink.height > 0);
          // Hinting and fractional viewport phase can exceed two pixels for a
          // two-digit bounding box. Measure it; require the existing physical
          // label safety margin, without changing any production fit rule.
          const tolerance = 0.15;
          for (const key of ["x", "y", "width", "height"]) {
            maxScaleDifferenceMm = Math.max(
              maxScaleDifferenceMm,
              Math.abs(rows[0].ink[key] - rows[1].ink[key]),
            );
            if (
              Math.abs(rows[0].ink[key] - rows[1].ink[key]) >
              2 * rows[0].pixelMm
            )
              overTwoPixels++;
            assert.ok(
              Math.abs(rows[0].ink[key] - rows[1].ink[key]) <= tolerance,
              `${text}/${angle}/${key}`,
            );
          }
          if (text === "6" || text === "9") {
            const mark = P.labelIndicator(text, font, angle);
            if (mark) {
              const rad = (angle * Math.PI) / 180,
                c = Math.cos(rad),
                s = Math.sin(rad),
                corners = [
                  [mark.x, mark.y],
                  [mark.x + mark.width, mark.y],
                  [mark.x, mark.y + mark.height],
                  [mark.x + mark.width, mark.y + mark.height],
                ].map(([x, y]) => [c * x - s * y, s * x + c * y]);
              for (const r of rows) {
                assert(
                  r.ink.x <= Math.min(...corners.map((p) => p[0])) + r.pixelMm,
                );
                assert(
                  r.ink.y <= Math.min(...corners.map((p) => p[1])) + r.pixelMm,
                );
                assert(
                  r.ink.x + r.ink.width >=
                    Math.max(...corners.map((p) => p[0])) - r.pixelMm,
                );
                assert(
                  r.ink.y + r.ink.height >=
                    Math.max(...corners.map((p) => p[1])) - r.pixelMm,
                );
              }
            }
          }
          cases++;
        }
    await assert.rejects(
      page.evaluate(glyphInk, {
        extent: 5,
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 10 10"/>',
      }),
      /Empty glyph/,
    );
    console.log(
      `PASS: ${cases} production SVG labels at 128/256 px/mm, rotations, indicators, empty-ink rejection`,
    );
    // Full application Canvas/SVG parity for rotated 6/9, formerly a separate browser launch.
    await page.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve("malowanie-po-numerach.html"),
      ).href,
    );
    const results = await page.evaluate(async () => {
      const results = [];
      for (const text of ["6", "9"])
        for (const angle of [0, 90]) {
          const r = {
            W: 160,
            H: 160,
            px: 20,
            size: "45x45",
            cm: new Uint8Array(25600),
            pal: [{ id: "p", c: [180, 180, 180] }],
            numberById: { p: +text },
            minFontPt: 4.5,
            brushMm: 1,
          };
          rf(r);
          r.labels = [{ r: 0, text, x: 80, y: 80, font: 40, angle }];
          const cv = document.createElement("canvas");
          cv.width = cv.height = 160;
          const ctx = cv.getContext("2d");
          drawResult(ctx, r, "tpl");
          const x = angle ? 56 : 80,
            y = angle ? 80 : 103;
          const png = ctx.getImageData(x, y, 1, 1).data[0];
          const url = URL.createObjectURL(
            new Blob([svgDocument(r, false)], { type: "image/svg+xml" }),
          );
          try {
            const im = new Image();
            im.src = url;
            await im.decode();
            ctx.clearRect(0, 0, 160, 160);
            ctx.drawImage(im, 0, 0, 160, 160);
            results.push({
              text,
              angle,
              png,
              svg: ctx.getImageData(x, y, 1, 1).data[0],
            });
          } finally {
            URL.revokeObjectURL(url);
          }
        }
      return results;
    });
    for (const r of results) {
      assert.ok(r.angle ? r.png < 100 : r.png === 255, JSON.stringify(r));
      assert.ok(r.angle ? r.svg < 100 : r.svg === 255, JSON.stringify(r));
    }

    fs.writeFileSync(
      "benchmark/typography-coverage-results.json",
      JSON.stringify(
        {
          scope:
            "Actual production SVG glyphs 1–38, 4.5/6 pt, six real rotations, same sans-serif renderer at 128/256 px/mm. Rotated 6/9 mark bounds, no clipping/empty glyph; scale differences measured against existing 0.15mm label safety margin. Counts beyond two pixels retained. Not physical print or guarantee of substituted fonts.",
          cases,
          maxScaleDifferenceMm,
          overTwoPixels,
          sourceHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync(require.resolve("../src/engine/core.js")))
            .digest("hex"),
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
