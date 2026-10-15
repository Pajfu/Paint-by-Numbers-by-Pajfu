const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await browser.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const select = (id, value) =>
      p.locator(id).evaluate((e, v) => {
        e.value = v;
        e.dispatchEvent(new Event("change"));
      }, value);
    assert.equal(await p.locator("#dt").inputValue(), "3");
    assert.equal(await p.locator('#dt option:not([value=""])').count(), 5);
    assert.equal(await p.locator("#sg").count(), 0);
    await p.evaluate(() => {
      $("nc").value = 26;
      $("nc").dispatchEvent(new Event("input"));
    });
    await select("#dt", "5");
    assert.equal(await p.locator("#nc").inputValue(), "26");
    assert.match(await p.locator("#difficulty-hint").textContent(), /150%/);
    await select("#production-profile", "2000");
    assert.equal(await p.locator("#dt").inputValue(), "5");
    await p
      .locator("#field-budget-mode")
      .evaluate((e) => (e.closest("details").open = true));
    await select("#field-budget-mode", "custom");
    assert.match(
      await p.locator("#difficulty-hint").textContent(),
      /własny limit/,
    );
    await select("#field-budget-mode", "auto");
    const rows = await p.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = c.height = 450;
      c.naturalWidth = c.width;
      c.naturalHeight = c.height;
      const x = c.getContext("2d");
      x.fillStyle = "#ddd";
      x.fillRect(0, 0, 450, 450);
      x.fillStyle = "#555";
      x.fillRect(0, 0, 225, 450);
      orig = orig0 = img = c;
      $("sc").value = "none";
      $("production-profile").value = "1024";
      $("smoothing").value = "off";
      $("free").checked = true;
      $("nc").value = 6;
      crop = { x: 0.5, y: 0.5, z: 1 };
      const rows = [];
      for (let difficulty = 1; difficulty <= 5; difficulty++) {
        $("dt").value = difficulty;
        const r = await build(42, outputPx());
        rf(r);
        rows.push({
          difficulty: r.fieldBudget.difficulty,
          limit: r.fieldBudget.limit,
          settings: r.settings.dt.value,
          detail: r.dt,
          colors: r.nc,
          font: r.minFontPt,
          brush: r.brushMm,
          unresolved: r.quality.unresolvedLabels,
        });
        R = r;
      }
      const saved = projectData();
      $("dt").value = 1;
      await openProject(new File([JSON.stringify(saved)], "difficulty.pbn"));
      if ($("dt").value !== "5" || R.fieldBudget.difficulty !== 5 || R.dt !== 5)
        throw Error("Difficulty lost in project roundtrip");
      if (!$("difficulty-hint").textContent.includes("150%"))
        throw Error("Stale difficulty hint");
      R.fieldBudget = {
        ...R.fieldBudget,
        mode: "auto",
        difficulty: 3,
        baseLimit: 200,
        limit: 1,
      };
      R.dt = 3;
      $("dt").value = "3";
      rf(R);
      if (!productionReady(R, true) || $("dt").value !== "5")
        throw Error("Automatic promotion did not update the selected level");
      const promoted = projectData();
      $("dt").value = "1";
      await openProject(new File([JSON.stringify(promoted)], "promoted.pbn"));
      if (
        R.dt !== 5 ||
        $("dt").value !== "5" ||
        R.settings.dt.value !== "5" ||
        R.fieldBudget.adjustment.requestedDifficulty !== 3 ||
        $("difficulty-notice").hidden ||
        !productionReady(R, true)
      )
        throw Error(
          "Automatic level, original request or notice lost in full project roundtrip",
        );
      $("field-budget-mode").value = "custom";
      $("max-facets").value = 1777;
      const custom = await build(42, outputPx(), { nc: 6, dt: 2 });
      if (custom.fieldBudget.limit !== 1777 || custom.dt !== 2)
        throw Error("Explicit variant/custom limit lost");
      return rows;
    });
    assert.equal(rows.length, 5);
    for (const [i, r] of rows.entries()) {
      assert.equal(r.difficulty, i + 1);
      assert.equal(r.detail, i + 1);
      assert.equal(r.settings, String(i + 1));
      assert.equal(r.colors, 6);
      assert.equal(r.font, 4.5);
      assert.equal(r.brush, 1);
      assert.equal(r.unresolved, 0);
      if (i) assert(r.limit > rows[i - 1].limit);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS difficulty: five native Worker levels, independent colors/profiles, custom override, variant and full project roundtrip including automatic promotion/notice; unchanged font/brush",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
