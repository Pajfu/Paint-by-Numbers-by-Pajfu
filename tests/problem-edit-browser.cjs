const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    for (const smoothing of ["off", "strong", "adaptive"]) {
      const page = await browser.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(
        pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
      );
      const fixture = await page.evaluate(async (smoothing) => {
        const W = 120,
          H = 100,
          cm = Uint8Array.from({ length: W * H }, (_, i) =>
            Number(i % W >= 60),
          );
        for (let y = 20; y < 36; y++) cm[y * W + 59] = 2;
        for (let y = 60; y < 76; y++) cm[y * W + 90] = 3;
        for (let y = 80; y < 95; y++)
          for (let x = 5; x < 20; x++) cm[y * W + x] = 4;
        R = {
          W,
          H,
          cm,
          px: 20,
          size: "45x55",
          land: false,
          originalCM: cm.slice(),
          repairReferenceCM: cm.slice(),
          protect: new Uint8Array(cm.length),
          pri: new Uint8Array(cm.length),
          smoothing,
          toleranceMm: 1.2,
          minFontPt: 4.5,
          brushMm: 1,
          pal: [
            [70, 70, 70],
            [210, 210, 210],
            [150, 80, 60],
            [50, 80, 130],
            [90, 140, 80],
          ].map((c, i) => ({ c, id: "paint" + i, on: true })),
        };
        R.protect[0] = 1;
        hist = [];
        redoStack = [];
        rf(R);
        await prepareAdaptiveContours(R);
        $("fr").checked = false;
        tabTo("pv");
        issueInspector.open = true;
        showProblemField();
        window.originalProblemMap = R.cm.slice();
        window.originalProblemGeometry = R.geometry;
        window.firstIssue = R.a.id[20 * W + 59];
        window.secondIssue = R.a.id[60 * W + 90];
        const refresh = rf,
          worker = runAdaptiveWorker,
          diagnose = Paintability.diagnose;
        window.problemCalls = { refresh: 0, worker: 0, diagnose: 0 };
        rf = (...args) => {
          problemCalls.refresh++;
          return refresh(...args);
        };
        runAdaptiveWorker = (...args) => {
          problemCalls.worker++;
          return worker(...args);
        };
        Paintability.diagnose = (...args) => {
          problemCalls.diagnose++;
          return diagnose(...args);
        };
        return {
          first: firstIssue,
          second: secondIssue,
          problems: [...$("problem-field").options].map((o) => +o.value),
          ready: productionReady(R, true),
        };
      }, smoothing);
      assert.deepEqual(
        fixture.problems.sort((a, b) => a - b),
        [fixture.first, fixture.second].sort((a, b) => a - b),
      );
      assert.equal(fixture.ready, false);
      await page.evaluate(() => {
        problemCalls.diagnose = 0;
      });
      await page.selectOption("#problem-field", String(fixture.second));
      await page.evaluate(() => {
        problemCalls.diagnose = 0;
      });
      assert.deepEqual(
        await page
          .locator("#problem-neighbors button")
          .evaluateAll((bs) => bs.map((b) => +b.dataset.colorIndex)),
        [1],
      );
      await page
        .locator('#problem-neighbors button[data-color-index="1"]')
        .click();
      assert(await page.locator("#production-issues").isVisible());
      assert.equal(
        await page.locator("#problem-field").inputValue(),
        String(fixture.second),
      );
      assert(await page.locator("#problem-check").isVisible());
      await page.selectOption("#problem-field", String(fixture.first));
      assert.deepEqual(
        await page
          .locator("#problem-neighbors button")
          .evaluateAll((bs) => bs.map((b) => +b.dataset.colorIndex)),
        [0, 1],
      );
      if (smoothing === "adaptive") {
        const out = "benchmark/outputs/optimization-review/problem-field-edit";
        fs.mkdirSync(out, { recursive: true });
        await page
          .locator("#production-issues")
          .screenshot({ path: out + "/neighbor-choices.png" });
      }
      await page
        .locator('#problem-neighbors button[data-color-index="0"]')
        .click();
      const draft = await page.evaluate(() => {
        let changed = 0,
          unexpected = 0;
        for (let i = 0; i < R.cm.length; i++)
          if (R.cm[i] !== originalProblemMap[i]) {
            changed++;
            if (![2, 3].includes(originalProblemMap[i])) unexpected++;
          }
        let blocked = false;
        try {
          svgDocument(R);
        } catch (_) {
          blocked = true;
        }
        return {
          changed,
          unexpected,
          blocked,
          pending: R.editorPending,
          smooth: R.geometry === originalProblemGeometry,
          history: hist.length,
          calls: problemCalls,
          protected: R.protect[0],
        };
      });
      assert.equal(draft.changed, 32);
      assert.equal(draft.unexpected, 0);
      assert(draft.blocked && draft.pending && draft.smooth);
      assert.equal(draft.history, 2);
      assert.equal(draft.protected, 1);
      assert.deepEqual(draft.calls, { refresh: 0, worker: 0, diagnose: 0 });
      await page.evaluate(() => undo());
      assert(await page.locator("#production-issues").isVisible());
      assert.equal(await page.evaluate(() => R.cm[20 * R.W + 59]), 2);
      await page.locator("#redo").click();
      assert.equal(await page.evaluate(() => R.cm[20 * R.W + 59]), 0);
      await page.locator("#problem-check").click();
      await page.waitForFunction(() => !operationBusy);
      const final = await page.evaluate(() => ({
        ready: productionReady(R, true),
        pending: !!R.editorPending,
        problems: productionProblems(R),
        smoothing: R.smoothing,
        svg: svgDocument(R).includes("<svg"),
        calls: problemCalls,
      }));
      assert(final.ready && final.svg && !final.pending);
      assert.deepEqual(final.problems, []);
      assert.equal(final.smoothing, smoothing);
      assert.equal(final.calls.refresh, 1);
      assert.equal(final.calls.worker, smoothing === "adaptive" ? 1 : 0);
      assert(await page.locator("#production-issues").isHidden());
      // Undo after finalization must recover the old issue list with the cached
      // draft partition; it must not reuse the just-cleared final list.
      await page.evaluate(() => undo());
      assert(await page.locator("#production-issues").isVisible());
      assert.equal(await page.locator("#problem-field option").count(), 2);
      await page.locator("#problem-check").click();
      await page.waitForFunction(() => !operationBusy);
      assert.equal(await page.locator("#problem-field option").count(), 1);
      const remaining = page.locator(
        '#problem-neighbors button[data-color-index="0"]',
      );
      assert(await remaining.isEnabled());
      await remaining.click();
      await page.locator("#problem-check").click();
      await page.waitForFunction(() => !operationBusy);
      assert(await page.evaluate(() => productionReady(R, true)));
      assert.deepEqual(errors, []);
      console.log(
        "PASS problem edits: " +
          smoothing +
          ", neighboring colors, batched correction, selection, Undo/Redo, fresh export QA",
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
