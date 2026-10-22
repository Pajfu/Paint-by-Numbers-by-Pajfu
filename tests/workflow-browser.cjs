const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  sharp = require("sharp");
(async () => {
  const out = path.resolve("benchmark/outputs/ui-workflow");
  fs.mkdirSync(out, { recursive: true });
  const fixture = path.join(out, "fixture.png");
  await sharp(
    Buffer.from(
      '<svg width="520" height="520"><rect width="520" height="520" fill="#dcaa50"/><rect width="260" height="260" fill="#142846"/><rect x="260" y="260" width="260" height="260" fill="#aa1e3c"/></svg>',
    ),
  )
    .png()
    .toFile(fixture);
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const generations = [],
      page = await browser.newPage({
        viewport: { width: 1440, height: 1100 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let acceptReplacement = true;
    page.on("dialog", (d) =>
      d.type() === "confirm" && acceptReplacement ? d.accept() : d.dismiss(),
    );
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    assert(await page.locator("#crop-empty").isVisible());
    assert(!(await page.locator("#crop-content").isVisible()));
    assert(!(await page.locator("#image-colors").isVisible()));
    assert.equal(await page.locator("[data-workflow]").count(), 4);
    const before = await page.evaluate(() => {
      const W = 200,
        H = 160,
        cm = new Uint8Array(W * H),
        colors = [
          [210, 150, 90],
          [120, 50, 50],
          [50, 100, 120],
          [160, 170, 180],
        ],
        paints = colors.map((c) => ({ c, on: true, l: PBN.lab(c) }));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) cm[y * W + x] = Math.floor(x / 50);
      R = {
        W,
        H,
        cm,
        pal: paints,
        pri: new Uint8Array(W * H),
        px: 20,
        size: "45x55",
        land: false,
        minFontPt: 4.5,
        brushMm: 1,
        smoothing: "off",
        toleranceMm: 0,
        availablePalette: [
          ...paints,
          { c: [12, 90, 180], on: true, l: PBN.lab([12, 90, 180]) },
        ],
      };
      rf(R);
      tabTo("pv");
      return Array.from(R.cm);
    });
    const clickPoint = async (x, y) => {
      const p = await page.evaluate(
        ({ x, y }) => {
          const b = $("pv").getBoundingClientRect();
          return {
            x: b.left + (x / R.W) * b.width,
            y: b.top + (y / R.H) * b.height,
          };
        },
        { x, y },
      );
      await page.mouse.click(p.x, p.y);
    };
    await page.locator("#editor-viewport").scrollIntoViewIfNeeded();
    await clickPoint(75, 40);
    assert(await page.locator("#pop").isVisible());
    const choices = await page.evaluate(() => ({
      groups: [...$("paint-groups").querySelectorAll(".sw")].map((g) =>
        [...g.children].map((b) => b.dataset.color),
      ),
      pickerAbove:
        $("pk").getBoundingClientRect().top <
        $("paint-groups").getBoundingClientRect().top,
      bounds: [
        $("pop").getBoundingClientRect().right <= innerWidth,
        $("pop").getBoundingClientRect().bottom <= innerHeight,
      ],
    }));
    assert.deepEqual(choices.groups[0].sort(), ["#326478", "#d2965a"].sort());
    assert(choices.pickerAbove && choices.bounds.every(Boolean));
    assert.match(
      await page.locator("#color-panel-status").innerText(),
      /Nie jest wykluczona/,
    );
    await page.evaluate(() => {
      window.popupAvailableBefore = R.availablePalette;
      R.availablePalette = [
        ...R.availablePalette,
        ...Array.from({ length: 100 }, (_, i) => mk([i + 1, 88, 166])),
      ];
      pop(null, R.a.id[colorPanel.pixel]);
    });
    await page.locator("#pxb").click();
    assert.equal(
      await page.locator("#color-panel-status").getAttribute("data-excluded"),
      "true",
    );
    assert.match(await page.locator("#pxb").innerText(), /Przywróć/);
    assert(
      await page
        .locator('.paint-choice.excluded[data-color="#783232"]')
        .count(),
    );
    await page.evaluate(() => {
      exclude("#6458a6");
      $("color-panel-body").scrollTop = $("color-panel-body").scrollHeight;
    });
    assert(
      await page.evaluate(() => {
        const body = $("color-panel-body"),
          pop = $("pop").getBoundingClientRect(),
          status = $("color-panel-status").getBoundingClientRect(),
          actions = $("color-panel-actions").getBoundingClientRect();
        return (
          body.scrollTop > 0 &&
          status.top >= pop.top &&
          actions.bottom <= pop.bottom &&
          status.bottom <= body.getBoundingClientRect().top
        );
      }),
    );
    assert(await page.locator("#color-panel-regenerate").isVisible());
    await page
      .locator("#pop")
      .screenshot({ path: path.join(out, "popup-exclusions-scrolled.png") });
    await page.locator("#pxb").click();
    assert.match(
      await page.locator("#color-panel-status").innerText(),
      /Nie jest wykluczona/,
    );
    await page.evaluate(() => exclude("#783232"));
    assert.equal(
      await page.locator("#color-panel-status").getAttribute("data-excluded"),
      "true",
    );
    await page.evaluate(() => {
      restoreExcludedColor();
      R.availablePalette = popupAvailableBefore;
      pop(null, R.a.id[colorPanel.pixel]);
    });
    // A single floating panel survives selection, paint changes, undo and pan.
    const handle = page.locator("#color-panel-handle");
    const heading = await handle.boundingBox();
    await page.evaluate(() => {
      window.originalPanelHandle = $("color-panel-handle");
    });
    await page.mouse.move(heading.x + 40, heading.y + 10);
    await page.mouse.down();
    await page.mouse.move(1100, 110, { steps: 6 });
    await page.mouse.up();
    const moved = await page.locator("#pop").boundingBox();
    assert(moved.x > 950 && moved.y < 150);
    await clickPoint(25, 40);
    assert.equal(await page.locator("#pk").inputValue(), "#d2965a");
    await clickPoint(75, 40);
    assert.equal(await page.locator("#pk").inputValue(), "#783232");
    assert(
      await page.evaluate(
        () => originalPanelHandle === $("color-panel-handle"),
      ),
    );
    assert.deepEqual(await page.locator("#pop").boundingBox(), moved);
    await page.mouse.click(10, 10);
    assert(await page.locator("#pop").isVisible());
    // Exercise the browser's actual resize grip, in both directions.
    await page.mouse.move(
      moved.x + moved.width - 3,
      moved.y + moved.height - 3,
    );
    await page.mouse.down();
    await page.mouse.move(
      moved.x + moved.width - 83,
      moved.y + moved.height - 73,
      { steps: 6 },
    );
    await page.mouse.up();
    const smaller = await page.locator("#pop").boundingBox();
    assert(smaller.width < moved.width && smaller.height < moved.height);
    await page.mouse.move(
      smaller.x + smaller.width - 3,
      smaller.y + smaller.height - 3,
    );
    await page.mouse.down();
    await page.mouse.move(
      smaller.x + smaller.width + 27,
      smaller.y + smaller.height + 27,
      { steps: 6 },
    );
    await page.mouse.up();
    const resized = await page.locator("#pop").boundingBox();
    assert(resized.width > smaller.width && resized.height > smaller.height);
    await clickPoint(75, 40);
    assert.deepEqual(await page.locator("#pop").boundingBox(), resized);
    await page.screenshot({ path: path.join(out, "color-picker.png") });
    await page.locator("#close-color").click();
    await page.evaluate(() => {
      const b = $("editor-viewport").getBoundingClientRect();
      setEditorZoom(2, b.left, b.top);
    });
    assert.equal(await page.locator("#zoom-level").textContent(), "200%");
    await clickPoint(75, 40);
    assert.deepEqual(await page.locator("#pop").boundingBox(), resized);
    assert.equal(
      await page.evaluate(() => document.querySelector("#pop b").textContent),
      await page.evaluate(
        () => `Pole ${R.a.id[40 * R.W + 75]} · farba ${R.num[1]}`,
      ),
    );
    await page.locator(".paint-choice.neighbor").first().click();
    assert(await page.locator("#pop").isVisible());
    assert.equal(
      await page.locator("#pk").inputValue(),
      await page.evaluate(() => hex(R.pal[R.cm[40 * R.W + 75]].c)),
    );
    assert.notDeepEqual(await page.evaluate(() => Array.from(R.cm)), before);
    await page
      .getByRole("button", { name: "Cofnij zmianę", exact: true })
      .click();
    assert.deepEqual(await page.evaluate(() => Array.from(R.cm)), before);
    assert.equal(await page.locator("#zoom-level").textContent(), "200%");
    assert.equal(await page.locator("#pk").inputValue(), "#783232");
    await page.locator("#pan-view").click();
    const v = await page.locator("#editor-viewport").boundingBox();
    await page.mouse.move(v.x + v.width / 2, v.y + 150);
    await page.mouse.down();
    await page.mouse.move(v.x + v.width / 2 - 100, v.y + 130, { steps: 4 });
    await page.mouse.up();
    assert(await page.locator("#pop").isVisible());
    assert.deepEqual(await page.evaluate(() => Array.from(R.cm)), before);
    await page.locator("#pan-view").click();
    await page.locator("#zoom-fit").click();
    assert.equal(await page.locator("#zoom-level").textContent(), "100%");
    await page.mouse.move(v.x + 200, v.y + 150);
    await page.mouse.wheel(0, -240);
    assert(await page.evaluate(() => editorView.zoom > 1));
    assert(await page.locator("#pop").isVisible());
    await page.locator("#zoom-fit").click();
    assert.equal(
      await page.evaluate(() =>
        at({
          clientX: $("pv").getBoundingClientRect().left - 0.1,
          clientY: $("pv").getBoundingClientRect().top + 1,
        }),
      ),
      -1,
    );
    await page.evaluate(() => {
      const b = $("pv").getBoundingClientRect();
      pop({ clientX: b.left + 20, clientY: b.top + 20 }, R.a.id[40 * R.W + 75]);
    });
    await page.locator("#pk").fill("#0c5ab4");
    assert(
      await page.evaluate(() =>
        R.pal.some(
          (p) => hex(p.c) === "#0c5ab4" && R.cnt[R.pal.indexOf(p)] > 0,
        ),
      ),
    );
    await page
      .getByRole("button", { name: "Cofnij zmianę", exact: true })
      .click();
    await page.evaluate(() => {
      tabTo("crop");
    });
    assert(!(await page.locator("#pop").isVisible()));
    await page.locator("#fi").setInputFiles(fixture);
    await page.waitForFunction(() => !!img);
    await page.evaluate(() => {
      $("sc").value = "none";
    });
    await page.evaluate(() => {
      pal = [
        [220, 170, 80],
        [20, 40, 70],
        [170, 30, 60],
      ].map(mk);
      lists.push({ n: "UI regression", p: pal });
      li = lists.length - 1;
      rls();
      rp();
      $("smoothing").value = "off";
      $("nc").value = 6;
      $("production-profile").value = "1024";
      $("production-profile").onchange();
    });
    const generate = async (fromEditor = false) => {
      if (!fromEditor)
        await page.evaluate(() => {
          if (!$("dt").value) {
            $("dt").value = "3";
            upd();
          }
          tabTo("settings");
        });
      await page
        .locator(fromEditor ? "#color-panel-regenerate" : "#go")
        .click();
      await page.waitForFunction(
        () => !!R && !operationBusy,
        {},
        { timeout: 90000 },
      );
      assert.equal(await page.evaluate(() => taskProgress.active), false);
      assert(await page.locator("#task-progress.complete").isVisible());
      generations.push(
        await page.evaluate(() => ({
          profile: $("production-profile").value,
          seed: $("seed").value,
          free: $("free").checked,
          excluded: [...excl],
          fields: R.a.n,
          colors: R.used.length,
          timings: R.generationTiming,
          coreStages: R.stats.stageTimings,
        })),
      );
    };
    await generate();
    assert(await page.locator("#quality.ready").isVisible());
    assert(await page.locator("#image-colors").isVisible());
    assert(!(await page.locator("#image-colors-used").isVisible()));
    await page.locator("#image-colors > summary").click();
    assert(await page.locator("#image-colors-used").isVisible());
    assert.equal(
      await page.locator("#ucp button").count(),
      await page.evaluate(() => R.used.length),
    );
    await page.evaluate(() => {
      window.colorsBeforeExclude = R.cm.slice();
    });
    await page.evaluate(() => exclude("#DCAA50"));
    const restoreColor = page.getByRole("button", {
      name: "Przywróć kolor #DCAA50",
      exact: true,
    });
    assert(await restoreColor.isVisible());
    assert.equal(await page.locator("#ucp .excluded").count(), 1);
    assert.match(
      await page.locator("#image-colors-summary").textContent(),
      /1 wykluczonych/,
    );
    assert(
      await page.evaluate(() =>
        colorsBeforeExclude.every((v, i) => v === R.cm[i]),
      ),
    );
    await page.locator("#image-colors-available-title").click();
    assert.equal(
      await page.locator("#image-colors-available .excluded").count(),
      1,
    );
    assert.match(
      await page.locator("#image-colors-available .excluded").textContent(),
      /Wykluczony/,
    );
    await page.evaluate(() => {
      window.inactivePaint = pal.find((p) => p.on && !excl.has(hex(p.c)));
      inactivePaint.on = false;
      rp();
    });
    assert.equal(
      await page.locator("#image-colors-available .inactive").count(),
      1,
    );
    assert.match(
      await page.locator("#image-colors-available .inactive").textContent(),
      /Wyłączony/,
    );
    await page.evaluate(() => {
      inactivePaint.on = true;
      rp();
    });
    await page.screenshot({
      path: path.join(out, "colors-selected-excluded.png"),
      fullPage: true,
    });
    await restoreColor.click();
    assert.equal(
      await page.locator("#image-colors-excluded button").count(),
      0,
    );
    assert.equal(await page.locator("#exl i").count(), 0);
    await page.evaluate(() => exclude("#DCAA50"));
    await page.locator("#image-colors-restore").click();
    assert(await page.evaluate(() => !excl.size));
    assert(await page.locator("#image-colors-restore").isDisabled());
    await page.evaluate(() => exclude("#DCAA50"));
    assert.equal(
      await page.evaluate(() => document.body.dataset.stage),
      "edit",
    );
    assert(await page.locator("#regenerate-image").isVisible());
    assert(await page.locator("#regenerate-colors").isVisible());
    await page.evaluate(() => {
      window.regenerationBefore = R;
      hist.push(editSnapshot());
      window.regenerationSettings = JSON.stringify([
        crop,
        $("seed").value,
        $("dt").value,
        $("nc").value,
        $("size").value,
      ]);
      pop(null, R.a.fields.find((f) => hex(R.pal[f.color].c) === "#dcaa50").id);
      $("pop").style.left = "12px";
      $("pop").style.top = "12px";
    });
    assert.match(
      await page.locator("#color-panel-status").innerText(),
      /Wykluczona/,
    );
    acceptReplacement = false;
    await page.locator("#color-panel-regenerate").click();
    assert(
      await page.evaluate(() => R === regenerationBefore && hist.length > 0),
    );
    acceptReplacement = true;
    await page.evaluate(() => {
      window.regenerationBuild = build;
      build = async () => cancellable(new Promise(() => {}));
    });
    await page.locator("#color-panel-regenerate").click();
    await page.waitForFunction(() => operationBusy);
    assert(await page.locator("#regenerate-colors").isDisabled());
    assert(await page.locator("#color-panel-regenerate").isDisabled());
    assert(await page.locator("#pxb").isDisabled());
    await page.locator("#cancel-job").click();
    await page.waitForFunction(() => !operationBusy);
    assert(
      await page.evaluate(() => R === regenerationBefore && hist.length > 0),
    );
    await page.evaluate(() => {
      build = regenerationBuild;
    });
    await generate(true);
    assert(!(await page.locator("#pop").isVisible()));
    assert(
      await page.evaluate(
        () => R !== regenerationBefore && !hist.length && !redoStack.length,
      ),
    );
    assert(
      await page.evaluate(
        () =>
          JSON.stringify([
            crop,
            $("seed").value,
            $("dt").value,
            $("nc").value,
            $("size").value,
          ]) === regenerationSettings,
      ),
    );
    assert.equal(
      await page.evaluate(() => document.body.dataset.stage),
      "edit",
    );
    assert(
      !(await page.evaluate(() => R.pal.some((p) => hex(p.c) === "#dcaa50"))),
    );
    await page.evaluate(async () => {
      const saved = projectData();
      saved.excluded = saved.excluded.map((s) => s.toUpperCase());
      await openProject(new File([JSON.stringify(saved)], "ui.pbn"));
    });
    assert(
      await page.evaluate(() => excl.has("#dcaa50") && !excl.has("#DCAA50")),
    );
    assert.equal(await page.evaluate(() => selCol), "");
    assert(await restoreColor.isVisible());
    await page.reload();
    await page.waitForFunction(() => typeof excl !== "undefined");
    assert(await page.evaluate(() => excl.has("#dcaa50")));
    await page.locator("#fi").setInputFiles(fixture);
    await page.waitForFunction(() => !!img);
    await page.evaluate(() => tabTo("settings"));
    await page.locator("#image-colors > summary").click();
    assert(await restoreColor.isVisible());
    assert(!(await page.locator("#image-colors-used").isVisible()));
    await page.evaluate(() => {
      $("sc").value = "none";
    });
    await page.evaluate(() => {
      $("smoothing").value = "off";
      $("seed").value = 87;
      $("production-profile").value = "2000";
      $("production-profile").onchange();
    });
    await generate();
    assert(
      !(await page.evaluate(() => R.pal.some((p) => hex(p.c) === "#dcaa50"))),
    );
    await page.evaluate(() => {
      $("free").checked = true;
      $("free").dispatchEvent(new Event("change"));
    });
    assert.match(
      await page.locator("#image-colors-summary").textContent(),
      /paleta automatyczna/,
    );
    assert(!(await page.locator("#image-colors-available").isVisible()));
    assert(await restoreColor.isVisible());
    await generate();
    assert(
      await page.evaluate(() =>
        R.pal.every((p) => PBN.allowed([p.c], [...excl]).length === 1),
      ),
    );
    await page.evaluate(() => tabTo("settings"));
    await page.locator("#sgb").click();
    await page.waitForFunction(() => !operationBusy, {}, { timeout: 90000 });
    assert(await page.locator("#task-progress.complete").isVisible());
    assert.equal(await page.evaluate(() => taskProgress.kind), "Analiza kadru");
    assert(await page.evaluate(() => taskProgress.variant?.[1] > 0));
    // Use a bounded cancellable operation without changing production factory.
    await page.evaluate(() => {
      globalThis.uiCancelDone = exclusive(async (token) => {
        msg("Dopasowanie krzywych: 2 / 8");
        await cancellable(new Promise((resolve) => setTimeout(resolve, 3000)));
        checkOperation(token);
      });
    });
    assert(await restoreColor.isDisabled());
    assert(await page.locator("#image-colors-restore").isDisabled());
    assert.deepEqual(
      await page.evaluate(() => ({
        value: $("task-meter").value,
        max: $("task-meter").max,
      })),
      { value: 2, max: 8 },
    );
    await page.screenshot({ path: path.join(out, "progress.png") });
    await page.locator("#cancel-job").click();
    await page.waitForFunction(() => !operationBusy);
    assert(await page.locator("#task-progress.interrupted").isVisible());
    await page.evaluate(() => {
      $("dpi").value = 72;
      tabTo("tpl");
      $("export-panel").open = true;
    });
    const downloadPromise = page.waitForEvent("download");
    await page
      .locator("#export-options")
      .getByRole("button", { name: "PNG: wzornik", exact: true })
      .click();
    const download = await downloadPromise;
    assert(download.suggestedFilename().endsWith(".png"));
    await download.saveAs(path.join(out, "export.png"));
    assert((await sharp(path.join(out, "export.png")).metadata()).width > 1000);
    const combinedPromise = page.waitForEvent("download");
    await page
      .getByRole("button", {
        name: "PNG: obraz z numerami i paletą (do 150 DPI)",
        exact: true,
      })
      .click();
    const combinedDownload = await combinedPromise;
    assert(
      combinedDownload
        .suggestedFilename()
        .endsWith("-pomalowany-numery-paleta.png"),
    );
    await combinedDownload.saveAs(path.join(out, "numbered-with-palette.png"));
    assert.equal(
      (await sharp(path.join(out, "numbered-with-palette.png")).metadata())
        .density,
      72,
    );
    await page.evaluate(() => {
      $("export-panel").open = false;
      tabTo("pv");
    });
    await page.screenshot({
      path: path.join(out, "editor.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => pop(null, 0));
    assert(
      await page.evaluate(() => {
        const b = $("pop").getBoundingClientRect();
        return (
          b.left >= 0 &&
          b.top >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight
        );
      }),
    );
    await page.keyboard.press("Escape");
    assert(!(await page.locator("#pop").isVisible()));
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: path.join(out, "mobile.png"),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/workflow-results.json",
      JSON.stringify(
        {
          scope:
            "Native UI integration on synthetic input. Timings are actual generation observations, not a speed comparison or real-photo quality assessment. No gallery.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          checks: [
            "zoom-pan-hit-undo",
            "neighbor-first-picker",
            "persistent-draggable-resizable-panel",
            "exclusion-profile-seed-project-session-free",
            "visible-used-available-excluded-colors-and-restore-without-map-change",
            "analysis-progress-cancel",
            "single-png",
            "responsive",
          ],
          generations,
          passed: true,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS workflow: persistent draggable/resizable panel, zoom/pan/hit testing/undo, neighbor-first palette/full-inventory picker, actual exclusion/regeneration/profile/project/session, analysis/progress/cancel, single PNG, responsive layout and no page errors.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
