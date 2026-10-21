const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const rows = [];
  try {
    for (const batched of [false, true]) {
      const p = await browser.newPage(),
        errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(
        pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
      );
      await p.evaluate(require("./helpers/synthetic-canvas.cjs"));
      const row = await p.evaluate(async (batched) => {
        window.confirm = () => true; // Intentional draft replacement below.
        const W = 120,
          H = 120,
          cm = Uint8Array.from({ length: W * H }, (_, i) =>
            i % W < 40 + 5 * Math.sin(Math.floor(i / W) / 20)
              ? 0
              : i % W < 80 + 5 * Math.sin(Math.floor(i / W) / 20)
                ? 1
                : 2,
          );
        R = {
          // Both paths edit the SAME synthetic work. Independent generated
          // UUID/timestamp metadata would invalidate the exact SVG assertion.
          exportOrigin: {
            version: 1,
            patternId: "00000000-0000-4000-8000-000000000001",
            createdAt: "2026-10-19T00:00:00.000Z",
          },
          W,
          H,
          cm,
          px: 20,
          size: fixtureCanvas(W, H, 20),
          land: false,
          originalCM: cm.slice(),
          repairReferenceCM: cm.slice(),
          pri: new Uint8Array(cm.length),
          protect: new Uint8Array(cm.length),
          smoothing: "adaptive",
          toleranceMm: 1.2,
          minFontPt: 4.5,
          brushMm: 1,
          pal: [
            [70, 70, 70],
            [210, 210, 210],
            [70, 130, 90],
            [130, 60, 60],
          ].map((c, i) => ({ c, id: "paint" + i, on: true })),
          numberById: { paint0: 6, paint1: 9, paint2: 3, paint3: 4 },
        };
        R.protect[0] = 1;
        rf(R);
        await prepareAdaptiveContours(R);
        const source = document.createElement("canvas");
        source.width = source.height = 120;
        source.naturalWidth = source.naturalHeight = 120;
        orig = orig0 = img = source;
        hist = [];
        redoStack = [];
        $("fr").checked = false;
        tabTo("pv");
        const originalGeometry = R.geometry,
          oldWorker = runAdaptiveWorker,
          oldRf = rf,
          oldDiagnose = Paintability.diagnose;
        let jobs = 0,
          refreshes = 0,
          reviews = 0,
          repairs = 0;
        runAdaptiveWorker = (...args) => {
          jobs++;
          return oldWorker(...args);
        };
        rf = (...args) => {
          refreshes++;
          return oldRf(...args);
        };
        Paintability.diagnose = (...args) => {
          reviews++;
          return oldDiagnose(...args);
        };
        const oldRepair = runPaintabilityBatch;
        runPaintabilityBatch = () => {
          repairs++;
          throw Error("Manual edits must not run region repair");
        };
        try {
          const start = performance.now();
          for (const [pixel, color] of [
            [60 * W + 60, 3],
            [60 * W + 100, 1],
            [60 * W + 60, 1],
          ]) {
            const id = R.a.id[pixel];
            if (batched) await apply(id, color);
            else
              await editResult((candidate) => {
                for (let q = R.a.off[id]; q < R.a.off[id + 1]; q++)
                  candidate.cm[R.a.od[q]] = color;
              });
          }
          const editMs = performance.now() - start,
            beforeFinish = { jobs, refreshes, reviews };
          if (batched) {
            if (
              jobs ||
              refreshes ||
              reviews ||
              !R.editorPending ||
              R.geometry !== originalGeometry ||
              productionReady(R, true)
            )
              throw Error("Draft recalculated or passed export QA");
            const map = Array.from(R.cm);
            await undo();
            await $("redo").onclick();
            if (jobs || refreshes || !R.cm.every((c, i) => c === map[i]))
              throw Error("Draft Undo/Redo recalculated or changed edits");
            if (!$("quality-title").textContent.includes("oczekuje"))
              throw Error("Missing pending status");
          }
          const finalStart = performance.now();
          if (!(await finishEditorEdits())) throw Error("Finalization failed");
          const finalizeMs = performance.now() - finalStart,
            finalJobs = jobs;
          const finalFields = R.a.n,
            svg = svgDocument(R, false),
            finalMap = Array.from(R.cm),
            finalGeometry = JSON.stringify(R.geometry);
          if (!(await finishEditorEdits()) || jobs !== finalJobs)
            throw Error("Clean finalization repeated fitting");
          const image = paint(R, 3, "pnt").toDataURL("image/png");
          const integration = {};
          if (batched) {
            await apply(R.a.id[60 * W + 100], 3);
            const saved = projectData();
            if (!saved.result.editorPending || !saved.result.editorPartition)
              throw Error("Draft absent from project");
            const expected = Array.from(R.cm);
            const invalid = JSON.parse(JSON.stringify(saved)),
              live = R;
            invalid.result.editorPartition = new Array(W * H).fill(0);
            let rejected = false;
            try {
              await openProject(
                new File([JSON.stringify(invalid)], "invalid-draft.pbn"),
              );
            } catch {
              rejected = true;
            }
            if (
              !rejected ||
              R !== live ||
              !R.cm.every((v, i) => v === expected[i])
            )
              throw Error("Invalid draft changed the current project");
            integration.invalidDraftRejected = true;
            await openProject(new File([JSON.stringify(saved)], "draft.pbn"));
            if (
              !R.editorPending ||
              !R.geometry.adaptive ||
              !R.cm.every((v, i) => v === expected[i]) ||
              productionReady(R, true)
            )
              throw Error("Draft import lost edits/curves or trusts QA");
            integration.draftRoundtrip = true;
            const oldDl = dl,
              downloads = [];
            dl = (blob, name) => downloads.push({ blob, name });
            try {
              const button = [
                ...$("export-options").querySelectorAll("button"),
              ].find((b) => b.textContent === "SVG: wzornik");
              await button.onclick();
              if (
                R.editorPending ||
                downloads.length !== 1 ||
                !productionReady(R, true)
              )
                throw Error("SVG did not finalize draft");
              integration.svg = true;
              await apply(R.a.id[60 * W + 100], 1);
              $("dpi").value = "72";
              if (
                !(await exportPNG("tpl", "batch")) ||
                R.editorPending ||
                downloads.length !== 2
              )
                throw Error("PNG did not finalize draft");
              integration.png = true;
              await apply(R.a.id[60 * W + 100], 3);
              await printTiles("A4");
              if (R.editorPending || downloads.length !== 3)
                throw Error("Print did not finalize draft");
              integration.print = true;
            } finally {
              dl = oldDl;
            }
          }
          return {
            batched,
            editMs,
            finalizeMs,
            totalMs: editMs + finalizeMs,
            beforeFinish,
            finalJobs,
            repairs,
            fields: finalFields,
            svg,
            finalMap,
            finalGeometry,
            image,
            integration,
          };
        } finally {
          runAdaptiveWorker = oldWorker;
          rf = oldRf;
          Paintability.diagnose = oldDiagnose;
          runPaintabilityBatch = oldRepair;
        }
      }, batched);
      assert.deepEqual(errors, []);
      rows.push(row);
      await p.close();
    }
    assert.deepEqual(rows[1].finalMap, rows[0].finalMap);
    assert.equal(rows[1].svg, rows[0].svg);
    assert.equal(rows[1].finalGeometry, rows[0].finalGeometry);
    assert.equal(rows[1].repairs, 0);
    assert(rows[0].finalJobs > rows[1].finalJobs);
    assert(rows[1].finalJobs <= 1);
    const out = path.resolve(
      "benchmark/outputs/optimization-review/batch-edit-2026-10-15",
    );
    fs.mkdirSync(out, { recursive: true });
    for (const row of rows) {
      fs.writeFileSync(
        path.join(out, row.batched ? "batch.png" : "eager.png"),
        Buffer.from(row.image.split(",")[1], "base64"),
      );
      row.svgHash = crypto.createHash("sha256").update(row.svg).digest("hex");
      delete row.svg;
      delete row.finalGeometry;
      delete row.finalMap;
      delete row.image;
    }
    fs.writeFileSync(
      path.join(out, "index.html"),
      '<!doctype html><meta charset="utf-8"><h1>Edycja serią — syntetyczna regresja</h1><p>Pełne przeliczenie po każdym kolorze (po lewej) i raz po serii (po prawej). Finalny SVG identyczny.</p><img width="45%" src="eager.png"><img width="45%" src="batch.png">',
    );
    fs.writeFileSync(
      "benchmark/batch-edit-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native Edge comparison of three edits using the retained eager path versus batch editing in the same build. One run each, excludes fixture preparation. Not a full-image generation speedup. Final SVG/map/geometry exact; no automatic region repair.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          rows,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS batch: no fitting/QA between colors, fast Undo/Redo, identical final SVG, draft project roundtrip, SVG/PNG/print finalize automatically; " +
        JSON.stringify(rows),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
