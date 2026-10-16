const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  sharp = require("sharp");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/guided-workflow",
  );
  fs.mkdirSync(out, { recursive: true });
  const image = await sharp(
    Buffer.from(
      '<svg width="900" height="600"><rect width="900" height="600" fill="#dcaa50"/><rect width="420" height="600" fill="#142846"/><circle cx="650" cy="300" r="180" fill="#aa1e3c"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const stage = () => page.locator("body").getAttribute("data-stage");
    const shot = async (name) =>
      // Full-page capture resizes the viewport and triggers the editor's
      // responsive layout. Keep its real viewport while testing pan retention.
      page.screenshot({
        path: path.join(out, name + ".png"),
        fullPage: !name.startsWith("04-"),
      });
    assert.equal(await stage(), "start");
    assert(await page.locator("#upload-image").isVisible());
    assert(await page.locator("#load-project").isVisible());
    assert(await page.locator("#advanced-settings-body > aside").isHidden());
    assert(await page.locator(".workflow").isHidden());
    await shot("01-start");
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.locator("#upload-image").isVisible());
    assert(await page.locator("#load-project").isVisible());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await shot("01-start-mobile");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(() => {
      $("sc").value = "none";
    });
    const picker = page.waitForEvent("filechooser");
    await page.locator("#upload-image").click();
    await (
      await picker
    ).setFiles({ name: "sample.png", mimeType: "image/png", buffer: image });
    await page.waitForFunction(() => !!img);
    assert.equal(await stage(), "crop");
    await page.selectOption("#size", "45x65");
    assert(await page.locator("#land").isChecked());
    assert(await page.locator("#settings-panel").isHidden());
    await page.locator("#zm").fill("1.1");
    const accepted = await page.evaluate(() => crKey());
    await shot("02-crop");
    await page.locator("#go2").click();
    assert.equal(await stage(), "settings");
    assert(await page.locator("#go").isHidden());
    await page.selectOption("#production-profile", "2000");
    assert.equal(await page.evaluate(() => sugCache.v), null);
    await page.selectOption("#production-profile", "1024");
    await page.selectOption("#dt", "3");
    await page.waitForFunction(() => !operationBusy && !!sugCache.v, null, {
      timeout: 90000,
    });
    assert.equal(await page.evaluate(() => crKey()), accepted);
    assert.equal(await page.locator("#nc").inputValue(), "23");
    assert(await page.locator("#go").isVisible());
    assert(await page.locator("#go").isEnabled());
    assert.match(await page.locator("#settings-summary").innerText(), /23/);
    await page.locator("#settings-customize").click();
    assert(await page.locator("#settings-drawer").isVisible());
    await page.locator("#nc").fill("26");
    await page.locator("#settings-done").click();
    assert.match(await page.locator("#settings-summary").innerText(), /26/);
    await shot("03-settings");
    await page.locator("#settings-customize").click();
    await page.evaluate(() => {
      window.guidedCancel = exclusive(async (token) => {
        await cancellable(new Promise((resolve) => setTimeout(resolve, 5000)));
        checkOperation(token);
      });
    });
    assert(await page.locator("#settings-drawer").isHidden());
    await page.locator("#cancel-job").click();
    await page.waitForFunction(() => !operationBusy);
    assert.equal(await page.locator("#nc").inputValue(), "26");
    await page.locator("#go").click();
    await page.waitForFunction(() => !!R && !operationBusy, null, {
      timeout: 90000,
    });
    assert.equal(await stage(), "edit");
    assert(await page.locator("#to-export").isVisible());
    const timing = await page.evaluate(() => ({
      generation: R.generationTiming,
      analysis: sugCache.v.timing,
    }));
    assert(await page.locator("#export-panel").isHidden());
    await page.locator("#zoom-in").click();
    const zoom = await page.locator("#zoom-level").innerText();
    const scroll = await page.evaluate(() => {
      $("editor-viewport").scrollLeft = 70;
      $("editor-viewport").scrollTop = 30;
      return {
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      };
    });
    await page.evaluate(() => {
      const f = R.a.fields.find((f) => f.neighbors.size),
        neighbor = [...f.neighbors.keys()][0];
      apply(f.id, R.a.fields[neighbor].color);
    });
    assert(await page.evaluate(() => R.editorPending));
    // Finished preview is view-only, including a pending recolor. It must not
    // trigger repair/curve fitting or make any edit tool act on the preview.
    const previewSnapshot = await page.evaluate(() => {
      window.previewResult = R;
      window.previewGeometry = R.geometry;
      window.previewHist = hist.length;
      window.previewCm = Array.from(R.cm);
      window.previewPalette = JSON.stringify(R.pal);
      window.previewExpected = paint(
        R,
        editorRenderScale(R),
        "done",
      ).toDataURL();
      return {
        zoom: editorView.zoom,
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      };
    });
    await page.locator("#editor-show-finished").click();
    assert.equal(await stage(), "edit");
    assert.equal(
      await page.locator("#editor-show-finished").getAttribute("aria-pressed"),
      "true",
    );
    assert(
      await page.evaluate(() => $("pv").toDataURL() === window.previewExpected),
    );
    assert.deepEqual(
      await page.evaluate(() => ({
        zoom: editorView.zoom,
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      })),
      previewSnapshot,
    );
    // Include a destructive geometry tool, not only color selection.
    await page.evaluate(() => {
      $("edit-tool").value = "protect";
    });
    await page
      .locator("#editor-viewport")
      .click({ position: { x: 90, y: 90 } });
    assert(await page.locator("#pop").isHidden());
    assert(
      await page.evaluate(
        () =>
          R === window.previewResult &&
          R.geometry === window.previewGeometry &&
          R.editorPending &&
          hist.length === window.previewHist &&
          JSON.stringify(R.cm) ===
            JSON.stringify(Uint8Array.from(window.previewCm)) &&
          JSON.stringify(R.pal) === window.previewPalette,
      ),
    );
    await shot("04-finished-preview");
    await page.locator("#zoom-in").click();
    assert(
      await page.evaluate(
        () =>
          $("pv").toDataURL() ===
          paint(R, editorRenderScale(R), "done").toDataURL(),
      ),
    );
    await page.locator("#zoom-out").click();
    await page.locator("#editor-show-fields").click();
    await page.evaluate(() => {
      $("edit-tool").value = "color";
    });
    assert.equal(
      await page.locator("#editor-show-fields").getAttribute("aria-pressed"),
      "true",
    );
    await page
      .locator("#editor-viewport")
      .click({ position: { x: 90, y: 90 } });
    assert(await page.locator("#pop").isVisible());
    await page.locator("#close-color").click();
    // Restore the original pan after intentionally changing zoom above.
    await page.evaluate((scroll) => {
      $("editor-viewport").scrollLeft = scroll.left;
      $("editor-viewport").scrollTop = scroll.top;
    }, scroll);
    await shot("04-edit");
    await page.locator("#to-export").click();
    await page.waitForFunction(() => !operationBusy);
    assert.equal(await stage(), "export");
    assert(
      await page.evaluate(() => !R.editorPending && productionReady(R, true)),
    );
    assert(await page.locator("#export-panel").isVisible());
    assert(await page.locator("#editor-tools").isHidden());
    await shot("05-export");
    const download = page.waitForEvent("download");
    await page
      .locator("#export-options")
      .getByRole("button", { name: "SVG: wzornik", exact: true })
      .click();
    assert((await download).suggestedFilename().endsWith(".svg"));
    await page.locator("#back-to-editor").click();
    assert.equal(await page.locator("#zoom-level").innerText(), zoom);
    assert.deepEqual(
      await page.evaluate(() => ({
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      })),
      scroll,
    );
    assert.equal(await stage(), "edit");
    await page.evaluate(() => {
      window.beforeAutomationResult = R;
    });
    await page.locator("#open-orders").click();
    assert.equal(await stage(), "automation");
    assert(await page.evaluate(() => R === window.beforeAutomationResult));
    await page.locator("#orders-normal").click();
    assert.equal(await stage(), "edit");
    assert.equal(await page.locator("#zoom-level").innerText(), zoom);
    assert.deepEqual(
      await page.evaluate(() => ({
        left: $("editor-viewport").scrollLeft,
        top: $("editor-viewport").scrollTop,
      })),
      scroll,
    );
    const saved = await page.evaluate(() => projectData());
    const fresh = await browser.newPage();
    fresh.on("pageerror", (e) => errors.push(e.message));
    await fresh.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    await fresh.locator("#project-file").setInputFiles({
      name: "saved.pbn",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(saved)),
    });
    await fresh.waitForFunction(() => !!R && !operationBusy, null, {
      timeout: 90000,
    });
    assert.equal(
      await fresh.locator("body").getAttribute("data-stage"),
      "edit",
    );
    assert(await fresh.evaluate(() => productionReady(R, true)));
    await fresh.locator('[data-workflow="settings"]').click();
    assert(
      await fresh.evaluate(
        () => workflowView.settingsMode === "project" && !operationBusy,
      ),
    );
    await fresh.close();
    // Export navigation cannot bypass a real unresolved label.
    await page.evaluate(() => {
      for (let y = 20; y < 36; y++) R.cm[y * R.W + 30] = R.pal.length - 1;
      R.editorPending = false;
      delete R.editorPartition;
      rf(R);
      tabTo("pv");
    });
    await page.locator("#to-export").click();
    assert.equal(await stage(), "edit");
    assert(await page.locator("#production-issues").isVisible());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-workflow="crop"]').click();
    await shot("06-mobile-crop");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator("#open-settings").click();
    assert(
      await page.evaluate(() => {
        const b = $("settings-drawer").getBoundingClientRect();
        return b.left >= 0 && b.right <= innerWidth;
      }),
    );
    await page.keyboard.press("Escape");
    assert(await page.locator("#settings-drawer").isHidden());
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/guided-workflow-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native UI flow, not a photo-quality or speedup comparison. Real recommendation and generation pipeline, deferred editing, fresh SVG, saved-project restore without reanalysis, viewport retention and mobile/dialog controls.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          stages: ["start", "crop", "settings", "edit", "export"],
          checks: [
            "canvas-before-crop-confirmation",
            "orientation-before-acceptance",
            "no-analysis-before-difficulty",
            "automatic-recommendation",
            "manual-colors",
            "pending-edit-export",
            "finished-preview-no-mutation-or-finalization",
            "finished-preview-zoom-and-pan",
            "fresh-svg",
            "return-zoom-scroll",
            "project-settings-no-reanalysis",
            "blocking-field-return",
            "mobile-no-overflow",
            "dialog-escape",
          ],
          timing,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS guided workflow: start/crop/orientation/confirmation, automatic recommendations/manual override, generation/editor, pending-edit export, SVG, return zoom, fresh-session project, blocker navigation, mobile/dialog",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
