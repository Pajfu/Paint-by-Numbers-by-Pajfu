const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.join(__dirname, ".."),
  cases = require("./local-pairs.json").records.filter((r) =>
    (process.env.PBN_IDS || "picarta-7,picarta-10,picarta-18,picarta-21")
      .split(",")
      .includes(r.id),
  );
(async () => {
  const b = await chromium.launch({
      headless: true,
      channel: process.env.PBN_BROWSER || "msedge",
    }),
    records = [];
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(180000);
    await p.goto(
      "file:///" +
        path.join(root, "malowanie-po-numerach.html").replace(/\\/g, "/"),
    );
    for (const item of cases)
      for (const size of ["45x55", "45x65"]) {
        const previous = await p.evaluate(() => imgSeq);
        await p
          .locator("#fi")
          .setInputFiles(path.resolve(__dirname, item.input.file));
        await p.waitForFunction((n) => imgSeq > n, previous);
        const result = await p.evaluate(async (size) => {
          $("size").value = size;
          $("land").checked = false;
          $("sc").value = "people";
          const ratio = img.naturalWidth / img.naturalHeight,
            [w, h] = dm(size, false);
          crop.z = Math.min(1, ratio / (w / h), w / h / ratio);
          dc();
          let report;
          await exclusive(async () => {
            const r = await build(42, outputPx());
            rf(r);
            const before = r.cm.slice(),
              initial = productionProblems(r).length;
            const oldLabels = PBN.labels(
              r.a,
              r.geometry,
              r.cm,
              r.num,
              r.px,
              (t, f) => {
                const c = document.createElement("canvas").getContext("2d");
                c.font = f + "px sans-serif";
                return { width: c.measureText(t).width, height: f };
              },
              {},
              6,
            );
            const preview = (name) => {
              const c = paint(r, 1, "done");
              return c.toDataURL("image/png").split(",")[1];
            };
            const beforeImage = preview();
            await prepareProduction(r);
            let changedProtected = 0,
              lostSemanticEdges = 0;
            for (let i = 0; i < before.length; i++)
              if ((r.pri[i] >= 7 || r.protect?.[i]) && before[i] !== r.cm[i])
                changedProtected++;
            for (let i = 0; i < before.length; i++)
              for (const j of [
                i % r.W < r.W - 1 ? i + 1 : -1,
                i + r.W < before.length ? i + r.W : -1,
              ])
                if (
                  j >= 0 &&
                  (r.pri[i] >= 7 || r.pri[j] >= 7) &&
                  r.pri[i] !== r.pri[j] &&
                  before[i] !== before[j] &&
                  r.cm[i] === r.cm[j]
                )
                  lostSemanticEdges++;
            R = r;
            report = {
              size,
              W: r.W,
              H: r.H,
              faces: r.nf,
              initial,
              oldSixPointUnresolved: oldLabels.filter((l) => l.unresolved)
                .length,
              remaining: productionProblems(r).length,
              protectedRemaining: productionProblems(r).filter(
                (id) => r.a.fields[id].priority >= 7,
              ).length,
              changedProtected,
              lostSemanticEdges,
              remainingByPriority: productionProblems(r).reduce((a, id) => {
                const k = r.a.fields[id].priority;
                a[k] = (a[k] || 0) + 1;
                return a;
              }, {}),
              repair: r.productionRepair,
              ready: productionReady(r, true),
              fields: r.a.n,
              beforeImage,
              afterImage: preview(),
            };
          });
          if (!report) throw Error($("st").textContent);
          return report;
        }, size);
        assert.equal(result.lostSemanticEdges, 0);
        assert.ok(result.remaining <= result.initial);
        const dir = path.join(__dirname, "outputs/readability");
        fs.mkdirSync(dir, { recursive: true });
        for (const name of ["beforeImage", "afterImage"]) {
          fs.writeFileSync(
            path.join(dir, `${item.id}-${size}-${name}.png`),
            Buffer.from(result[name], "base64"),
          );
          delete result[name];
        }
        records.push({
          id: item.id,
          inputSha256: item.input.sha256,
          ...result,
        });
        fs.writeFileSync(
          path.join(__dirname, "local-readability.json"),
          JSON.stringify(records, null, 2),
        );
        console.log(JSON.stringify(records.at(-1)));
      }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
