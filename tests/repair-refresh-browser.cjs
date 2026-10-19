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
      const savedPrepare = prepareProduction,
        savedRefresh = rf,
        rows = [];
      try {
        for (const withOverride of [false, true])
          for (const forced of [true, false]) {
            prepareProduction = forced
              ? eval(
                  "(" +
                    savedPrepare
                      .toString()
                      .replace("if (needsRefresh) rf(r);", "rf(r);") +
                    ")",
                )
              : savedPrepare;
            let calls = 0;
            rf = (r) => {
              calls++;
              return savedRefresh(r);
            };
            const W = 120,
              H = 180,
              cm = new Uint8Array(W * H),
              pal = [160, 168].map((v) => ({
                c: [v, v, v],
                l: PBN.lab([v, v, v]),
              }));
            for (const x of [20, 40, 60])
              for (let y = 30; y < 140; y++) cm[y * W + x] = 1;
            const r = {
              // Both strategies process the same pattern; compare exact SVG,
              // including metadata, without two independently random origins.
              exportOrigin: {
                version: 1,
                patternId: "00000000-0000-4000-8000-000000000002",
                createdAt: "2026-10-19T00:00:00.000Z",
              },
              W,
              H,
              cm,
              pal,
              sourceRGB: new Uint8Array(W * H * 3),
              originalCM: cm.slice(),
              pri: new Uint8Array(W * H),
              px: 20,
              size: "45x55",
              minFontPt: 4.5,
              brushMm: 1,
              smoothing: "off",
              toleranceMm: 0,
            };
            for (let p = 0; p < cm.length; p++)
              r.sourceRGB.set(pal[cm[p]].c, p * 3);
            if (withOverride)
              r.labelOverrides = {
                0: { x: 100, y: 160, font: (4.5 / 72) * 2.54 * 20, angle: 0 },
              };
            const start = performance.now();
            await prepareProduction(r);
            rows.push({
              forced,
              withOverride,
              calls,
              ms: performance.now() - start,
              operations: r.productionRepair.accepted.length,
              data: JSON.stringify({
                cm: Array.from(r.cm),
                geometry: r.geometry,
                labels: r.labels,
                num: r.num,
                quality: r.quality,
                repair: r.productionRepair,
              }),
              svg: svgDocument(r, false, true),
            });
          }
      } finally {
        prepareProduction = savedPrepare;
        rf = savedRefresh;
      }
      return rows;
    });
    for (let i = 0; i < rows.length; i += 2) {
      assert(rows[i].operations >= 2);
      assert.equal(rows[i].data, rows[i + 1].data);
      assert.equal(rows[i].svg, rows[i + 1].svg);
      assert(rows[i + 1].calls < rows[i].calls);
    }
    console.log(
      "PASS repair-loop refresh reuse: identical complete geometry/labels/QA/decisions/SVG; " +
        JSON.stringify(
          rows.map(({ forced, calls, ms, operations }) => ({
            forced,
            calls,
            ms,
            operations,
          })),
        ),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
