const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const { createSyntheticImage } = require("./helpers/synthetic-image.cjs");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const defaults = await page.evaluate(() => ({
      name: lists[li].n,
      count: pal.length,
      free: $("free").checked,
    }));
    assert.deepEqual(defaults, {
      name: "Paleta podstawowa — 150 kolorów",
      count: 150,
      free: false,
    });
    await page
      .locator("#fi")
      .setInputFiles(await createSyntheticImage("cats-01.jpg"));
    await page.waitForFunction(() => typeof img !== "undefined" && !!img);
    await page.evaluate(() => {
      $("dt").value = "3";
      upd();
    });
    await page.evaluate(() => {
      $("sc").value = "none";
      $("production-profile").value = "physical";
      $("production-profile").dispatchEvent(new Event("change"));
      $("nc").value = 20;
      $("free").checked = true;
      $("px").value = 10;
      tabTo("settings");
    });
    await page.locator("#go").click();
    try {
      await page.waitForFunction(
        () => typeof R !== "undefined" && !!R && !operationBusy,
        {},
        { timeout: 120000 },
      );
    } catch (error) {
      console.error(
        "Generation timeout diagnostic",
        await page.evaluate(() => ({
          status: $("st").textContent,
          busy: operationBusy,
          hasResult: !!R,
          profile: $("production-profile").value,
        })),
      );
      throw error;
    }
    const summary = await page.evaluate(() => ({
      quality: R.quality,
      colors: R.used.length,
      stats: R.stats,
      generationTiming: R.generationTiming,
      geometry: R.geometry.chains.length,
    }));
    fs.mkdirSync(path.join(root, "benchmark/outputs"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "benchmark/outputs/browser-summary.json"),
      JSON.stringify(summary, null, 2) + "\n",
    );
    console.log(
      JSON.stringify({
        colors: summary.colors,
        fields: summary.quality.facets,
        labelCoverage: summary.quality.labelCoverage,
        chains: summary.geometry,
        generationTiming: summary.generationTiming,
      }),
    );
    assert.ok(summary.colors > 0);
    assert.ok(summary.geometry > 0);
    assert(
      summary.generationTiming.totalMs >=
        summary.generationTiming.buildMs +
          summary.generationTiming.preparationMs,
    );
    const exported = await require("../scripts/browser-cli.cjs").convert(
      await createSyntheticImage("cats-01-cli.jpg"),
      path.join(root, "benchmark/outputs/browser-cli-test.svg"),
      {
        controls: {
          size: "45x45",
          px: "10",
          sc: "none",
          free: true,
          seed: 42,
          nc: 20,
        },
      },
      browser,
    );
    const uiState = await page.evaluate(() => ({
      cm: Array.from(R.cm),
      labels: R.labels,
    }));
    assert.deepEqual(
      exported.result.cm,
      uiState.cm,
      "Browser CLI must match UI pixels",
    );
    assert.deepEqual(
      exported.labels,
      uiState.labels,
      "Browser CLI must match UI typography",
    );
    const roundtrip = await page.evaluate(async () => {
      const cm = Array.from(R.cm),
        numbers = { ...R.num },
        saved = JSON.stringify(projectData());
      await openProject(new File([saved], "roundtrip.pbn"));
      return {
        equal: cm.every((c, i) => R.cm[i] === c),
        numbers: JSON.stringify(numbers) === JSON.stringify(R.num),
      };
    });
    assert.ok(roundtrip.equal && roundtrip.numbers);
    assert.ok(
      await page.evaluate(async () => {
        const before = R,
          saved = projectData();
        saved.history = [{ cm: [999], pal: R.pal }];
        try {
          await openProject(new File([JSON.stringify(saved)], "broken.pbn"));
          return false;
        } catch {
          return R === before;
        }
      }),
      "Invalid history must leave current project intact",
    );
    assert.ok(
      await page.evaluate(async () => {
        const before = editSnapshot(),
          index = R.cm[0],
          number = R.num[index];
        R.pal.push(structuredClone(R.pal[index]));
        R.cm[0] = R.pal.length - 1;
        rf(R);
        const valid =
          R.used.filter((i) => R.num[i] === number).length === 1 &&
          R.cnt.reduce((a, b) => a + b, 0) === R.cm.length;
        await restoreEdit(before);
        return valid;
      }),
      "Split paint IDs share one legend entry and preserve total area",
    );
    const edit = await page.evaluate(async () => {
      const previous = R.cm.slice(),
        r = R.a.fields.find((f) => f.color !== R.a.fields[0].color);
      if (!r) return true;
      await apply(r.id, R.a.fields[0].color);
      await undo();
      return previous.every((c, i) => R.cm[i] === c);
    });
    assert.ok(edit);
    await page.screenshot({
      path: path.join(root, "benchmark/browser-preview.png"),
      fullPage: true,
    });
    const svg = await page.evaluate(() => svgDocument(R, true));
    assert.ok(svg.includes("data-field"));
    assert.ok(!svg.includes("NaN"));
    assert.ok(!svg.includes("undefined"));
    await page.evaluate(() => {
      $("free").checked = false;
      paintingSaved(); // The following action intentionally regenerates the fixture.
      tabTo("settings");
    });
    await page.locator("#go").click();
    await page.waitForFunction(() => !operationBusy, null, { timeout: 120000 });
    const allowed = new Set(
      require("../palettes/default.json").colors.map((p) => p.c.join(",")),
    );
    assert.ok(
      (await page.evaluate(() => R.pal.map((p) => p.c))).every((c) =>
        allowed.has(c.join(",")),
      ),
    );
    assert.ok(
      await page.evaluate(() => {
        const before = JSON.stringify(R.pal),
          originalPrompt = window.prompt,
          inventory = new Set((R.availablePalette || []).map((p) => hex(p.c))),
          forbidden = Array.from({ length: 256 }, (_, i) =>
            hex([1, 2, i]),
          ).find((c) => !inventory.has(c));
        if (!inventory.size || !forbidden)
          throw Error("Missing inventory for rejection test");
        selCol = hex(R.pal[0].c);
        window.prompt = () => forbidden;
        try {
          $("global-color").onclick();
          return JSON.stringify(R.pal) === before;
        } finally {
          window.prompt = originalPrompt;
        }
      }),
      "Global edit must not invent a paint outside the project inventory",
    );
    await page.evaluate(() => tabTo("settings"));
    await page.locator("#go").click();
    await page.locator("#cancel-job").click();
    await page.waitForFunction(() => !operationBusy);
    assert.ok((await page.locator("#st").textContent()).includes("Anul"));
    assert.deepEqual(errors, []);
    console.log(
      "PASS browser: load, generation, geometry, project roundtrip, undo, SVG, cancellation; no page errors.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
