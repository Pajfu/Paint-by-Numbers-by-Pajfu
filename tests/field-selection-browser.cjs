const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const results = [],
    errors = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const smoothing of ["off", "strong", "adaptive"]) {
      const row = await page.evaluate(async (smoothing) => {
        const W = 120,
          H = 120,
          px = 20;
        const cm = Uint8Array.from({ length: W * H }, (_, i) => {
          const x = i % W,
            y = Math.floor(i / W);
          if ((x - 30) ** 2 + (y - 35) ** 2 < 81) return 2; // Hole.
          if (x > 90 && y < 60) return 3; // Three-way junction.
          return x < px * (3 + 0.65 * Math.sin(y / px)) ? 0 : 1;
        });
        R = {
          W,
          H,
          px,
          cm,
          size: "45x45",
          land: false,
          smoothing,
          toleranceMm: 1.2,
          minFontPt: 4.5,
          brushMm: 1,
          pri: new Uint8Array(W * H),
          pal: [
            [70, 70, 70],
            [210, 210, 210],
            [130, 60, 60],
            [60, 130, 90],
          ].map((c) => ({ c, on: true, l: lab(...c) })),
        };
        hist = [];
        redoStack = [];
        $("fr").checked = false;
        rf(R);
        if (smoothing === "adaptive") await prepareAdaptiveContours(R);
        tabTo("pv");
        const before = JSON.stringify({
          cm: Array.from(R.cm),
          geometry: R.geometry,
          labels: R.labels,
          num: R.num,
          svg: svgDocument(R),
        });
        // Oracle uses the actual filled SVG paths, independently of raster IDs.
        // Highest ID wins on the shared edge, as in ascending fill/render order.
        const context = document.createElement("canvas").getContext("2d"),
          paths = R.geometry.paths.map(
            (p, i) => new Path2D(R.geometry.faceData?.[i] || PBN.pathData(p)),
          ),
          rect = $("pv").getBoundingClientRect();
        let mismatch = 0,
          shifted = [],
          queries = 0;
        const start = performance.now();
        for (let y = 0.5; y < H; y++)
          for (let x = 0.5; x < W; x++) {
            let expected = -1;
            for (let i = paths.length - 1; i >= 0; i--)
              if (context.isPointInPath(paths[i], x, y, "evenodd")) {
                expected = i;
                break;
              }
            const actual = at({
              clientX: rect.left + (x / W) * rect.width,
              clientY: rect.top + (y / H) * rect.height,
            });
            if (actual !== expected) mismatch++;
            if (
              expected >= 0 &&
              expected !== R.a.id[Math.floor(y) * W + Math.floor(x)]
            ) {
              let clearance = 0;
              for (const d of [0.05, 0.1, 0.2, 0.3, 0.4]) {
                if (
                  ![
                    [-d, 0],
                    [d, 0],
                    [0, -d],
                    [0, d],
                  ].every(([dx, dy]) =>
                    context.isPointInPath(
                      paths[expected],
                      x + dx,
                      y + dy,
                      "evenodd",
                    ),
                  )
                )
                  break;
                clearance = d;
              }
              shifted.push({ x, y, expected, clearance });
            }
            queries++;
          }
        const queryMs = performance.now() - start;
        const checks = [
          [30, 35],
          [90, 60],
          [0, 0],
          [120, 30],
          [-0.01, 30],
          [30, 120],
        ].map(([x, y]) => {
          let expected = -1;
          if (x >= 0 && y >= 0 && x < W && y < H)
            for (let i = paths.length - 1; i >= 0; i--)
              if (context.isPointInPath(paths[i], x, y, "evenodd")) {
                expected = i;
                break;
              }
          return {
            x,
            y,
            expected,
            actual: at({
              clientX: rect.left + (x / W) * rect.width,
              clientY: rect.top + (y / H) * rect.height,
            }),
          };
        });
        return {
          smoothing,
          mismatch,
          shifted: shifted
            .sort((a, b) => b.clearance - a.clearance)
            .slice(0, 8),
          queries,
          queryMs,
          checks,
          accepted: R.adaptiveState?.report.accepted || 0,
          unchanged:
            before ===
            JSON.stringify({
              cm: Array.from(R.cm),
              geometry: R.geometry,
              labels: R.labels,
              num: R.num,
              svg: svgDocument(R),
            }),
        };
      }, smoothing);
      assert.equal(
        row.mismatch,
        0,
        `${smoothing}: visible geometry and hit testing disagree`,
      );
      for (const p of row.checks)
        assert.equal(
          p.actual,
          p.expected,
          `${smoothing}: hole/junction/outer edge ${JSON.stringify(p)}`,
        );
      assert(row.unchanged, "Selection must not mutate the map, labels or SVG");
      if (smoothing === "adaptive") {
        assert(
          row.accepted > 0 && row.shifted.length > 0,
          "Regression needs a real accepted displaced curve",
        );
        const point = row.shifted[0];
        await page.locator("#editor-viewport").scrollIntoViewIfNeeded();
        for (const zoom of [1, 2, 4]) {
          await page.evaluate(
            ({ zoom, point }) => {
              $("pop").hidden = true;
              setEditorZoom(zoom);
              const viewport = $("editor-viewport"),
                rect = $("pv").getBoundingClientRect(),
                box = viewport.getBoundingClientRect();
              viewport.scrollLeft +=
                rect.left +
                (point.x / R.W) * rect.width -
                box.left -
                viewport.clientWidth / 2;
              viewport.scrollTop +=
                rect.top +
                (point.y / R.H) * rect.height -
                box.top -
                viewport.clientHeight / 2;
            },
            { zoom, point },
          );
          const click = await page.evaluate((point) => {
            const rect = $("pv").getBoundingClientRect();
            return {
              x: rect.left + (point.x / R.W) * rect.width,
              y: rect.top + (point.y / R.H) * rect.height,
            };
          }, point);
          await page.mouse.move(click.x, click.y);
          const hover = await page.evaluate((point) => {
            const c = $("ov"),
              x = Math.floor((point.x / R.W) * c.width),
              y = Math.floor((point.y / R.H) * c.height);
            return {
              field: hv,
              alpha: c.getContext("2d").getImageData(x, y, 1, 1).data[3],
            };
          }, point);
          assert.equal(hover.field, point.expected);
          assert(
            hover.alpha > 0,
            "Highlight must cover the visible part beyond the raw raster field",
          );
          await page.mouse.click(click.x, click.y);
          assert(
            (await page.locator("#pop b").textContent()).startsWith(
              `Pole ${point.expected} ·`,
            ),
            JSON.stringify({
              zoom,
              point,
              click,
              heading: await page.locator("#pop b").textContent(),
              hit: await page.evaluate(
                (p) => at({ clientX: p.x, clientY: p.y }),
                click,
              ),
            }),
          );
        }
        const edit = await page.evaluate((point) => {
          window.selectionBeforeCM = R.cm.slice();
          window.selectionBeforeIds = R.a.id.slice();
          const color = R.a.fields[point.expected].color,
            replacement = (color + 1) % R.pal.length;
          return { replacement: hex(R.pal[replacement].c), index: replacement };
        }, point);
        await page
          .locator(`.paint-choice[data-color="${edit.replacement}"]`)
          .click();
        await page.waitForFunction(() => !operationBusy);
        assert(
          await page.evaluate(
            ({ point, index }) =>
              R.cm.every(
                (c, i) =>
                  c ===
                  (selectionBeforeIds[i] === point.expected
                    ? index
                    : selectionBeforeCM[i]),
              ),
            { point, index: edit.index },
          ),
        );
        await page
          .getByRole("button", { name: "Cofnij zmianę", exact: true })
          .click();
        await page.waitForFunction(() => !operationBusy);
        assert(
          await page.evaluate(() =>
            R.cm.every((c, i) => c === selectionBeforeCM[i]),
          ),
        );
        await page.mouse.move(0, 0);
        assert.equal(
          await page.evaluate(() => hv),
          -1,
          "Leaving the image clears hover",
        );
      }
      results.push(row);
    }
    const indexed = await page.evaluate(() => {
      const W = 600,
        H = 600;
      R = {
        W,
        H,
        px: 20,
        cm: Uint8Array.from(
          { length: W * H },
          (_, i) =>
            (Math.floor((i % W) / 20) + Math.floor(Math.floor(i / W) / 20)) % 2,
        ),
        smoothing: "off",
        toleranceMm: 0,
        minFontPt: 4.5,
        brushMm: 1,
        size: "45x45",
        land: false,
        pal: [
          [70, 70, 70],
          [210, 210, 210],
        ].map((c) => ({ c, on: true, l: lab(...c) })),
      };
      rf(R);
      const start = performance.now(),
        index = fieldSelection(R),
        buildMs = performance.now() - start;
      const original = CanvasRenderingContext2D.prototype.isPointInPath;
      let tests = 0,
        mismatch = 0;
      CanvasRenderingContext2D.prototype.isPointInPath = function (...args) {
        tests++;
        return original.apply(this, args);
      };
      const began = performance.now();
      try {
        for (let i = 0; i < 5000; i++) {
          const x = ((i * 137) % W) + 0.25,
            y = ((i * 83) % H) + 0.75;
          if (index.hit(x, y) !== R.a.id[Math.floor(y) * W + Math.floor(x)])
            mismatch++;
        }
      } finally {
        CanvasRenderingContext2D.prototype.isPointInPath = original;
      }
      const queryMs = performance.now() - began,
        reused = fieldSelection(R) === index;
      rf(R);
      return {
        fields: R.a.n,
        queries: 5000,
        pathTests: tests,
        mismatch,
        buildMs,
        queryMs,
        reused,
        invalidated: fieldSelection(R) !== index,
      };
    });
    assert.equal(indexed.mismatch, 0);
    assert(indexed.reused && indexed.invalidated);
    assert(
      indexed.pathTests < indexed.queries * 8,
      "Index must avoid testing all 900 fields on every pointer event",
    );
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/field-selection-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native Edge: visible SVG geometry vs hit testing, real adaptive curves, holes/junctions, native zoom/pan/click/paint/Undo and hover. No photo generation or speedup claim.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          results,
          indexed,
          passed: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS field selection: visible paths, holes/junctions, native zoom/pan, hover, paint/Undo; selection leaves SVG unchanged.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
