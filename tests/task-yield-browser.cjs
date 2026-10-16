const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
    ignoreDefaultArgs: ["--disable-background-timer-throttling"],
  });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const result = await page.evaluate(async () => {
      const measure = async (fn) => {
        const start = performance.now();
        for (let i = 0; i < 200; i++) await fn();
        return performance.now() - start;
      };
      const oldMs = await measure(() => new Promise((r) => setTimeout(r, 0)));
      let timers = 0,
        frames = 0;
      const oldTimer = window.setTimeout,
        oldFrame = window.requestAnimationFrame;
      window.setTimeout = (...args) => {
        timers++;
        return oldTimer(...args);
      };
      window.requestAnimationFrame = (...args) => {
        frames++;
        return oldFrame(...args);
      };
      let taskMs, fallbackMs;
      try {
        taskMs = await measure(tick);
        const fallback = createTaskYield({ MessageChannel });
        fallbackMs = await measure(fallback);
      } finally {
        window.setTimeout = oldTimer;
        window.requestAnimationFrame = oldFrame;
      }
      // A genuine task boundary must allow a later cancel message to interrupt,
      // unlike a loop built out of immediately resolved microtasks.
      let canceled = false,
        steps = 0;
      // Model user input priority; scheduler continuations are intentionally
      // boosted relative to ordinary posted-message tasks.
      const cancel = scheduler.postTask(
        () => {
          canceled = true;
        },
        { priority: "user-blocking" },
      );
      for (; steps < 1000 && !canceled; steps++) await tick();
      await cancel;
      return {
        oldMs,
        taskMs,
        fallbackMs,
        timers,
        frames,
        canceled,
        steps,
        visibility: document.visibilityState,
        schedulerYield: typeof scheduler?.yield === "function",
      };
    });
    assert.equal(result.timers, 0);
    assert.equal(result.frames, 0);
    assert(result.canceled && result.steps < 1000);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/task-yield-results.json",
      JSON.stringify(
        {
          scope:
            "200 scheduling boundaries in a native browser, not full generation or actual background throttling. Hidden-tab throttling needs a manual target-browser check; headless page remains visible. Browser freeze and OS sleep are outside this test.",
          htmlSha256: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          ...result,
          freezeResume: null,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS task yields: native scheduler and MessageChannel without timers/paint waits, cancel message responsiveness. 200 yields ms:",
      JSON.stringify(result),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
