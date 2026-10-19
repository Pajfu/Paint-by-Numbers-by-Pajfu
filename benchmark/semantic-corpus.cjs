const assert = require("node:assert/strict");
const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path");
const root = path.join(__dirname, "..");
const pairs = process.env.PBN_PAIRS === "1";
const local = process.env.PBN_LOCAL === "1" || pairs,
  fixedPalette = process.env.PBN_PALETTE !== "free";
const cases = pairs
  ? require("../benchmark/local-pairs.json")
      .records.filter(
        (r) =>
          !process.env.PBN_IDS || process.env.PBN_IDS.split(",").includes(r.id),
      )
      .map((r) => ({ id: r.id, file: r.input.file }))
  : local
    ? JSON.parse(
        fs.readFileSync(
          path.join(root, "benchmark/local-manifest.json"),
          "utf8",
        ),
      )
    : ["portraits-01", "glasses-05", "cats-01", "dogs-05"].map((id) => ({
        id,
        file: "images/" + id + ".jpg",
      }));
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  try {
    const page = await browser.newPage(),
      records = [];
    await page.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    for (const item of cases) {
      const id = item.id,
        previous = await page.evaluate(() => imgSeq);
      await page
        .locator("#fi")
        .setInputFiles(path.resolve(root, "benchmark", item.file));
      await page.waitForFunction(
        (previous) => !!img && imgSeq > previous,
        previous,
      );
      await page.evaluate(() => {
        $("dt").value = "3";
        upd();
      });
      if (local)
        await page.evaluate(() => {
          const ratio = img.naturalWidth / img.naturalHeight;
          $("size").value = Math.abs(Math.log(ratio)) < 0.2 ? "65x65" : "45x65";
          $("land").checked = ratio > 1;
          const [w, h] = dm($("size").value, $("land").checked);
          crop.z = Math.min(1, ratio / (w / h), w / h / ratio);
          dc();
        });
      await page.evaluate(() => openWorkflowSettings());
      if (fixedPalette) await page.uncheck("#free");
      else await page.check("#free");
      await page.locator("#px").evaluate((e) => {
        e.value = "10";
      });
      if (!pairs) {
        await page.evaluate(() => {
          $("production-profile").value = "physical";
          $("production-profile").dispatchEvent(new Event("change"));
        });
        await page.locator("#nc").fill("20");
        await page
          .locator("#max-facets")
          .evaluate((el) => (el.closest("details").open = true));
        await page.locator("#max-facets").fill("1500");
      }
      await page.selectOption(
        "#sc",
        local
          ? "auto"
          : id.startsWith("cats") || id.startsWith("dogs")
            ? "animals"
            : "people",
      );
      await page.locator("#extra-settings").evaluate((e) => {
        e.open = true;
      });
      await page.check("#detdbg");
      await page.locator("#settings-done").click();
      await page.evaluate(() => tabTo("settings"));
      await page.locator("#go").click();
      await page.waitForFunction(() => !operationBusy, {}, { timeout: 180000 });
      const record = await page.evaluate(() => ({
        status: document.getElementById("st").textContent,
        faces: R?.nf,
        mode: R?.mode,
        quality: R?.quality,
        colors: R?.pal.map((p) => p.c),
        paletteName: lists[li].n,
        warnings: R?.semanticWarnings,
        detector: mpInfo.stage,
        error: mpFail,
        animalError: anFail,
        width: R?.W,
        height: R?.H,
        eyebrowPixels: R?.pri
          ? Array.from(R.pri).filter((p) => p === 8).length
          : 0,
      }));
      assert.ok(record.quality?.facets > 0, record.status);
      if (fixedPalette) {
        const allowed = new Set(
          require("../palettes/default.json").colors.map((p) => p.c.join(",")),
        );
        assert.ok(record.colors.every((c) => allowed.has(c.join(","))));
      }
      record.id = id;
      // Keep the corpus report compact; full per-field metrics are available in the app report.
      delete record.quality.fields;
      records.push(record);
      if (pairs) {
        const preview = await page.evaluate(() => {
          const c = document.createElement("canvas");
          c.width = R.W;
          c.height = R.H;
          drawResult(c.getContext("2d"), R, "done");
          return c.toDataURL("image/png").split(",")[1];
        });
        const output = path.join(root, "benchmark/outputs/production/ui");
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(
          path.join(output, id + ".png"),
          Buffer.from(preview, "base64"),
        );
      }
      console.log(JSON.stringify(record));
      await page.screenshot({
        path: path.join(root, "benchmark", id + "-semantics.png"),
        fullPage: true,
      });
    }
    fs.writeFileSync(
      path.join(
        root,
        pairs
          ? "benchmark/local-production-semantics.json"
          : fixedPalette
            ? local
              ? "benchmark/local-default-palette-semantics.json"
              : "benchmark/default-palette-semantics.json"
            : local
              ? "benchmark/local-semantics.json"
              : "benchmark/semantics.json",
      ),
      JSON.stringify(records, null, 2),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
