const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  { pathToFileURL } = require("node:url");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/order-generation",
  );
  fs.mkdirSync(out, { recursive: true });
  const server = http.createServer((req, res) => {
    if (req.url !== "/") return res.writeHead(404).end();
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(fs.readFileSync("malowanie-po-numerach.html"));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    errors = [];
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#deb55f"/><rect width="300" height="600" fill="#24365d"/><circle cx="650" cy="300" r="170" fill="#ad3545"/></svg>';
    await p.locator("#fi").setInputFiles({
      name: "open.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(svg),
    });
    await p.waitForFunction(() => !!img);
    await p.evaluate(async () => {
      $("sc").value = "none";
      $("dt").value = "3";
      $("nc").value = "21";
      await exclusive(gen);
      const f = R.a.fields.find((f) => f.neighbors.size);
      apply(f.id, R.a.fields[[...f.neighbors.keys()][0]].color);
      window.beforeOrder = {
        R,
        geometry: R.geometry,
        orig,
        img,
        hist,
        redoStack,
        project: JSON.stringify(projectData()),
        preferences: JSON.stringify({ ...localStorage }),
        session: JSON.stringify({ ...sessionStorage }),
      };
    });
    await p.evaluate(async (svg) => {
      const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("generation-orders", { create: true }),
        dir = await root.getDirectoryHandle("1001", { create: true }),
        w = await (
          await dir.getFileHandle("photo.svg", { create: true })
        ).createWritable();
      await w.write(svg);
      await w.close();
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
        view: { x: 0.6, y: 0.45, z: 1.1 },
        background: "#ffffff",
        approvedAt: new Date().toISOString(),
      };
      await OrderFolders.save(order);
      window.showDirectoryPicker = async () => root;
      window.originalCreateOrderRunner = createOrderRunner;
      // Avoid downloading face models for a synthetic geometry fixture. All
      // analysis/build/repair/contour/QA/PNG/SVG/project paths remain real.
      createOrderRunner = async (...args) => {
        const r = await originalCreateOrderRunner(...args),
          f = document.querySelector("iframe");
        f.contentWindow.eval('$("sc").value="none";');
        if (window.orderTestMode === "blocker")
          f.contentWindow.eval(
            "const normalGen=gen;gen=async()=>{await normalGen();R.labels[0].unresolved=true;R.quality.fields[0].unresolvedLabel=true;};",
          );
        if (window.orderTestMode === "cancel")
          f.contentWindow.eval(
            'suggestSettings=async()=>{msg("Test anulowania analizy");await cancellable(new Promise(()=>{}));};',
          );
        return r;
      };
    }, svg);
    await p.locator("#open-orders").click();
    await p.locator("#orders-choose").click();
    await p.waitForFunction(() => !orderPreparation.busy);
    // Category selection changes only its own preference. Freeze after that.
    await p.evaluate(() => {
      beforeOrder.preferences = JSON.stringify({ ...localStorage });
    });
    const generate = async () => {
      // Return from the independent import window as a real operator would.
      // Headless Edge can suspend actionability RAFs in the background page.
      await p.bringToFront();
      const button = p.getByRole("button", {
        name: "Generuj: 1001 / photo.svg",
        exact: true,
      });
      assert((await button.isVisible()) && (await button.isEnabled()));
      await button.click();
    };
    const idle = () =>
      p.waitForFunction(() => !operationBusy && !orderPreparation.busy, null, {
        timeout: 180000,
      });
    await generate();
    await idle();
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Zapisano komplet wyników/,
    );
    assert.equal(await p.locator(".order-status.generated").count(), 1);
    const getResult = () =>
      p.evaluate(async () => {
        const row = orderPreparation.folder.orders[0].items[0],
          dir = orderPreparation.folder.orders[0].handle,
          files = {};
        for (const file of row.result.files) {
          let d = dir;
          const parts = file.split("/");
          for (const name of parts.slice(0, -1))
            d = await d.getDirectoryHandle(name);
          const f = await (await d.getFileHandle(parts.at(-1))).getFile();
          files[parts.at(-1)] = {
            size: f.size,
            hash: await OrderFolders.digest(f),
          };
          if (/\.(json|pbn|svg)$/.test(file))
            files[parts.at(-1)].text = await f.text();
          if (/\.png$/.test(file)) {
            const bytes = new Uint8Array(await f.arrayBuffer());
            for (let i = 8; i < bytes.length;) {
              const n = new DataView(bytes.buffer, i, 4).getUint32(0),
                type = String.fromCharCode(...bytes.subarray(i + 4, i + 8)),
                data = bytes.subarray(i + 8, i + n + 8);
              if (
                type === "iTXt" &&
                new TextDecoder().decode(data.subarray(0, 11)) ===
                  "PBN-Origin\0"
              )
                files[parts.at(-1)].attribution = JSON.parse(
                  new TextDecoder().decode(data.subarray(15)),
                );
              i += n + 12;
            }
          }
        }
        return { result: row.result, files };
      });
    const first = await getResult(),
      project = JSON.parse(first.files["projekt.pbn"].text),
      manifest = JSON.parse(first.files["wynik.json"].text),
      report = JSON.parse(first.files["raport.json"].text);
    assert.equal(Object.keys(first.files).length, 14);
    assert.deepEqual(project.crop, { x: 0.6, y: 0.45, z: 1.1 });
    assert.equal(project.controls.land.checked, true);
    assert.equal(project.controls["production-profile"].value, "1024");
    assert.equal(manifest.status, "generated");
    assert.deepEqual(manifest.photoVersion, { number: 1, stem: "photo" });
    assert(first.result.files.every((f) => /-photo-v001\//.test(f)));
    assert.equal(first.files["oryginal.svg"].text, svg);
    assert.equal(report.attribution.software.licenseScope, "software-only");
    assert.equal(report.attribution.software.licensor, "Mikołaj Pawełek");
    assert.deepEqual(manifest.attribution, report.attribution);
    assert.deepEqual(project.attribution, report.attribution);
    assert.equal(
      project.result.exportOrigin.patternId,
      report.attribution.patternId,
    );
    assert.deepEqual(
      JSON.parse(first.files["paleta.json"].text).attribution,
      report.attribution,
    );
    for (const name of [
      "podglad.png",
      "paleta.png",
      "ukonczony.png",
      "ponumerowany.png",
      "ponumerowany-paleta.png",
      "szablon.png",
    ])
      assert.deepEqual(first.files[name].attribution, report.attribution, name);
    const vectorOrigins = await p.evaluate(
      (files) =>
        ["ukonczony.svg", "ponumerowany.svg", "szablon.svg"].map(
          (name) =>
            JSON.parse(
              new DOMParser()
                .parseFromString(files[name].text, "image/svg+xml")
                .querySelector("metadata").textContent,
            ).attribution,
        ),
      first.files,
    );
    for (const origin of vectorOrigins)
      assert.deepEqual(origin, report.attribution);
    for (const a of manifest.artifacts)
      assert.equal(first.files[a.name].hash, a.sha256);
    assert.match(first.files["szablon.svg"].text, /width="55cm" height="45cm"/);
    assert(
      report.timings.analysis.totalMs > 0 &&
        report.timings.generation.totalMs > 0,
    );
    assert(
      await p.evaluate(() => {
        const s = beforeOrder;
        return (
          R === s.R &&
          R.geometry === s.geometry &&
          orig === s.orig &&
          img === s.img &&
          hist === s.hist &&
          redoStack === s.redoStack &&
          JSON.stringify(projectData()) === s.project &&
          JSON.stringify({ ...localStorage }) === s.preferences &&
          JSON.stringify({ ...sessionStorage }) === s.session
        );
      }),
    );
    assert.equal(await p.locator("iframe").count(), 0);
    await p.screenshot({
      path: path.join(out, "generated.png"),
      fullPage: true,
    });
    // A fresh, independent import uses existing full project QA and SVG export.
    const fresh = await browser.newPage();
    await fresh.goto(`http://127.0.0.1:${server.address().port}/`);
    const roundtrip = await fresh.evaluate(async (project) => {
      await exclusive(() =>
        openProject(
          new File([JSON.stringify(project)], "project.pbn", {
            type: "application/json",
          }),
        ),
      );
      return {
        ready: productionReady(R, true),
        svg: svgDocument(R, false, true),
      };
    }, project);
    assert(roundtrip.ready);
    assert.equal(roundtrip.svg, first.files["szablon.svg"].text);
    await fresh.close();
    p.on("dialog", (d) => d.accept());
    await p.evaluate(() => (window.orderTestMode = "blocker"));
    await generate();
    await idle();
    const review = await getResult();
    assert(review.result.files.every((f) => /-photo-v002\//.test(f)));
    const reviewReport = JSON.parse(review.files["raport.json"].text);
    assert.notEqual(
      reviewReport.attribution.patternId,
      report.attribution.patternId,
    );
    assert.deepEqual(
      review.files["podglad.png"].attribution,
      reviewReport.attribution,
    );
    assert.deepEqual(
      JSON.parse(review.files["wynik.json"].text).attribution,
      reviewReport.attribution,
    );
    assert.equal(review.result.status, "review");
    assert.equal(await p.locator(".order-status.review").count(), 1);
    assert(!review.files["szablon.svg"] && !review.files["szablon.png"]);
    assert(review.files["projekt.pbn"] && review.files["podglad.png"]);
    await p
      .getByRole("button", {
        name: "Podgląd wyniku: 1001 / photo.svg",
        exact: true,
      })
      .click();
    await p.waitForFunction(
      () => orderReviewSession && !orderReviewSession.pending,
    );
    assert.match(
      await p.locator("#order-review-verdict").innerText(),
      /Do poprawy/,
    );
    assert(await p.locator("#order-review-approve").isDisabled());
    assert(await p.locator("#order-review-edit").isEnabled());
    assert(await p.evaluate(() => $("order-review-image").naturalWidth > 0));
    await p.locator("#order-review-close").click();
    await p.evaluate(() => (window.orderTestMode = "cancel"));
    await generate();
    await p.waitForFunction(() =>
      $("orders-message").textContent.includes("Test anulowania"),
    );
    await p.locator("#cancel-job").click();
    await idle();
    assert.deepEqual((await getResult()).result, review.result);
    assert.equal(await p.locator("iframe").count(), 0);
    assert.match(
      await p.locator("#orders-message").innerText(),
      /Nie ukończono/,
    );
    assert(
      await p.evaluate(async (first) => {
        const root = orderPreparation.folder.root,
          order = orderPreparation.folder.orders[0];
        const fresh = (await OrderFolders.scan(root)).orders[0].items[0];
        if (OrderFolders.state(fresh).label !== "Do poprawy") return false;
        for (const file of first.result.files) {
          let dir = order.handle;
          const parts = file.split("/");
          for (const name of parts.slice(0, -1))
            dir = await dir.getDirectoryHandle(name);
          const f = await (await dir.getFileHandle(parts.at(-1))).getFile();
          if ((await OrderFolders.digest(f)) !== first.files[parts.at(-1)].hash)
            return false;
        }
        return true;
      }, first),
    );
    const local = await browser.newPage();
    await local.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    assert(
      await local.evaluate(async () => {
        const runner = await createOrderRunner(() => {}),
          ok = !!runner.api.run;
        runner.dispose();
        return ok && document.querySelectorAll("iframe").length === 0;
      }),
    );
    assert(
      await local.evaluate(async (project) => {
        // Standalone file:// document -> fresh about:blank editor, actual PBN QA.
        const editor = window.open("about:blank", "_blank");
        if (!editor) return false;
        try {
          editor.document.open();
          const ready = new Promise((resolve) =>
            editor.addEventListener("load", resolve, { once: true }),
          );
          editor.document.write(isolatedOrderDocument());
          editor.document.close();
          await ready;
          return (
            (await editor.importOrderProjectFile(
              new File([JSON.stringify(project)], "fixture.pbn", {
                type: "application/json",
              }),
            )) && editor.eval("!!R && productionReady(R, true)")
          );
        } finally {
          editor.close();
        }
      }, project),
    );
    await local.close();
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(out, "timings.json"),
      JSON.stringify(
        {
          scope: "Synthetic integration, no photo/speedup claim",
          timings: report.timings,
        },
        null,
        2,
      ),
    );
    console.log(
      "PASS order generation: real analysis/build/contours/QA, versioned native files/checksums, PNG/SVG/PBN/fresh import, retained parent draft/preferences, review blocker and cancellation.",
    );
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
