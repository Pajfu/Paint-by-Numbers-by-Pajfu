const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http"),
  assert = require("node:assert/strict");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-review",
  );
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(out, "profile-")),
    errors = [],
    server = http.createServer((req, res) => {
      if (req.url !== "/") return res.writeHead(404).end();
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(fs.readFileSync("malowanie-po-numerach.html"));
    });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  async function open() {
    context = await chromium.launchPersistentContext(profile, {
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
      viewport: { width: 1440, height: 1000 },
    });
    await context.addInitScript(() => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(
          "review-orders",
        );
    });
    const p = context.pages()[0];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  }
  const idle = (p) =>
    p.waitForFunction(() => !orderPreparation.busy && !operationBusy, null, {
      timeout: 180000,
    });
  async function choose(p) {
    await p.evaluate(() => openOrderPreparation());
    await p.locator("#orders-choose").click();
    await idle(p);
  }
  async function review(p) {
    await p
      .getByRole("button", {
        name: "Podgląd wyniku: 1001 / photo.svg",
        exact: true,
      })
      .click();
    await p.waitForFunction(
      () => orderReviewSession && !orderReviewSession.pending,
    );
  }
  async function parentUnchanged(p) {
    assert(
      await p.evaluate(() => {
        const s = beforeReview;
        return (
          R === s.R &&
          R.geometry === s.geometry &&
          img === s.img &&
          orig === s.orig &&
          hist === s.hist &&
          redoStack === s.redoStack &&
          JSON.stringify(projectData()) === s.project &&
          JSON.stringify({ ...localStorage }) === s.preferences &&
          JSON.stringify({ ...sessionStorage }) === s.session
        );
      }),
      "parent pending project, geometry/history/preferences must stay identical",
    );
  }
  try {
    let p = await open();
    await p.evaluate(async () => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("review-orders", { create: true }),
        dir = await root.getDirectoryHandle("1001", { create: true }),
        svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#deb55f"/><rect width="300" height="600" fill="#24365d"/><circle cx="650" cy="300" r="170" fill="#ad3545"/></svg>';
      for (const name of ["photo.svg", "sibling.svg"]) {
        const stream = await (
          await dir.getFileHandle(name, { create: true })
        ).createWritable();
        await stream.write(svg);
        await stream.close();
      }
      const order = (await OrderFolders.scan(root)).orders[0],
        row = order.items[0];
      row.settings = {
        size: "45x55",
        orientation: "landscape",
        profile: "1024",
        difficulty: 3,
      };
      row.crop = {
        version: 1,
        sourceSha256: row.source.sha256,
        size: "45x55",
        orientation: "landscape",
        landscape: true,
        sourceWidth: 900,
        sourceHeight: 600,
        transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
        view: { x: 0.5, y: 0.5, z: 1 },
        background: "#ffffff",
        approvedAt: new Date().toISOString(),
      };
      await OrderFolders.save(order);
      const normal = createOrderRunner;
      createOrderRunner = async (...args) => {
        const r = await normal(...args);
        // Geometry fixture only: no model downloads; the full remaining engine runs.
        document
          .querySelector("iframe")
          .contentWindow.eval('$("sc").value="none";');
        return r;
      };
    });
    await choose(p);
    await p
      .getByRole("button", { name: "Generuj: 1001 / photo.svg", exact: true })
      .click();
    await idle(p);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisano komplet/,
    );
    // Open the same real PBN in the main editor, leave an unfinalized edit,
    // then prove inspection/approval/new editor do not mutate that draft.
    await p.evaluate(async () => {
      const order = orderPreparation.folder.orders[0],
        row = order.items[0],
        v = await OrderReview.inspect(order, row);
      window.generatedTiming = v.report.timings;
      await importOrderProjectFile(v.files.get("projekt.pbn"));
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      openOrderPreparation();
      const sibling = order.items[1];
      sibling.settings.size = "55x75";
      order.dirty = true;
      window.siblingBefore = JSON.stringify(
        order.document.items.find((r) => r.file === sibling.name),
      );
      window.beforeReview = {
        R,
        geometry: R.geometry,
        img,
        orig,
        hist,
        redoStack,
        project: JSON.stringify(projectData()),
        preferences: JSON.stringify({ ...localStorage }),
        session: JSON.stringify({ ...sessionStorage }),
      };
    });
    await review(p);
    assert(await p.locator("#order-review-approve").isEnabled());
    assert.equal(
      await p.locator("#order-review-details").getAttribute("open"),
      null,
    );
    assert(await p.locator("#order-review-summary").isHidden());
    assert.match(
      await p.locator("#order-review-verdict").innerText(),
      /gotowy do oceny/,
    );
    await p.locator("#order-review-details > summary").click();
    assert.match(
      await p.locator("#order-review-summary").innerText(),
      /Użyte kolory:.*Pola:/,
    );
    await p.locator("#order-review-details > summary").click();
    assert(await p.evaluate(() => $("order-review-image").naturalWidth > 0));
    assert(
      await p.evaluate(() => {
        const d = $("order-review").getBoundingClientRect(),
          v = $("order-review-viewport"),
          i = $("order-review-image").getBoundingClientRect();
        return (
          d.width > 1200 &&
          d.width <= innerWidth &&
          i.width <= v.clientWidth + 1 &&
          i.height <= v.clientHeight + 1
        );
      }),
    );
    await p.locator("#order-review-plus").click();
    assert(await p.evaluate(() => orderReviewSession.zoom > 1));
    const enlarged = await p.locator("#order-review-image").boundingBox();
    await p.locator("#order-review-minus").click();
    const reduced = await p.locator("#order-review-image").boundingBox();
    assert(reduced.width < enlarged.width);
    await p.locator("#order-review-fit").click();
    assert.equal(await p.locator("#order-review-zoom").innerText(), "100%");
    const viewport = p.locator("#order-review-viewport"),
      box = await viewport.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.wheel(0, -400);
    await p.waitForFunction(() => orderReviewSession.zoom > 1.5);
    const anchor = await p.evaluate(() => {
      const v = $("order-review-viewport").getBoundingClientRect(),
        i = $("order-review-image").getBoundingClientRect();
      return {
        u: (v.left + v.width / 2 - i.left) / i.width,
        v: (v.top + v.height / 2 - i.top) / i.height,
      };
    });
    await p.mouse.wheel(0, -300);
    await p.waitForFunction(() => orderReviewSession.zoom > 2.5);
    const preservedAnchor = await p.evaluate(() => {
      const v = $("order-review-viewport").getBoundingClientRect(),
        i = $("order-review-image").getBoundingClientRect();
      return {
        u: (v.left + v.width / 2 - i.left) / i.width,
        v: (v.top + v.height / 2 - i.top) / i.height,
      };
    });
    assert(
      Math.abs(anchor.u - preservedAnchor.u) < 0.005 &&
        Math.abs(anchor.v - preservedAnchor.v) < 0.005,
    );
    const scrollBefore = await viewport.evaluate((v) => ({
      left: v.scrollLeft,
      top: v.scrollTop,
    }));
    await p.mouse.down();
    await p.mouse.move(
      box.x + box.width / 2 - 80,
      box.y + box.height / 2 - 60,
      { steps: 5 },
    );
    await p.mouse.up();
    const scrollAfter = await viewport.evaluate((v) => ({
      left: v.scrollLeft,
      top: v.scrollTop,
    }));
    assert(
      scrollAfter.left > scrollBefore.left + 50 &&
        scrollAfter.top > scrollBefore.top + 30,
    );
    assert.equal(await p.evaluate(() => orderReviewPan), null);
    await p.screenshot({
      path: path.join(out, "preview-desktop.png"),
      fullPage: true,
    });
    await p.locator("#order-review-fit").click();
    assert(
      await viewport.evaluate((v) => v.scrollLeft === 0 && v.scrollTop === 0),
    );
    await p.screenshot({
      path: path.join(out, "preview-fit-desktop.png"),
      fullPage: true,
    });
    await parentUnchanged(p);
    // Full PNG modes decode without generator calls; downloading stays isolated.
    await p.getByLabel("Rodzaj podglądu wyniku").selectOption("szablon.png");
    await p.waitForFunction(() => orderReviewSession.imageReady);
    assert(await p.evaluate(() => $("order-review-image").naturalWidth > 1400));
    await p.getByLabel("Rodzaj podglądu wyniku").selectOption("podglad.png");
    await p.waitForFunction(() => orderReviewSession.imageReady);
    const downloadPromise = p.waitForEvent("download");
    await p.locator("#order-review-download").click();
    assert.equal(
      (await downloadPromise).suggestedFilename(),
      "projekt-zamowienia.pbn",
    );
    await p.waitForFunction(() => !orderReviewSession.pending);
    // Browser popup refusal must keep the valid view and allow the fallback.
    await p.evaluate(() => {
      window.nativeOpen = window.open;
      window.open = () => null;
    });
    await p.locator("#order-review-edit").click();
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /zablokowała nową kartę/,
    );
    assert(await p.locator("#order-review-approve").isEnabled());
    await p.evaluate(() => {
      window.open = nativeOpen;
    });
    const popupPromise = p.waitForEvent("popup");
    await p.locator("#order-review-edit").click();
    const editor = await popupPromise;
    editor.on("pageerror", (e) => errors.push(e.message));
    await p.waitForFunction(() => !orderReviewSession.pending, null, {
      timeout: 120000,
    });
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /Projekt otwarto/,
    );
    assert(await editor.evaluate(() => !!R && productionReady(R, true)));
    assert(await editor.evaluate(() => window.opener === null));
    // A runner spawned from this isolated editor must not duplicate its prefix.
    assert(
      await editor.evaluate(async () => {
        const r = await createOrderRunner(() => {});
        r.dispose();
        return true;
      }),
    );
    await parentUnchanged(p);
    editor.on("dialog", (d) => d.accept());
    await editor.close();
    // Closing a second editor while it validates is an operation cancellation,
    // not evidence of damaged files, and must never leave the dialog busy.
    await p.evaluate(() => {
      window.normalOrderDocument = isolatedOrderDocument;
      isolatedOrderDocument = () => {
        const html = normalOrderDocument(),
          i = html.lastIndexOf("</body>");
        return (
          html.slice(0, i) +
          "<script>importOrderProjectFile=async()=>{window.reviewImportPaused=true;return await new Promise(()=>{});};</script>" +
          html.slice(i)
        );
      };
    });
    const closingPromise = p.waitForEvent("popup");
    await p.locator("#order-review-edit").click();
    const closingEditor = await closingPromise;
    await closingEditor.waitForFunction(() => window.reviewImportPaused);
    await closingEditor.close();
    await p.waitForFunction(() => !orderReviewSession.pending);
    await p.evaluate(() => {
      isolatedOrderDocument = normalOrderDocument;
    });
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /Zamknięto/,
    );
    assert(
      await p.evaluate(
        () => !!orderReviewSession.view && !orderReviewSession.row.resultIssue,
      ),
    );
    assert(await p.locator("#order-review-approve").isEnabled());
    await p.locator("#order-review-approve").click();
    await p.waitForFunction(() => !orderReviewSession.pending);
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /zatwierdzony i zapisany/,
    );
    assert(await p.locator("#order-review-approve").isDisabled());
    assert(
      await p.evaluate(() => {
        const o = orderPreparation.folder.orders[0];
        return (
          o.dirty &&
          o.items[1].settings.size === "55x75" &&
          JSON.stringify(
            o.document.items.find((r) => r.file === o.items[1].name),
          ) === siblingBefore
        );
      }),
    );
    await parentUnchanged(p);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator("#order-review-fit").click();
    assert(
      await p.evaluate(() => {
        const d = $("order-review");
        return (
          d.getBoundingClientRect().width <= innerWidth &&
          d.scrollWidth <= d.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth
        );
      }),
    );
    assert(
      await p.evaluate(() => {
        const v = $("order-review-viewport"),
          i = $("order-review-image").getBoundingClientRect();
        return i.width <= v.clientWidth + 1 && i.height <= v.clientHeight + 1;
      }),
    );
    await p.screenshot({
      path: path.join(out, "preview-mobile.png"),
      fullPage: true,
    });
    assert(await p.locator("#order-review-close").isVisible());
    await p.locator("#order-review-close").click();
    assert.equal(await p.locator(".order-status.approved").count(), 1);
    fs.writeFileSync(
      path.join(out, "timings.json"),
      JSON.stringify(
        {
          scope: "Synthetic real generation integration, no speedup claim",
          generation: await p.evaluate(() => generatedTiming),
        },
        null,
        2,
      ),
    );
    // Actual browser/process restart, same OPFS profile, not just a JS mock scan.
    p.on("dialog", (d) => d.accept());
    await context.close();
    context = null;
    p = await open();
    await choose(p);
    assert.equal(await p.locator(".order-status.approved").count(), 1);
    await review(p);
    await p.locator("#order-review-details > summary").click();
    assert.match(
      await p.locator("#order-review-summary").innerText(),
      /Wygląd zatwierdzono/,
    );
    await p.locator("#order-review-close").click();
    // A change after preview cannot be approved, and previous approval remains on disk.
    await p.evaluate(async () => {
      const o = orderPreparation.folder.orders[0],
        r = o.items[0];
      r.result = { ...r.result, approvedAt: null };
      await OrderFolders.save(o, { onlyRow: r });
    });
    await review(p);
    await p.evaluate(async () => {
      const s = orderReviewSession;
      window.savedText = s.order.text;
      const a = s.row.result.files
        .find((p) => p.endsWith("projekt.pbn"))
        .split("/");
      const d = await (
        await s.order.handle.getDirectoryHandle(a[0])
      ).getDirectoryHandle(a[1]);
      const w = await (await d.getFileHandle(a[2])).createWritable();
      await w.write("changed after preview");
      await w.close();
    });
    await p.locator("#order-review-approve").click();
    await p.waitForFunction(() => !orderReviewSession.pending);
    assert.match(
      await p.locator("#order-review-message").innerText(),
      /Plik wyniku zmienił się/,
    );
    assert(
      await p.evaluate(async () => {
        const o = orderReviewSession.order;
        return (
          (await (
            await o.handle.getFileHandle(OrderFolders.metadataName)
          )
            .getFile()
            .then((f) => f.text())) === savedText &&
          !o.items[0].result.approvedAt
        );
      }),
    );
    assert(await p.locator("#order-review-approve").isDisabled());
    await p.locator("#order-review-close").click();
    assert.match(
      await p.locator("#orders-list").innerText(),
      /Sprawdź pliki wyniku/,
    );
    // Closing during pending inspection never publishes a late view or approval.
    await p.evaluate(() => {
      window.inspectNormal = OrderReview.inspect;
      OrderReview.inspect = async (...args) => {
        await new Promise((r) => setTimeout(r, 100));
        return inspectNormal(...args);
      };
    });
    await p
      .getByRole("button", {
        name: "Podgląd wyniku: 1001 / photo.svg",
        exact: true,
      })
      .click();
    await p.locator("#order-review-close").click();
    await p.waitForTimeout(200);
    assert(
      await p.evaluate(() => !orderReviewSession && !orderPreparation.busy),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS order review: real output/preview/zoom, verified approval, sibling draft, actual restart, separate validated editor and nested runner, parent draft/preferences unchanged, tampered/canceled inspection rejected.",
    );
  } finally {
    await context?.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
