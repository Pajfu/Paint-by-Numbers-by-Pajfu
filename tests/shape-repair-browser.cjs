const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { pathToFileURL } = require("node:url");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await b.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    const result = await page.evaluate(async () => {
      const fixture = () => {
          const W = 100,
            H = 100,
            cm = new Uint8Array(W * H),
            pri = new Uint8Array(W * H).fill(3);
          for (const x of [20, 50, 80])
            for (let y = 44; y < 48; y++)
              for (let dx = 0; dx < 4; dx++) cm[y * W + x + dx] = 1;
          const r = {
            W,
            H,
            cm,
            pri,
            px: 20,
            brushMm: 1,
            minFontPt: 4.5,
            toleranceMm: 0,
            smoothing: "off",
            size: "45x45",
            land: false,
            pal: [80, 180].map((v, i) => ({
              id: "paint" + i,
              c: [v, v, v],
              l: PBN.lab([v, v, v]),
            })),
            numberById: { paint0: 11, paint1: 12 },
          };
          rf(r);
          r.repairReferenceCM = cm.slice();
          return r;
        },
        r = fixture(),
        before = Array.from(r.cm),
        messages = [],
        savedMsg = msg;
      msg = (text) => {
        messages.push(text);
        savedMsg(text);
      };
      try {
        const limited = await runPaintabilityBatch(r, {}, "shape", {
          maxTrials: 0,
        });
        const untouched =
          limited.cm.every((v, i) => v === before[i]) &&
          r.cm.every((v, i) => v === before[i]);
        const unfinished = !productionReady(r, true),
          resumed = await runPaintabilityBatch(r, {}, "shape");
        r.cm.set(resumed.cm);
        r.repairState = resumed.step.state;
        rf(r);
        const complete = productionReady(r, true),
          readable = Paintability.diagnose(r).blockingTotal === 0;
        const canceled = runPaintabilityBatch(fixture(), {}, "shape").then(
          () => false,
          (e) => e.message.includes("Anulowano"),
        );
        cancelOperation();
        const cancellation = await canceled;
        const again = await runPaintabilityBatch(fixture(), {}, "shape");
        return {
          limited: {
            trials: limited.step.trials,
            stopReason: limited.step.stopReason,
            remaining: limited.step.remainingFields,
          },
          untouched,
          unfinished,
          resumed: resumed.step.accepted,
          complete,
          readable,
          cancellation,
          recovered: again.step.accepted,
          hasProgress: messages.some((s) =>
            s.includes("Lokalna naprawa kształtu:"),
          ),
          reportsCompletion: messages.some((s) => s.includes("3 / 3 pól")),
        };
      } finally {
        msg = savedMsg;
      }
    });
    assert.deepEqual(result.limited, {
      trials: 0,
      stopReason: "trialLimit",
      remaining: 3,
    });
    for (const k of [
      "untouched",
      "unfinished",
      "complete",
      "readable",
      "cancellation",
      "hasProgress",
      "reportsCompletion",
    ])
      assert(result[k], k);
    assert.equal(result.resumed, 3);
    assert.equal(result.recovered, 3);
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      "benchmark/shape-repair-regression-results.json",
      JSON.stringify(
        {
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          result,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      "PASS shape repair: deterministic work limit, explicit incomplete result, fresh export rejection, progress, complete repair/retry and cancellation.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
