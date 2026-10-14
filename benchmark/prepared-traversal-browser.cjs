// Native fitting A/B only; no segmentation, contours QA rerun or gallery.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright"),
  { contourBundle, names } = require("../scripts/contour-bundle.cjs");
const [input] = process.argv.slice(2);
if (!input) throw Error("Usage: PRIVATE_SNAPSHOT");
const bytes = fs.readFileSync(input),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  html = fs.readFileSync("malowanie-po-numerach.html"),
  fullWarmup = process.argv.includes("--full-warmup"),
  bundle = contourBundle()
    .replace(
      "function createAdaptiveContours()",
      "function createTraversalProbe()",
    )
    .replace(
      "return load('controller.cjs');",
      "return {A:load('engine-contour-adapter.cjs'),M:load('geometry-measure.cjs')};",
    ),
  samples = [];
assert(bundle.includes("return {A:load("));
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    await page.addScriptTag({ content: bundle });
    const selected = await page.evaluate(
      ({ snapshot, fullWarmup }) => {
        const { A, M } = createTraversalProbe(),
          graph = A.adapt(snapshot);
        const edges = graph.edges
          .filter((e) => !e.manual && !e.outer)
          .sort(
            (a, b) =>
              Number(b.from === b.to) - Number(a.from === a.to) ||
              M.length(b.raw) - M.length(a.raw) ||
              a.id - b.id,
          );
        globalThis.traversalFit = (mode, warm = false) => {
          const began = performance.now(),
            candidates = A.fitCandidates(
              {
                ...graph,
                edges: warm && !fullWarmup ? edges.slice(0, 100) : edges,
              },
              {
                toleranceMm: 1.2,
                endpointWeight: 2,
                cornerWindowMm: 6,
                referenceCache: true,
                preparedTraversal: mode,
              },
            );
          const ms = performance.now() - began;
          return {
            ms,
            candidates: candidates.length,
            json: JSON.stringify(candidates),
          };
        };
        traversalFit(false, true);
        traversalFit(true, true);
        return edges.length;
      },
      { snapshot: JSON.parse(bytes).snapshot, fullWarmup },
    );
    let digest;
    for (const mode of [false, true, true, false]) {
      const before = os.freemem(),
        row = await page.evaluate((mode) => traversalFit(mode), mode),
        after = os.freemem(),
        actual = hash(row.json);
      digest ||= actual;
      assert.equal(
        actual,
        digest,
        "All native candidates/bounds/fallback/order must be exact",
      );
      const sample = {
        preparedTraversal: mode,
        ms: row.ms,
        candidates: row.candidates,
        hash: actual,
        hostFreeMemory: { before, after },
      };
      samples.push(sample);
      console.log(JSON.stringify(sample));
    }
    const mean = (mode) =>
        samples
          .filter((s) => s.preparedTraversal === mode)
          .reduce((s, r) => s + r.ms, 0) / 2,
      report = {
        scope:
          "Native Edge complete frozen fitting queue, 1.2 mm. Two alternating pairs after warmup, exact full candidates/bounds/fallback/order. Fit only, not total generation. Canonical offline factory uses a benchmark-only adapter export; production API unchanged.",
        inputHash: hash(bytes),
        htmlHash: hash(html),
        browserVersion: browser.version(),
        selected,
        warmupEdges: fullWarmup ? selected : Math.min(100, selected),
        identical: true,
        idleSleepRequested:
          process.env.PBN_BENCHMARK_IDLE_SLEEP_REQUEST === "1",
        samples,
        meanMs: { reference: mean(false), preparedTraversal: mean(true) },
        sourceHashes: Object.fromEntries(
          names.map((n) => [
            n,
            hash(fs.readFileSync(path.join("src/engine/contours", n + ".cjs"))),
          ]),
        ),
      };
    fs.writeFileSync(
      "benchmark/prepared-traversal-browser-results.json",
      JSON.stringify(report, null, 2) + "\n",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
