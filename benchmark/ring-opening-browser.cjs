const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  { chromium } = require("playwright");
const input =
    process.argv[2] ||
    "benchmark/outputs/runtime/poodle-current-graphs-private.json",
  bytes = fs.readFileSync(input),
  graphs = JSON.parse(bytes),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const samples = [];
  let digest;
  try {
    const p = await browser.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const indexed of [false, true, true, false]) {
      const result = await p.evaluate(
        ({ graphs, indexed }) => {
          // Benchmark-only adapter; the shipped factory exposes no mutable graphs.
          const source = createAdaptiveContours
            .toString()
            .replace(
              "module.exports = { run, renderGeometry, brushCoreFields };",
              "module.exports = { run, renderGeometry, brushCoreFields, review: O.review };",
            );
          const C = eval("(" + source + ")")();
          if (!C.review) throw Error("Missing benchmark adapter");
          const began = performance.now(),
            r = C.review(graphs.baseline, graphs.final, {
              ringDistanceIndex: indexed,
            });
          const ms = performance.now() - began;
          delete r.report.totalMs;
          return { ms, data: JSON.stringify(r) };
        },
        { graphs, indexed },
      );
      const h = hash(result.data);
      digest ||= h;
      assert.equal(
        h,
        digest,
        "Full opening diagnostics, fallback graph and validation must remain identical",
      );
      const sample = { indexed, ms: result.ms, hash: h };
      samples.push(sample);
      console.log(JSON.stringify(sample));
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(
    "benchmark/ring-opening-results.json",
    JSON.stringify(
      {
        scope:
          "Full frozen poodle brush-opening/fallback review in Edge; two alternating pairs, no image/detection/fitting changes. Exact full graph, all intervals/warnings and validation. Not whole-generation timing or proof of the cause of a historical outlier.",
        inputHash: hash(bytes),
        htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
        samples,
      },
      null,
      2,
    ) + "\n",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
