const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/palette-settings",
  );
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    errors = [],
    html = fs.readFileSync("malowanie-po-numerach.html"),
    server = http.createServer((req, res) => {
      if (req.url !== "/") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(html);
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let context, p;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
  }
  const q = (s) => p.locator(`#palette-settings [data-palette-${s}]`),
    show = () => p.locator(".project-actions [data-open-palettes]").click();
  try {
    await open();
    // Automation hides the ordinary header; its palette entry must be visible
    // without expanding advanced settings, including on a narrow viewport.
    await p.locator("#start-advanced > summary").click();
    await p.locator("#start-orders").click();
    await p.waitForFunction(() => document.body.dataset.stage === "automation");
    const automationPalettes = p.locator(
      "#p-orders .orders-topbar [data-open-palettes]",
    );
    assert.equal(await automationPalettes.count(), 1);
    for (const width of [1440, 390]) {
      await p.setViewportSize({ width, height: 1000 });
      assert(await automationPalettes.isVisible());
      await automationPalettes.click();
      assert(await p.locator("#palette-settings").isVisible());
      assert.equal(await q("rows").locator(".palette-color-row").count(), 150);
      await q("close").click();
      assert.equal(
        await p.evaluate(() => document.body.dataset.stage),
        "automation",
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await p.screenshot({ path: path.join(out, `automation-${width}.png`) });
    }
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.locator("#orders-normal").click();
    await show();
    assert.equal(await q("rows").locator(".palette-color-row").count(), 150);
    await q("copy").click();
    await q("name").fill("Paleta testowa");
    const first = q("rows").locator(".palette-color-row").first();
    await first
      .getByRole("textbox", { name: "HEX, kolor 1", exact: true })
      .fill("#123456");
    await first
      .getByRole("textbox", { name: "Nazwa koloru, kolor 1", exact: true })
      .fill("Testowy niebieski");
    await first
      .getByRole("textbox", { name: "Kod farby, kolor 1", exact: true })
      .fill("TEST-01");
    await q("save").click();
    const custom = await q("list").inputValue();
    await q("default").selectOption(custom);
    await q("name").fill("Moja domyślna");
    await q("save").click();
    assert.equal(
      await p.evaluate(() => defaultOrderPalette().n),
      "Moja domyślna",
    );
    await p.screenshot({ path: path.join(out, "desktop.png") });
    await context.close();
    await open();
    assert.deepEqual(
      await p.evaluate(() => ({
        n: lists[li].n,
        c: pal[0].c,
        code: pal[0].code,
      })),
      { n: "Moja domyślna", c: [18, 52, 86], code: "TEST-01" },
    );
    await show();
    // Malformed or ambiguous edits must not persist or silently drop a color.
    await q("rows")
      .locator(".palette-color-row")
      .first()
      .getByRole("textbox", { name: "HEX, kolor 1", exact: true })
      .fill("#XX0000");
    const saved = await p.evaluate(() =>
      localStorage.getItem(PALETTE_LIBRARY_KEY),
    );
    await q("save").click();
    assert.equal(
      await p.evaluate(() => localStorage.getItem(PALETTE_LIBRARY_KEY)),
      saved,
    );
    await q("rows")
      .locator(".palette-color-row")
      .first()
      .getByRole("textbox", { name: "HEX, kolor 1", exact: true })
      .fill("#123456");
    await q("name").fill("Paleta podstawowa — 150 kolorów");
    await q("save").click();
    assert.match(await q("notice").innerText(), /nazwie/);
    await q("name").fill("Moja domyślna");
    // Add and remove actual colors through the editor.
    await p.locator("#palette-settings details summary").click();
    await q("paste").fill("#010203\n7,8,9");
    await q("add").click();
    assert.equal(await q("rows").locator(".palette-color-row").count(), 152);
    await q("rows")
      .getByRole("button", { name: "Usuń kolor 152", exact: true })
      .click();
    await q("save").click();
    assert.equal(await p.evaluate(() => defaultOrderPalette().p.length), 151);
    assert(await q("delete").isDisabled());
    await q("list").selectOption("factory-150");
    await q("name").fill("Paleta edytowana");
    await q("save").click();
    await q("close").click();
    await p.reload();
    await show();
    assert.equal(await q("list").inputValue(), custom);
    await q("list").selectOption("factory-150");
    assert.equal(await q("name").inputValue(), "Paleta edytowana");
    p.once("dialog", (d) => d.accept());
    await q("reset").click();
    assert.equal(
      await q("name").inputValue(),
      "Paleta podstawowa — 150 kolorów",
    );
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(() => {
        const d = document.getElementById("palette-settings"),
          b = d.getBoundingClientRect();
        return (
          b.left >= 0 &&
          b.right <= innerWidth &&
          d.scrollWidth <= d.clientWidth + 1
        );
      }),
    );
    await p.screenshot({ path: path.join(out, "mobile.png") });
    await q("close").click();
    await p.setViewportSize({ width: 1440, height: 1000 });
    // A real ordinary generation, saved project and runner use palette snapshots.
    await p.locator("#fi").setInputFiles({
      name: "palette.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#123456"/><circle cx="90" cy="90" r="55" fill="#bca17b"/></svg>',
      ),
    });
    await p.waitForFunction(() => !!img);
    const result = await p.evaluate(async () => {
      $("sc").value = "none";
      $("dt").value = "3";
      $("free").checked = true;
      $("free").onchange({ target: $("free") });
      $("free").checked = false;
      $("free").onchange({ target: $("free") });
      await exclusive(gen);
      if (!R) throw Error($("st").textContent);
      const painting = JSON.stringify({
          cm: [...R.cm],
          pal: R.pal,
          labels: R.labels,
        }),
        originalLibrary = structuredClone(paletteLibrary),
        changed = structuredClone(paletteLibrary);
      changed.palettes.find((p) => p.id === changed.defaultId).p[0].c = [
        101, 67, 33,
      ];
      commitPaletteLibrary(changed);
      if (
        painting !==
        JSON.stringify({ cm: [...R.cm], pal: R.pal, labels: R.labels })
      )
        throw Error("Palette preferences changed the finished painting");
      commitPaletteLibrary(originalLibrary);
      const before = JSON.stringify([...R.cm]),
        stored = localStorage.getItem(PALETTE_LIBRARY_KEY),
        project = projectData();
      project.palettes = [
        { n: "Tylko projekt", p: [{ c: [1, 2, 3], on: true }] },
      ];
      project.activePalette = 0;
      await exclusive(() =>
        openProject(new File([JSON.stringify(project)], "test.pbn")),
      );
      return {
        stored: stored === localStorage.getItem(PALETTE_LIBRARY_KEY),
        default: defaultOrderPalette().n,
        project: lists[li].n,
        unchanged: before === JSON.stringify([...R.cm]),
        valid: R.pal.every((p) =>
          defaultOrderPalette().p.some((s) => hex(p.c) === hex(s.c)),
        ),
      };
    });
    assert.deepEqual(result, {
      stored: true,
      default: "Moja domyślna",
      project: "Tylko projekt",
      unchanged: true,
      valid: true,
    });
    // True isolated runner applies the current default before its real analysis/build.
    const runOrder = (paletteId) =>
      p.evaluate(async (paletteId) => {
        const selected = defaultOrderPalette(paletteId),
          before = JSON.stringify(projectData()),
          storage = localStorage.getItem(PALETTE_LIBRARY_KEY),
          root = await navigator.storage.getDirectory(),
          dir = await root.getDirectoryHandle("palette-order", {
            create: true,
          }),
          h = await dir.getFileHandle("test.svg", { create: true }),
          w = paletteId == null ? await h.createWritable() : null;
        // Rewriting invalidates the native File used by the inspector thumbnail.
        // The second run changes only palette settings, not source bytes.
        if (w) {
          await w.write(
            '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#123456"/><circle cx="90" cy="90" r="55" fill="#bca17b"/></svg>',
          );
          await w.close();
        }
        const order = (await OrderFolders.scan(root)).orders.find(
            (o) => o.name === "palette-order",
          ),
          row = order.items[0];
        row.settings = {
          size: "45x45",
          orientation: "portrait",
          profile: "1024",
          difficulty: 3,
          ...(paletteId == null ? {} : { paletteId }),
        };
        row.crop = {
          version: 1,
          sourceSha256: row.source.sha256,
          size: "45x45",
          orientation: "portrait",
          landscape: false,
          sourceWidth: 180,
          sourceHeight: 180,
          transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
          view: { x: 0.5, y: 0.5, z: 1 },
          background: "#ffffff",
          approvedAt: new Date().toISOString(),
        };
        const original = createOrderRunner;
        createOrderRunner = async (...args) => {
          const r = await original(...args),
            f = document.querySelector("iframe");
          f.contentWindow.eval('$("sc").value="none";$("dpi").value="72";');
          return r;
        };
        let outcome;
        try {
          await exclusive(async (token) => {
            outcome = await executeOrderPhoto(order, row, token, () => {});
          });
        } finally {
          createOrderRunner = original;
        }
        const files = outcome.files || row.result.files;
        const file = files.find((p) => p.endsWith("projekt.pbn"));
        let d = dir;
        const parts = file.split("/");
        for (const name of parts.slice(0, -1))
          d = await d.getDirectoryHandle(name);
        const data = JSON.parse(
          await (await (await d.getFileHandle(parts.at(-1))).getFile()).text(),
        );
        return {
          name: data.palettes[data.activePalette].n,
          selected:
            JSON.stringify(
              data.palettes[data.activePalette].p.map((p) => p.c),
            ) === JSON.stringify(selected.p.map((p) => p.c)),
          safe:
            before === JSON.stringify(projectData()) &&
            storage === localStorage.getItem(PALETTE_LIBRARY_KEY),
          frames: document.querySelectorAll("iframe").length,
        };
      }, paletteId);
    const runner = await runOrder(null);
    assert.deepEqual(runner, {
      name: "Moja domyślna",
      selected: true,
      safe: true,
      frames: 0,
    });
    // Per-photo inspector selection is independent of the normal editor and default.
    await p.evaluate(async () => {
      openOrderPreparation();
      const folder = await OrderFolders.scan(
        await navigator.storage.getDirectory(),
      );
      orderPreparation.folder = {
        ...folder,
        orders: folder.orders.filter((o) => o.name === "palette-order"),
      };
      window.beforeOrderPalette = JSON.stringify(projectData());
      window.beforePaletteLibrary = localStorage.getItem(PALETTE_LIBRARY_KEY);
      renderOrderPreparation();
    });
    const photoPalette = p.getByRole("combobox", {
      name: "Paleta: palette-order / test.svg",
      exact: true,
    });
    assert.equal(await photoPalette.inputValue(), "");
    assert.match(
      await photoPalette.locator('option[value=""]').innerText(),
      /Moja domyślna/,
    );
    await photoPalette.selectOption("factory-150");
    assert.equal(
      await p.evaluate(() => {
        const row = orderPreparation.folder.orders[0].items[0];
        return (
          OrderFolders.cropCurrent(row) &&
          OrderFolders.state(row).key === "stale"
        );
      }),
      true,
    );
    assert.equal(
      await p.evaluate(
        () =>
          JSON.stringify(projectData()) === beforeOrderPalette &&
          localStorage.getItem(PALETTE_LIBRARY_KEY) === beforePaletteLibrary,
      ),
      true,
    );
    await p.locator("#p-orders .orders-topbar [data-open-palettes]").click();
    await q("list").selectOption("factory-150");
    await q("name").fill("Paleta do zamówienia");
    await q("save").click();
    await q("close").click();
    assert.match(
      await photoPalette.locator("option:checked").innerText(),
      /Paleta do zamówienia/,
    );
    assert.equal(await photoPalette.inputValue(), "factory-150");
    assert.equal(
      await p.evaluate(() => defaultOrderPalette().n),
      "Moja domyślna",
    );
    await p.locator("#orders-save").click();
    await p.waitForFunction(() => !orderPreparation.busy);
    for (const width of [1440, 390]) {
      await p.setViewportSize({ width, height: 1000 });
      assert(await photoPalette.isVisible());
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await p.screenshot({
        path: path.join(out, `photo-palette-${width}.png`),
        fullPage: true,
      });
    }
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.reload();
    await p.evaluate(async () => {
      openOrderPreparation();
      const folder = await OrderFolders.scan(
        await navigator.storage.getDirectory(),
      );
      orderPreparation.folder = {
        ...folder,
        orders: folder.orders.filter((o) => o.name === "palette-order"),
      };
      renderOrderPreparation();
    });
    assert.equal(await photoPalette.inputValue(), "factory-150");
    const selectedName = await p.evaluate(
      () => defaultOrderPalette("factory-150").n,
    );
    const explicit = await runOrder("factory-150");
    assert.deepEqual(explicit, {
      name: selectedName,
      selected: true,
      safe: true,
      frames: 0,
    });
    await p.evaluate(() => {
      const row = orderPreparation.folder.orders[0].items[0];
      row.settings.paletteId = "deleted-palette";
      renderOrderPreparation();
    });
    assert.equal(await photoPalette.inputValue(), "deleted-palette");
    assert(
      await p
        .locator("#orders-inspector-content .order-generate-button")
        .isDisabled(),
    );
    assert.match(
      await p.locator("#orders-inspector-content [role=status]").innerText(),
      /nie jest dostępna/,
    );
    assert.equal(
      await p.evaluate(() => {
        try {
          defaultOrderPalette("deleted-palette");
          return false;
        } catch (_) {
          return true;
        }
      }),
      true,
    );
    assert.equal(
      await photoPalette.isEnabled(),
      true,
      JSON.stringify(
        await p.evaluate(() => ({
          busy: orderPreparation.busy,
          operationBusy,
          error: orderPreparation.folder.orders[0].items[0].error,
          orderError: orderPreparation.folder.orders[0].error,
        })),
      ),
    );
    await photoPalette.selectOption("");
    assert.equal(
      await p.evaluate(() =>
        OrderFolders.cropCurrent(orderPreparation.folder.orders[0].items[0]),
      ),
      true,
    );
    await p.evaluate(() => {
      orderPreparation.folder = null;
      renderOrderPreparation();
    });
    await p.locator("#orders-normal").click();
    await show();
    const beforeImport = await p.evaluate(() =>
      localStorage.getItem(PALETTE_LIBRARY_KEY),
    );
    await q("file").setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{bad"),
    });
    await p.waitForFunction(() =>
      document
        .querySelector("[data-palette-notice]")
        .textContent.includes("Nieprawidłowy plik JSON"),
    );
    assert.equal(
      await p.evaluate(() => localStorage.getItem(PALETTE_LIBRARY_KEY)),
      beforeImport,
    );
    await p.evaluate(() => {
      window.originalPaletteFileRead = File.prototype.text;
      File.prototype.text = function () {
        if (this.name === "late.json")
          return new Promise((r) => (window.releasePaletteFile = r));
        return originalPaletteFileRead.call(this);
      };
    });
    await q("file").setInputFiles({
      name: "late.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await q("close").click();
    await show();
    await p.evaluate(() => {
      releasePaletteFile(
        JSON.stringify({
          format: "pbn-palette",
          version: 1,
          name: "Spóźniona paleta",
          colors: [{ c: [1, 2, 3] }],
        }),
      );
      File.prototype.text = originalPaletteFileRead;
    });
    assert.equal(
      await p.evaluate(() => localStorage.getItem(PALETTE_LIBRARY_KEY)),
      beforeImport,
    );
    const imported = {
      format: "pbn-palette",
      version: 1,
      name: "Paleta importowana",
      colors: [
        { id: "my-a", c: [14, 35, 56], on: true, name: "Własny A", code: "A" },
        { id: "my-b", c: [80, 90, 100], on: true, name: "Własny B", code: "B" },
        {
          id: "my-c",
          c: [210, 220, 230],
          on: false,
          name: "Własny C",
          code: "C",
        },
      ],
    };
    await q("file").setInputFiles({
      name: "my-paints.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(imported)),
    });
    await p.waitForFunction(
      () =>
        document.querySelector("[data-palette-name]").value ===
        "Paleta importowana",
    );
    await q("default").selectOption(await q("list").inputValue());
    await q("close").click();
    await p.reload();
    assert.deepEqual(
      await p.evaluate(() => PaletteLibrary.colors(pal)),
      imported.colors,
    );
    assert.equal(await p.evaluate(() => lists[li].n), imported.name);
    // A saved local library from before the new factory remains private user data.
    await p.evaluate(() =>
      localStorage.setItem(
        PALETTE_LIBRARY_KEY,
        JSON.stringify({
          version: 1,
          defaultId: "saved-local",
          palettes: [
            {
              id: "saved-local",
              n: "Zapisana paleta",
              p: [{ id: "custom-rgb", c: [17, 34, 51], on: true }],
            },
          ],
        }),
      ),
    );
    await p.reload();
    assert.equal(await p.evaluate(() => lists[li].n), "Zapisana paleta");
    assert.deepEqual(await p.evaluate(() => pal[0].c), [17, 34, 51]);
    assert.equal(
      await p.evaluate(
        () =>
          paletteLibrary.palettes.find((p) => p.id === "factory-150").p.length,
      ),
      150,
    );
    assert.equal(await p.evaluate(() => !!paletteStorageIssue), false);
    // Existing local custom palettes import once, without treating a project as a library.
    await p.evaluate(() => {
      localStorage.removeItem(PALETTE_LIBRARY_KEY);
      localStorage.setItem(
        "pbn-lists",
        JSON.stringify([
          { n: "Dawna paleta", p: [{ c: [17, 34, 51], on: true }] },
        ]),
      );
      localStorage.setItem("pbn-default-list", "Dawna paleta");
    });
    await p.reload();
    assert.equal(await p.evaluate(() => lists[li].n), "Dawna paleta");
    await show();
    await q("new").click();
    const empty = await q("list").inputValue();
    await q("default").selectOption(empty);
    assert.match(await q("notice").innerText(), /przynajmniej jeden/);
    assert.notEqual(await q("default").inputValue(), empty);
    await q("name").fill("Niezapisana zmiana");
    p.once("dialog", (d) => d.dismiss());
    await q("close").click();
    assert(await p.locator("#palette-settings").isVisible());
    p.once("dialog", (d) => d.accept());
    await q("close").click();
    await show();
    await q("list").selectOption(empty);
    p.once("dialog", (d) => d.accept());
    await q("delete").click();
    assert.equal(
      await q("list").locator(`option[value="${empty}"]`).count(),
      0,
    );
    await q("close").click();
    await p.evaluate(() =>
      localStorage.setItem(PALETTE_LIBRARY_KEY, "{broken"),
    );
    await p.reload();
    assert.equal(
      await p.evaluate(() => lists[li].n),
      "Paleta podstawowa — 150 kolorów",
    );
    assert.equal(
      await p.evaluate(() => localStorage.getItem(PALETTE_LIBRARY_KEY)),
      "{broken",
    );
    await show();
    assert.match(await q("notice").innerText(), /nie zostały nadpisane/);
    // Failed preference writes cannot publish an unsaved default or name.
    await p.evaluate(() => {
      window.paletteOriginalSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function () {
        throw Error("Test quota");
      };
    });
    await q("name").fill("Nie powinno się zapisać");
    await q("save").click();
    assert.match(await q("notice").innerText(), /Nie udało się zapisać/);
    assert.equal(
      await p.evaluate(() => paletteLibrary.palettes[0].n),
      "Paleta podstawowa — 150 kolorów",
    );
    await p.evaluate(() => {
      Storage.prototype.setItem = window.paletteOriginalSet;
    });
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/palette-settings-results.json",
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(html)
            .digest("hex"),
          scope:
            "Native browser preferences, actual browser restart, synthetic ordinary generation and isolated OPFS order generation. No photo-quality or performance claim.",
          checks: {
            renameRGBMetadataAndFactoryReset: true,
            persistedDefaultAcrossRestart: true,
            invalidDuplicateEmptyDefaultAndStorageFailure: true,
            discardedDraftGuard: true,
            legacyLocalPaletteImport: true,
            projectDoesNotOverwriteLibrary: true,
            libraryDoesNotRecolorFinishedPainting: true,
            defaultUsedInNativeOrder: true,
            parentProjectAndPreferencesRetained: true,
            mobileWithoutHorizontalOverflow: true,
            localPaletteJSONImportAndRestart: true,
            visibleAutomationPaletteAccessDesktopAndMobile: true,
            perPhotoPaletteInspectorPersistenceAndGeneration: true,
            missingPaletteRejectsSilentFallback: true,
            previousLibraryPreservedWithNewFactory: true,
          },
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS palettes: edit names/RGB/metadata, factory reset, persistent default/restart, validation, mobile, real generation, project isolation and native order runner.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
