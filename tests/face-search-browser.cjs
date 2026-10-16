const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await browser.newPage();
    await p.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replaceAll("\\", "/"),
    );
    const result = await p.evaluate(async () => {
      const original = { mpLoad, operation, fcache };
      let calls = 0,
        cropFailure = false;
      mpLoad = async (crops) => ({
        detect: () => {
          calls++;
          if (crops && cropFailure) throw Error("crop inference failure");
          return { faceLandmarks: [] };
        },
      });
      const cv = document.createElement("canvas");
      cv.width = 200;
      cv.height = 140;
      const run = (key, gl = false, w = 200) => {
        cv.width = w;
        const d = cv
          .getContext("2d")
          .getImageData(0, 0, cv.width, cv.height).data;
        return detectFaceFeatures(
          cv,
          cv.width,
          cv.height,
          d,
          key,
          gl,
          operation,
        );
      };
      try {
        fcache = { k: null, v: null };
        const first = await run("one"),
          initialCalls = calls,
          cached = await run("one");
        const cacheOK = first === cached && calls === initialCalls;
        mpFail = "previous unrelated failure";
        mpInfo.detail = "stale error";
        await run("one");
        const cacheClearsStaleErrors = mpFail === "" && mpInfo.detail === "";
        await run("one", true);
        const glassesInvalidates = calls > initialCalls,
          afterGlasses = calls;
        await run("one", true, 240);
        const dimensionInvalidates = calls > afterGlasses;
        fcache = { k: null, v: null };
        calls = 0;
        const pendingCancellation = run("cancel");
        // Model an operator's cancel action at input priority. Scheduler yields
        // deliberately prioritize continuations over ordinary timer callbacks.
        const cancellation = globalThis.scheduler?.postTask
          ? scheduler.postTask(() => operation++, { priority: "user-blocking" })
          : new Promise((resolve) =>
              setTimeout(() => {
                operation++;
                resolve();
              }, 0),
            );
        let canceled = false;
        try {
          await pendingCancellation;
        } catch (e) {
          canceled = e.message.includes("Anulowano");
        }
        await cancellation;
        const cancelNoCache = fcache.k === null && calls === 1;
        const resumed = await run("cancel");
        fcache = { k: null, v: null };
        calls = 0;
        cropFailure = true;
        const partial = await run("partial"),
          errorNoCache = partial === null && fcache.k === null;
        cropFailure = false;
        const retried = await run("partial");
        fcache = { k: null, v: null };
        let release;
        mpLoad = () => new Promise((resolve) => (release = resolve));
        const pending = run("load-cancel");
        await new Promise((r) => setTimeout(r, 0));
        operation++;
        release({
          detect: () => {
            throw Error("must not infer after cancellation");
          },
        });
        let loadCanceled = false;
        try {
          await pending;
        } catch (e) {
          loadCanceled = e.message.includes("Anulowano");
        }
        return {
          cacheOK,
          cacheClearsStaleErrors,
          glassesInvalidates,
          dimensionInvalidates,
          canceled,
          cancelNoCache,
          resumed: resumed.faces.length === 0,
          errorNoCache,
          retried: retried.faces.length === 0,
          loadCanceled,
          loadNoCache: fcache.k === null,
        };
      } finally {
        mpLoad = original.mpLoad;
        operation = original.operation;
        fcache = original.fcache;
      }
    });
    for (const [k, v] of Object.entries(result)) assert.equal(v, true, k);
    console.log(
      "PASS detector cache/dimensions/glasses, crop error retry, cancellation during load/search and clean resume",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
