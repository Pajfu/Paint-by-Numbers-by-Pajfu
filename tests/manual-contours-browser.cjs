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
    const rows = await p.evaluate(() => {
      const rows = [];
      for (const smoothing of [
        "off",
        "gentle",
        "medium",
        "strong",
        "long",
        "adaptive",
      ]) {
        const W = 64,
          H = 64,
          cm = new Uint8Array(W * H),
          protect = new Uint8Array(W * H);
        for (let y = 12; y < 45; y++)
          for (let x = 14; x < 42 + (y % 3); x++) cm[y * W + x] = 1;
        protect[20 * W + 20] = 1;
        const r = {
          W,
          H,
          cm,
          protect,
          px: 20,
          size: "45x55",
          pal: [{ c: [40, 40, 40] }, { c: [200, 200, 200] }],
          minFontPt: 4.5,
          brushMm: 1,
          toleranceMm: 1.2,
          smoothing,
        };
        rf(r);
        const id = r.a.id[20 * W + 20];
        rows.push({
          smoothing,
          exactRaw: r.geometry.chains
            .filter((c) => c.left === id || c.right === id)
            .every((c) => JSON.stringify(c.points) === JSON.stringify(c.raw)),
          exactPixelShape: Array.from(
            r.cm,
            (_, p) =>
              PBN.inside(
                r.geometry.paths[id],
                (p % W) + 0.5,
                Math.floor(p / W) + 0.5,
              ) ===
              (r.a.id[p] === id),
          ).every((v) => v),
          missing: r.labels.filter((l) => l.unresolved).length,
        });
      }
      return rows;
    });
    for (const r of rows) {
      assert(r.exactRaw, r.smoothing);
      assert(r.exactPixelShape, r.smoothing);
      assert.equal(r.missing, 0, r.smoothing);
    }
    console.log(
      "PASS all smoothing modes: full manual component retains raw boundary and readable labels.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
