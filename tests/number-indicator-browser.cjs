const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  path = require("node:path");
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const results = await p.evaluate(async () => {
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
    console.log(
      "PASS visible 6/9 indicators in Canvas and SVG at 0 and 90 degrees",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
