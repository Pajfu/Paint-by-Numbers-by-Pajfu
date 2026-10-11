const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const P = require("../src/engine/core.js");
const { glyphInk } = require("../benchmark/lib/glyph-ink.cjs");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent("<body></body>");
    let cases = 0;
    for (const text of ["4", "21", "6", "9"])
      for (const angle of [0, 45, 90]) {
        const font = (4.5 * 25.4) / 72,
          extent = 5;
        const markup = P.numberLabelSVG(
          { text, angle, font, x: 0, y: 0 },
          "black",
        );
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="-5 -5 10 10"><g font-family="sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${-angle})">${markup}</g></svg>`;
        const rows = await page.evaluate(glyphInk, { svg, extent });
        assert.equal(rows.length, 2);
        for (const r of rows) assert.ok(r.ink.width > 0 && r.ink.height > 0);
        const tolerance = 2 * rows[0].pixelMm;
        for (const key of ["x", "y", "width", "height"])
          assert.ok(
            Math.abs(rows[0].ink[key] - rows[1].ink[key]) <= tolerance,
            `${text}/${angle}/${key}`,
          );
        if (text === "6" || text === "9") {
          const mark = P.labelIndicator(text, font, angle);
          if (mark)
            for (const r of rows) {
              assert.ok(
                r.ink.y + r.ink.height >= mark.y + mark.height - r.pixelMm,
              );
              assert.ok(r.ink.x <= mark.x + r.pixelMm);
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
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
