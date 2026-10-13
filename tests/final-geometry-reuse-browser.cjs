const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const rows = await p.evaluate(async () => {
      const rows = [];
      for (const smoothing of ["strong", "adaptive"]) {
        const W = 900,
          H = 1100,
          cm = new Uint8Array(W * H);
        for (let y = 300; y < 700; y++)
          for (let x = 200; x < 700; x++) cm[y * W + x] = 1;
        const r = {
          W,
          H,
          cm,
          pri: new Uint8Array(W * H),
          px: 20,
          size: "45x55",
          land: false,
          pal: [{ c: [100, 100, 100] }, { c: [110, 110, 110] }],
          minFontPt: 4.5,
          brushMm: 1,
          toleranceMm: 1.2,
          smoothing,
        };
        await prepareProduction(r);
        const before = JSON.stringify({
            geometry: r.geometry,
            labels: r.labels,
            num: r.num,
            quality: r.quality,
          }),
          svg = svgDocument(r, false, true),
          start = performance.now();
        rf(r);
        const redundantMs = performance.now() - start;
        rows.push({
          smoothing,
          same:
            before ===
            JSON.stringify({
              geometry: r.geometry,
              labels: r.labels,
              num: r.num,
              quality: r.quality,
            }),
          svgSame: svg === svgDocument(r, false, true),
          missing: r.quality.unresolvedLabels,
          ready: productionReady(r, true),
          redundantMs,
        });
      }
      return rows;
    });
    for (const r of rows) {
      assert(r.same && r.svgSame && r.ready && r.missing === 0, r.smoothing);
    }
    console.log(
      "PASS final prepared result equals explicit redundant rebuild, including final SVG: " +
        JSON.stringify(rows),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
