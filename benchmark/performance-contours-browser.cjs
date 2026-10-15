const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  os = require("node:os");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  baseline = "benchmark/outputs/performance-stages/before.html",
  quick = process.argv.includes("--quick"),
  cases = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!cases.length)
  cases.push("animal-portrait", "group-standard", "animal-scene");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  const rows = [];
  try {
    for (const [caseIndex, id] of cases.entries()) {
      const bytes = fs.readFileSync(
          "benchmark/outputs/brush-certificate-frozen-review/" +
            id +
            "-1-private.json",
        ),
        saved = JSON.parse(bytes);
      let expected;
      // Two alternating pairs; map/labels are frozen, all contour QA stays active.
      for (const mode of quick
        ? caseIndex % 2
          ? ["after", "before"]
          : ["before", "after"]
        : ["before", "after", "after", "before"]) {
        // Fresh page per trial: do not retain two large renderer maps/heaps.
        const page = await browser.newPage(),
          file = mode === "before" ? baseline : "malowanie-po-numerach.html";
        await page.goto("file:///" + path.resolve(file).replaceAll("\\", "/"));
        await page.evaluate((result) => {
          window.reviewInput = decodeResult(result);
          rf(reviewInput);
        }, saved.result);
        const freeBefore = os.freemem(),
          r = await page.evaluate(async () => {
            const start = performance.now();
            await prepareAdaptiveContours(reviewInput);
            if (!reviewInput.adaptiveState)
              throw Error(reviewInput.adaptiveError);
            const totalMs = performance.now() - start,
              svg = svgDocument(reviewInput, false),
              report = reviewInput.adaptiveState.report;
            return {
              svg,
              totalMs,
              timings: report.timings,
              counts: report.counts,
              accepted: report.accepted,
              cores: report.brushCores.counts,
              fields: reviewInput.a.n,
            };
          });
        const digest = hash(r.svg);
        expected ||= digest;
        assert.equal(digest, expected, id + " exact SVG");
        delete r.svg;
        const row = {
          id,
          mode,
          inputHash: hash(bytes),
          svgHash: digest,
          hostFreeBytes: { before: freeBefore, after: os.freemem() },
          ...r,
        };
        rows.push(row);
        console.log(JSON.stringify(row));
        await page.close();
      }
    }
    fs.writeFileSync(
      "benchmark/performance-contours-browser-results.json",
      JSON.stringify(
        {
          scope:
            "Full controller/Worker on accepted maps; fresh page per trial, excludes segmentation/detection, exact SVG; no gallery. " +
            (quick
              ? "One pair per photo, order alternates between photos, not a universal speedup estimate."
              : "A/B/B/A per photo; no full fitting warmup."),
          htmlHashes: {
            before: hash(fs.readFileSync(baseline)),
            after: hash(fs.readFileSync("malowanie-po-numerach.html")),
          },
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
