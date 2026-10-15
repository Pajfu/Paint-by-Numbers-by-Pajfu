const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  sharp = require("sharp"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
(async () => {
  const out = path.resolve(
    "benchmark/outputs/optimization-review/recommendation-2026-10-15",
  );
  fs.mkdirSync(out, { recursive: true });
  const image = await sharp(
    Buffer.from(
      '<svg width="1000" height="600"><rect width="1000" height="600" fill="#dcaa50"/><rect width="500" height="300" fill="#142846"/><rect x="500" y="300" width="500" height="300" fill="#aa1e3c"/></svg>',
    ),
  )
    .png()
    .toBuffer();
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
    await p.evaluate(() => {
      $("size").value = "45x65";
      $("sc").value = "none";
    });
    await p.evaluate(() => {
      $("smoothing").value = "off";
      const old = build;
      window.recommendationBuilds = [];
      window.candidatePictures = [];
      build = async (...args) => {
        recommendationBuilds.push(args[2]);
        const r = await old(...args);
        if (args[2])
          candidatePictures.push({
            nc: args[2].nc,
            W: r.W,
            H: r.H,
            cm: r.cm,
            pal: r.pal,
          });
        return r;
      };
    });
    const load = async () => {
      const previous = await p.evaluate(() => imgSeq);
      await p.locator("#fi").setInputFiles({
        name: "landscape.png",
        mimeType: "image/png",
        buffer: image,
      });
      await p.waitForFunction((n) => !!img && imgSeq > n, previous);
      await p.locator("#go2").click();
    };
    await load();
    assert.equal(await p.locator("#dt").inputValue(), "");
    assert.equal(await p.evaluate(() => recommendationBuilds.length), 0);
    await p.selectOption("#dt", "3");
    await p.waitForFunction(() => !operationBusy && !!sugCache.v, null, {
      timeout: 90000,
    });
    const first = await p.evaluate(() => ({
      nc: +$("nc").value,
      dt: $("dt").value,
      land: $("land").checked,
      generated: !!R,
      all: recommendationBuilds.every(
        (v) => v.nc >= 18 && v.nc <= 29 && v.dt === 3,
      ),
      scaledFacets: recommendationBuilds.every(
        (v) =>
          v.recommendationFacetPixels ===
          Math.round(16 * (Math.min(6, outputPx()) / outputPx()) ** 2),
      ),
      count: recommendationBuilds.length,
      applied: $("sgt").textContent.includes("zastosowane"),
      timing: sugCache.v.timing,
      reference: sugCache.v.reference.nc,
    }));
    assert.equal(first.nc, 23);
    assert(first.scaledFacets);
    assert.equal(first.dt, "3");
    assert(
      first.land &&
        !first.generated &&
        first.all &&
        first.applied &&
        first.count > 1,
    );
    const pictures = await p.evaluate(() => {
      const render = (nc) => {
        const r = candidatePictures.find((c) => c.nc === nc),
          c = document.createElement("canvas");
        c.width = r.W;
        c.height = r.H;
        const x = c.getContext("2d"),
          d = x.createImageData(r.W, r.H);
        for (let i = 0; i < r.cm.length; i++) {
          d.data.set(r.pal[r.cm[i]].c, i * 4);
          d.data[i * 4 + 3] = 255;
        }
        x.putImageData(d, 0, 0);
        return c.toDataURL("image/png");
      };
      return {
        selected: render(sugCache.v.recommended.nc),
        reference: render(sugCache.v.reference.nc),
      };
    });
    for (const [id, data] of Object.entries(pictures))
      fs.writeFileSync(
        path.join(out, id + ".png"),
        Buffer.from(data.split(",")[1], "base64"),
      );
    await p.locator("#settings-customize").click();
    await p.locator("#nc").fill("37");
    await p.locator("#settings-done").click();
    assert.equal(await p.locator("#nc").inputValue(), "37");
    assert.equal(
      await p.evaluate(() => recommendationBuilds.length),
      first.count,
    );
    await p.locator("#sgb").click();
    await p.waitForFunction(() => !operationBusy);
    assert.equal(await p.locator("#nc").inputValue(), String(first.nc));
    assert.equal(
      await p.evaluate(() => recommendationBuilds.length),
      first.count,
    );
    await p.locator("#back-to-crop").click();
    await p.uncheck("#land");
    await p.locator("#go2").click();
    await p.waitForFunction(() => !operationBusy, null, { timeout: 90000 });
    await p.selectOption("#dt", "5");
    await p.waitForFunction(
      () => !operationBusy && sugCache.v?.requestedDifficulty === 5,
      null,
      { timeout: 90000 },
    );
    assert.equal(await p.locator("#land").isChecked(), false);
    assert.equal(await p.locator("#nc").inputValue(), "29");
    assert(
      await p.evaluate(() =>
        recommendationBuilds
          .slice(-sugCache.v.candidates.length)
          .every((v) => v.dt === 5),
      ),
    );
    await p.locator("#go").click();
    await p.waitForFunction(() => !!R && !operationBusy, null, {
      timeout: 90000,
    });
    assert.equal(await p.evaluate(() => R.dt), 5);
    await p.evaluate(async () => {
      const saved = projectData();
      await openProject(new File([JSON.stringify(saved)], "recommended.pbn"));
    });
    assert(await p.locator("#sgo").isHidden());
    assert.equal(await p.locator("#dt").inputValue(), "5");
    await load();
    await p.evaluate(() => {
      $("land").checked = false;
      workflowView.cropKey = workflowFrameKey();
      $("nc").value = 25;
      window.originalAnalyze = analyzeFrame;
      window.analysisGate = false;
      analyzeFrame = async (px) => {
        analysisGate = true;
        await cancellable(
          new Promise((resolve) => (window.releaseAnalysis = resolve)),
        );
        return originalAnalyze(px);
      };
    });
    await p.selectOption("#dt", "3");
    await p.waitForFunction(() => analysisGate);
    await p.locator("#cancel-job").click();
    await p.waitForFunction(() => !operationBusy);
    assert.equal(await p.locator("#land").isChecked(), false);
    assert.equal(await p.locator("#nc").inputValue(), "25");
    assert(await p.locator("#sgo").isHidden());
    await p.evaluate(() => {
      analyzeFrame = originalAnalyze;
      releaseAnalysis();
    });
    await p.evaluate(() => {
      analyzeFrame = async (px) => {
        const a = await originalAnalyze(px);
        $("dt").value = "4";
        return a;
      };
    });
    await p.locator("#sgb").click();
    await p.waitForFunction(() => !operationBusy, null, { timeout: 90000 });
    assert.equal(await p.locator("#nc").inputValue(), "25");
    assert.match(await p.locator("#st").innerText(), /Nie zastosowano/);
    assert(await p.locator("#task-progress.interrupted").isVisible());
    await p.evaluate(() => {
      analyzeFrame = originalAnalyze;
    });
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(out, "index.html"),
      `<!doctype html><meta charset="utf-8"><h1>Rekomendacja — syntetyczna kontrola</h1><p>Najlepszy referencyjny kandydat ${first.reference} kolorów po lewej, wybrany ${first.nc} po prawej. To mapy z analizy na małej kopii, nie finalne kontury ani potwierdzenie wyglądu wszystkich zdjęć.</p><img width="45%" src="reference.png"><img width="45%" src="selected.png">`,
    );
    fs.writeFileSync(
      "benchmark/recommendation-results.json",
      JSON.stringify(
        {
          scope:
            "Synthetic native UI: fixed-level 18–29 color probes, Standard target 23 and Expert target 29; landscape/manual orientation, manual override/cache, generation on click, cancellation rollback and stale rejection. One analysis timing, not a speedup or photo-quality approval.",
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          first,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS recommendations: fixed difficulty, 18–29 colors, Standard 23 / Expert 29, orientation, manual colors/cache, generation, cancellation and stale rejection",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
