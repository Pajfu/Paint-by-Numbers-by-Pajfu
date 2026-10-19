const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    const result = await p.evaluate(async () => {
      const r = {
        W: 160,
        H: 80,
        px: 20,
        brushMm: 1,
        minFontPt: 4.5,
        toleranceMm: 0.4,
        smoothing: "strong",
        cm: new Uint8Array(12800),
        pal: [{ c: [120, 120, 120] }, { c: [125, 125, 125] }],
        fieldBudget: { mode: "custom", limit: 10 },
      };
      for (let y = 10; y < 70; y++)
        for (let x = 10; x < 150; x++)
          if (x < 65 || x >= 95 || y === 40) r.cm[y * 160 + x] = 1;
      rf(r);
      const before = r.cm.slice(),
        started = performance.now();
      const worker = await runPaintabilityBatch(r, {}, "neck");
      const unchanged = r.cm.every((c, i) => c === before[i]);
      await prepareProduction(r);
      const colors = r.a.fields.filter((f) => f.color === 1),
        first = r.cm.slice(),
        cost = r.repairState.cost;
      const operations = r.neckRepair.accepted.map((c) => c.operation),
        elapsedMs = performance.now() - started;
      const numbers = colors.map(
        (f) => r.labels.find((l) => l.r === f.id)?.text,
      );
      await prepareProduction(r);
      return {
        unchanged,
        worker: worker.step.accepted[0]?.operation,
        operations,
        fields: colors.length,
        numbers,
        missing: r.labels.filter((l) => l.unresolved).length,
        remaining: r.neckRepair.remaining,
        ready: productionReady(r, true),
        repeat:
          r.cm.every((c, i) => c === first[i]) && r.repairState.cost === cost,
        elapsedMs,
      };
    });
    assert.equal(result.unchanged, true);
    assert.equal(result.worker, "split-neck");
    assert.deepEqual(result.operations, ["split-neck"]);
    assert.equal(result.fields, 2);
    assert.equal(result.numbers[0], result.numbers[1]);
    assert.equal(result.missing, 0);
    assert.equal(result.remaining, 0);
    assert.equal(result.ready, true);
    assert.equal(result.repeat, true);
    console.log(
      "PASS neck Worker + final strong contours + repeated prepare: " +
        JSON.stringify(result),
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
