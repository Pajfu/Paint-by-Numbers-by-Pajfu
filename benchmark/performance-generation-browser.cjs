const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  sharp = require("sharp");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  baseline = "benchmark/outputs/performance-stages/before.html";
(async () => {
  const file = "benchmark/outputs/performance-stages/generation-fixture.png";
  await sharp(
    Buffer.from(
      '<svg width="1200" height="1000"><rect width="1200" height="1000" fill="#c9b8a1"/><path d="M100 500 Q500 50 1100 450 L1100 550 Q500 150 100 600Z" fill="#352b24"/><circle cx="650" cy="730" r="120" fill="#d77c54"/></svg>',
    ),
  )
    .png()
    .toFile(file);
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const pages = {},
      rows = [];
    for (const [mode, html] of [
      ["before", baseline],
      ["after", "malowanie-po-numerach.html"],
    ]) {
      const p = await browser.newPage();
      await p.goto("file:///" + path.resolve(html).replaceAll("\\", "/"));
      await p.locator("#fi").setInputFiles(file);
      await p.waitForFunction(() => !!img);
      await p.evaluate(() => {
        $("sc").value = "none";
        $("production-profile").value = "1024";
        $("nc").value = 20;
        $("seed").value = 42;
        $("smoothing").value = "adaptive";
        $("tolerance-mm").value = 1.2;
        $("size").value = "45x55";
        $("land").checked = true;
        $("free").checked = true;
        upd();
      });
      pages[mode] = p;
    }
    const run = async (mode) =>
      pages[mode].evaluate(async () => {
        R = null;
        const t = performance.now();
        await exclusive(gen);
        if (!R) throw Error($("st").textContent);
        const totalMs = performance.now() - t,
          svg = svgDocument(R, false);
        return {
          totalMs,
          svg,
          timing: R.generationTiming,
          core: R.stats.stageTimings,
          fields: R.a.n,
          unresolved: R.quality.unresolvedLabels,
          canvasPixels: R.W * R.H,
        };
      });
    // Full warmup on both pages, then two alternating pairs. No parallel load.
    for (const mode of ["before", "after"]) await run(mode);
    let expected;
    for (const mode of ["before", "after", "after", "before"]) {
      const r = await run(mode),
        digest = hash(r.svg);
      expected ||= digest;
      assert.equal(digest, expected, "Exact final generation SVG");
      delete r.svg;
      rows.push({ mode, ...r, svgHash: digest });
      console.log(JSON.stringify(rows.at(-1)));
    }
    fs.writeFileSync(
      "benchmark/performance-generation-results.json",
      JSON.stringify(
        {
          scope:
            "Complete UI generation on one synthetic 1024/20/adaptive1.2 fixture (not representative photo speedup), warm A/B/B/A, exact final SVG; excludes user file selection and SVG export time",
          htmlHashes: {
            before: hash(fs.readFileSync(baseline)),
            after: hash(fs.readFileSync("malowanie-po-numerach.html")),
          },
          inputHash: hash(fs.readFileSync(file)),
          rows,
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
