const { chromium } = require("playwright"),
  sharp = require("sharp"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
(async () => {
  const fixture = path.join(root, "benchmark/outputs/production-fixture.png");
  fs.mkdirSync(path.dirname(fixture), { recursive: true });
  await sharp(
    Buffer.from(
      '<svg width="2200" height="2200"><rect width="2200" height="2200" fill="#c9b8a1"/><path d="M300 750 Q900 350 1800 700 L1800 750 Q900 400 300 800Z" fill="#352b24"/><rect x="1100" y="1000" width="20" height="800" fill="#544432"/></svg>',
    ),
  )
    .png()
    .toFile(fixture);
  const b = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const p = await b.newPage(),
      errors = [],
      phases = [];
    const select = (id, value) =>
      p.locator(id).evaluate((e, v) => {
        e.value = v;
        e.dispatchEvent(new Event("change"));
      }, value);
    p.on("console", (m) => {
      if (m.text().startsWith("PRODUCTION_PHASE "))
        phases.push({ at: Date.now(), stage: m.text().slice(17) });
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => (d.type() === "confirm" ? d.accept() : d.dismiss()));
    const load = async () => {
      await p.goto(
        "file:///" +
          path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
      );
      await p.locator("#fi").setInputFiles(fixture);
      await p.waitForFunction(() => !!img);
      await p.evaluate(() => {
        $("dt").value = "3";
        upd();
      });
      await select("#sc", "none");
      await p.evaluate(() => {
        new MutationObserver(() =>
          console.log(
            "PRODUCTION_PHASE " + document.querySelector("#st").textContent,
          ),
        ).observe(document.querySelector("#st"), {
          childList: true,
          subtree: true,
          characterData: true,
        });
      });
    };
    const generate = async () => {
      await p.evaluate(() => {
        if (!$("dt").value) {
          $("dt").value = "3";
          upd();
        }
        tabTo("settings");
      });
      await p.click("#go");
      try {
        await p.waitForFunction(
          () => !!R && !operationBusy,
          {},
          { timeout: 120000 },
        );
      } catch (error) {
        const status = await p.evaluate(() => ({
          stage: $("st").textContent,
          busy: operationBusy,
          profile: $("production-profile").value,
          hasWorker: !!engineWorker,
          hasResult: !!R,
        }));
        fs.writeFileSync(
          path.join(root, "benchmark/outputs/production-timeout.json"),
          JSON.stringify({ status, phases }, null, 2),
        );
        throw error;
      }
      return p.evaluate(() => ({
        W: R.W,
        H: R.H,
        cm: Array.from(R.cm),
        pal: R.pal.map((p) => p.c),
        strips: R.stats.strips,
        nonManualSingletons:
          Paintability.microfieldMetrics(R).nonManualSingletons,
      }));
    };
    await load();
    const first = await generate();
    assert.equal(first.W, 1024);
    assert.equal(first.H, 1024);
    assert.equal(first.strips, 0);
    assert.equal(first.nonManualSingletons, 0);
    const automaticSingletons = await p.evaluate(async () => {
      const r = {
        ...R,
        cm: R.cm.slice(),
        pri: new Uint8Array(R.cm.length),
        protect: null,
      };
      const p = 5 * r.W + 5;
      r.cm[p] = (r.cm[p] + 1) % r.pal.length;
      r.pri[p] = 15;
      await prepareProduction(r);
      return Paintability.microfieldMetrics(r).nonManualSingletons;
    });
    assert.equal(
      automaticSingletons,
      0,
      "Full prepareProduction must remove automatic singleton",
    );
    const conflictPreview = await p.evaluate(async () => {
      const r = {
        ...R,
        cm: R.cm.slice(),
        pri: new Uint8Array(R.cm.length),
        protect: new Uint8Array(R.cm.length).fill(1),
      };
      const pixel = 5 * r.W + 5;
      r.protect[pixel] = 0;
      r.pri[pixel] = 15;
      r.cm[pixel] = (r.cm[pixel] + 1) % r.pal.length;
      await prepareProduction(r);
      return {
        preview: !!r.geometry,
        conflict: r.microfieldResolution.warnings.includes(
          "noAdmissibleMicrofieldMerge",
        ),
        exportReady: productionReady(r, true),
      };
    });
    assert.deepEqual(conflictPreview, {
      preview: true,
      conflict: true,
      exportReady: false,
    });
    const blocked = await p.evaluate(async () => {
      const original = R,
        bad = { ...R, cm: R.cm.slice(), pri: new Uint8Array(R.cm.length) };
      const pixel = 5 * bad.W + 5;
      bad.cm[pixel] = (bad.cm[pixel] + 1) % bad.pal.length;
      bad.pri[pixel] = 15;
      bad.protect = new Uint8Array(bad.cm.length);
      bad.protect[pixel] = 1;
      const expected = bad.cm[pixel];
      await prepareProduction(bad);
      R = bad;
      let downloads = 0,
        svgBlocked = false;
      const originalDownload = dl;
      dl = () => downloads++;
      try {
        svgDocument(bad);
      } catch (e) {
        svgBlocked = /Eksport zablokowany/.test(e.message);
      }
      await exportPNG("tpl", "blocked");
      printTiles("A4");
      const result = {
        ready: productionReady(bad, true),
        svgBlocked,
        downloads,
        preserved: bad.cm[pixel] === expected,
        projectSaved: projectData().format === "pbn-project",
      };
      dl = originalDownload;
      R = original;
      return result;
    });
    assert.deepEqual(blocked, {
      ready: false,
      svgBlocked: true,
      downloads: 0,
      preserved: true,
      projectSaved: true,
    });
    await select("#production-profile", "2000");
    assert.equal(await p.locator("#min-facet-pixels").inputValue(), "13");
    const detailed = await generate();
    assert.equal(detailed.W, 2000);
    await select("#production-profile", "1024");
    const again = await generate();
    assert.deepEqual(
      again,
      first,
      "Changing profiles must invalidate the prepared image",
    );
    await load();
    assert.deepEqual(
      await generate(),
      first,
      "Refresh must preserve deterministic generation",
    );
    await p
      .locator("#paintability-mode")
      .evaluate((el) => (el.closest("details").open = true));
    assert.equal(await p.locator("#paintability-mode").isVisible(), false);
    const identicalBaseline = await p.evaluate(async () => {
      $("paintability-mode").value = "legacy";
      const a = await build(42, outputPx());
      $("paintability-mode").value = "physical";
      const b = await build(42, outputPx());
      return (
        a.W === b.W &&
        a.H === b.H &&
        a.cm.every((v, i) => v === b.cm[i]) &&
        JSON.stringify(a.pal) === JSON.stringify(b.pal) &&
        a.stats.strips === b.stats.strips
      );
    });
    assert.equal(
      identicalBaseline,
      true,
      "Mode must not change the visual baseline, palette or raster",
    );
    assert.equal(await p.locator("#max-facets").inputValue(), "1500");
    await generate();
    const budget1024 = await p.evaluate(() => R.quality.paintabilityBudget);
    assert.equal(await p.locator("#field-budget-mode").inputValue(), "auto");
    const automaticBudget = await p.evaluate(() => R.fieldBudget);
    assert.ok(automaticBudget.limit > 0 && automaticBudget.limit < 10000);
    assert.ok(automaticBudget.actual <= automaticBudget.limit);
    assert.ok(budget1024.targetFacets < 2000);
    await select("#production-profile", "2000");
    assert.equal(await p.locator("#max-facets").inputValue(), "1500");
    await generate();
    const budget2000 = await p.evaluate(() => R.quality.paintabilityBudget);
    assert.ok(Math.abs(budget1024.minAreaMm2 - budget2000.minAreaMm2) < 1e-9);
    assert.equal(budget1024.targetFacets, budget2000.targetFacets);
    await p.evaluate(async () => {
      const before = {
          original: Array.from(R.originalCM),
          repair: Array.from(R.repairReferenceCM),
          state: structuredClone(R.repairState),
        },
        saved = projectData();
      saved.controls["paintability-mode"] = { value: "legacy" };
      await openProject(new File([JSON.stringify(saved)], "physical.pbn"));
      if (
        JSON.stringify(Array.from(R.originalCM)) !==
        JSON.stringify(before.original)
      )
        throw Error(
          "Original color reference changed during project roundtrip",
        );
      if (
        JSON.stringify(Array.from(R.repairReferenceCM)) !==
          JSON.stringify(before.repair) ||
        JSON.stringify(R.repairState) !== JSON.stringify(before.state)
      )
        throw Error(
          "Local repair reference or cumulative budget changed during project roundtrip",
        );
    });
    assert.equal(
      await p.locator("#paintability-mode").inputValue(),
      "physical",
    );
    await p.evaluate(() => {
      $("paintability-mode").value = "legacy";
    });
    await select("#production-profile", "1024");
    assert.deepEqual(errors, []);
    const small = path.join(root, "benchmark/outputs/production-small.png");
    await sharp(fixture).resize(300, 200, { fit: "fill" }).png().toFile(small);
    const previous = await p.evaluate(() => imgSeq);
    await p.locator("#fi").setInputFiles(small);
    await p.waitForFunction((n) => imgSeq > n, previous);
    assert.equal(
      (await generate()).W,
      200,
      "A smaller source crop must not be enlarged",
    );
    await p.evaluate(async () => {
      const saved = projectData();
      delete saved.controls["production-profile"];
      delete saved.controls["paintability-mode"];
      $("paintability-mode").value = "physical";
      await openProject(new File([JSON.stringify(saved)], "legacy.pbn"));
    });
    assert.equal(
      await p.locator("#production-profile").inputValue(),
      "physical",
    );
    assert.equal(
      await p.locator("#paintability-mode").inputValue(),
      "physical",
    );
    const unknown = await p.evaluate(() => {
      const r = {
        ...R,
        W: 20,
        H: 20,
        px: 1,
        cm: new Uint8Array(400),
        pri: null,
        brushMm: 0.2,
        settings: {
          ...R.settings,
          "paintability-mode": { value: "physical" },
          "min-area-mm2": { value: "6.45" },
          "fields-per-dm2": { value: "41" },
          "max-facets": { value: "0" },
        },
      };
      rf(r);
      return {
        reliable: r.quality.widthMetricReliable,
        problems: productionProblems(r).length,
        ready: productionReady(r, true),
      };
    });
    assert.deepEqual(unknown, { reliable: false, problems: 0, ready: false });
    console.log(
      "PASS production: 1024/16, 2000/13, thin-strip cleanup disabled, profile switches and refresh deterministic.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
