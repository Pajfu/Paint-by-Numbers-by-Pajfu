// Browser-measured engine snapshot -> isolated contour prototype. No app edits.
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const A = require("./lib/engine-contour-adapter.cjs"),
  G = require("./lib/contour-graph.cjs"),
  F = require("./lib/adaptive-contour.cjs");
(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replace(/\\/g, "/"),
    );
    const rows = [];
    const total = performance.now();
    for (const px of [16, 40]) {
      let t = performance.now();
      const snapshot = await page.evaluate((px) => {
        const W = 4 * px,
          H = W,
          mm = 10 / px;
        const cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = ((i % W) + 0.5) * mm,
            y = (Math.floor(i / W) + 0.5) * mm;
          if (Math.hypot(x - 8, y - 20) < 4) return 2;
          if (x > 34.5 && x < 37.5 && y > 5 && y < 35) return 3;
          return x < 22 + 4 * Math.sin(y / 9) ? 0 : 1;
        });
        const r = {
          W,
          H,
          cm,
          px,
          size: "45x45",
          minFontPt: 4.5,
          brushMm: 1,
          toleranceMm: 0.4,
          smoothing: "strong",
          pal: [80, 130, 180, 220].map((v, i) => ({
            id: "p" + i,
            c: [v, v, v],
            l: PBN.lab([v, v, v]),
          })),
          numberById: { p0: 1, p1: 2, p2: 3, p3: 6666 },
        };
        rf(r);
        const context = document.createElement("canvas").getContext("2d");
        const measure = (text, font) => {
          context.font = font + "px sans-serif";
          const m = context.measureText(text);
          return {
            width: m.width,
            height: Math.max(
              font,
              m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
            ),
          };
        };
        return {
          px,
          W,
          H,
          cm: Array.from(cm),
          geometry: r.geometry,
          labels: r.labels.map((l) => ({
            ...l,
            metrics: l.unresolved
              ? null
              : PBN.labelMetrics(l.text, l.font, measure, l.angle),
          })),
          labelSvg: r.labels
            .filter((l) => !l.unresolved)
            .map((l) =>
              PBN.numberLabelSVG(
                { ...l, x: l.x * mm, y: l.y * mm, font: l.font * mm },
                "#222",
              ),
            )
            .join(""),
        };
      }, px);
      const snapshotMs = performance.now() - t,
        original = JSON.stringify(snapshot);
      t = performance.now();
      const graph = A.adapt(snapshot),
        adapterMs = performance.now() - t;
      t = performance.now();
      const baseline = G.validate(graph),
        baselineValidationMs = performance.now() - t;
      assert.equal(baseline.ok, true, JSON.stringify(baseline));
      t = performance.now();
      const candidates = A.fitCandidates(graph, { toleranceMm: 0.6 }),
        fitMs = performance.now() - t;
      t = performance.now();
      const result = G.applyCandidates(graph, candidates),
        validationMs = performance.now() - t;
      assert.deepEqual(
        result,
        G.applyCandidates(graph, candidates, { pairSearch: "all" }),
        "Indexed and exhaustive graph validation must agree",
      );
      assert.ok(
        result.decisions.some((d) => d.ok),
        "At least one real chain must be accepted",
      );
      assert.ok(
        candidates.some(
          (c) => c.seamPoint && result.decisions.find((d) => d.id === c.id)?.ok,
        ),
        "Closed engine island must also be smoothed",
      );
      assert.equal(JSON.stringify(snapshot), original);
      assert.deepEqual(
        result.graph.faces.map((f) => f.labels),
        graph.faces.map((f) => f.labels),
      );
      // Remeasure geometry in production label QA, keeping the original numbers.
      const paths = result.graph.faces.map((f) =>
        G.rings(result.graph, f, 0.002).map((r) =>
          r.map((p) => p.map((v) => (v * px) / 10)),
        ),
      );
      const labelChecks = await page.evaluate(
        ({ paths, labels, px }) =>
          labels
            .filter((l) => !l.unresolved)
            .map((l) => {
              const angle = ((l.angle || 0) * Math.PI) / 180,
                c = Math.cos(angle),
                s = Math.sin(angle);
              const rotated = paths[l.r].map((r) =>
                r.map(([x, y]) => [c * x + s * y, -s * x + c * y]),
              );
              return PBN.labelFits(
                rotated,
                c * l.x + s * l.y,
                -s * l.x + c * l.y,
                l.metrics.width,
                l.metrics.height,
                (0.15 * px) / 10,
              );
            }),
        { paths, labels: snapshot.labels, px },
      );
      assert.ok(labelChecks.every(Boolean));
      assert.ok(
        snapshot.labels.some((l) => l.angle),
        "Exercise actual rotated engine label",
      );
      const locked = A.adapt({ ...snapshot, lockedFields: [0, 1, 2, 3] });
      assert.equal(A.fitCandidates(locked).length, 0);
      assert.deepEqual(
        locked.edges.map((e) => e.segments),
        graph.edges.map((e) => e.segments),
      );
      const edge = graph.edges.find((e) => e.id === candidates[0].id);
      const start = edge.segments[0].points[0],
        end = edge.segments.at(-1).points.at(-1);
      const bad = {
        id: edge.id,
        segments: [{ type: "C", points: [start, [-10, 10], [-10, 30], end] }],
      };
      const rejection = G.applyCandidates(result.graph, [bad]);
      assert.equal(rejection.decisions[0].ok, false);
      assert.deepEqual(rejection.graph, result.graph);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 40 40">${result.graph.faces.map((f, i) => `<path fill="${["#faf0d8", "#c6dfde", "#d5bb97", "#e9cebc"][i]}" fill-rule="evenodd" d="${A.facePath(result.graph, f)}"/>`).join("")}<g fill="none" stroke="#555" stroke-width=".22" stroke-linejoin="round" stroke-linecap="round">${result.graph.edges.map((e) => `<path d="${F.pathData(e)}"/>`).join("")}</g><g font-family="sans-serif" text-anchor="middle" dominant-baseline="central">${snapshot.labelSvg}</g></svg>`;
      const svgCheck = await page.evaluate((svg) => {
        const d = new DOMParser().parseFromString(svg, "image/svg+xml");
        return {
          errors: d.querySelectorAll("parsererror").length,
          paths: d.querySelectorAll("path").length,
        };
      }, svg);
      assert.equal(svgCheck.errors, 0);
      t = performance.now();
      const preview = await browser.newPage({
        viewport: { width: 400, height: 400 },
      });
      let rendered;
      try {
        await preview.setContent("<style>body{margin:0}</style>" + svg);
        await preview.evaluate(() => document.fonts.ready);
        rendered = await preview.evaluate(() => {
          const root = document.querySelector("svg");
          return [...root.querySelectorAll("text")].map((text) => {
            const group = text.parentElement,
              b = group.getBBox();
            const matrix = root.getCTM().inverse().multiply(group.getCTM());
            return [
              [b.x - 0.15, b.y - 0.15],
              [b.x + b.width + 0.15, b.y - 0.15],
              [b.x + b.width + 0.15, b.y + b.height + 0.15],
              [b.x - 0.15, b.y + b.height + 0.15],
            ].map(([x, y]) => {
              const p = new DOMPoint(x, y).matrixTransform(matrix);
              return [p.x, p.y];
            });
          });
        });
        const actual = structuredClone(result.graph);
        actual.faces.forEach((f) => (f.labels = []));
        snapshot.labels
          .filter((l) => !l.unresolved)
          .forEach((l, i) =>
            actual.faces[l.r].labels.push({ polygon: rendered[i] }),
          );
        assert.equal(
          G.validate(actual).ok,
          true,
          "Rendered SVG glyphs with margin must fit",
        );
        const previewDir = path.join(__dirname, "outputs/adaptive-contour");
        fs.mkdirSync(previewDir, { recursive: true });
        await preview.screenshot({
          path: path.join(previewDir, `engine-browser-${px}.png`),
        });
      } finally {
        await preview.close();
      }
      const svgQaAndPreviewMs = performance.now() - t;
      const dir = path.join(__dirname, "outputs/adaptive-contour");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `engine-${px}.svg`), svg);
      rows.push({
        px,
        fields: graph.faces.length,
        chains: graph.edges.length,
        holes: graph.faces.reduce((n, f) => n + f.rings.length - 1, 0),
        readableLabels: labelChecks.length,
        unresolved: snapshot.labels.filter((l) => l.unresolved).length,
        rotatedLabels: snapshot.labels.filter((l) => l.angle).length,
        decisions: result.decisions,
        deliberateRejection: rejection.decisions[0],
        snapshotMs,
        adapterMs,
        baselineValidationMs,
        fitMs,
        validationMs,
        svgQaAndPreviewMs,
      });
    }
    const hash = (file) =>
      crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(__dirname, file)))
        .digest("hex");
    const report = {
      scope:
        "Synthetic 40 mm map processed by actual rf and Edge Canvas font metrics. Isolated SVG, not production export. No photo or brush certification. Validation time includes repeated baseline checks.",
      hashes: Object.fromEntries(
        [
          "lib/engine-contour-adapter.cjs",
          "lib/contour-graph.cjs",
          "lib/contour-spatial-index.cjs",
          "lib/adaptive-contour.cjs",
          "lib/continuous-guide.cjs",
          "lib/closed-contour.cjs",
          "../src/engine/core.js",
          "../src/export/vector.js",
        ].map((f) => [f, hash(f)]),
      ),
      rows,
      totalMs: performance.now() - total,
    };
    fs.writeFileSync(
      path.join(__dirname, "engine-contour-results.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report.rows, null, 2));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
