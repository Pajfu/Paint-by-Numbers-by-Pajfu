// Frozen native-Worker A/B; private snapshots and baseline HTML stay in outputs.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex"),
  base = path.join(__dirname, "outputs/repair-preflight/baseline.html"),
  current = path.join(root, "malowanie-po-numerach.html"),
  cases = [
    ["eye-micro", "picarta-11-before-consolidate-private.json", "consolidate"],
    ["shape-many", "picarta-12-before-shape-private.json", "shape"],
    ["shape-lips", "picarta-7-before-shape-private.json", "shape"],
  ],
  rows = [],
  selected = process.argv.indexOf("--case"),
  sequence = process.argv.includes("--paired") ? [0, 1, 1, 0] : [0, 1];
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    for (const [id, name, phase] of cases) {
      if (selected >= 0 && process.argv[selected + 1] !== id) continue;
      const bytes = fs.readFileSync(
          path.join(__dirname, "outputs/reference-repair-check", name),
        ),
        snapshot = JSON.parse(bytes),
        pair = [];
      for (const variant of sequence) {
        const page = await browser.newPage();
        try {
          await page.goto(pathToFileURL(variant ? current : base).href);
          console.log("START " + id + " " + (variant ? "current" : "baseline"));
          const sample = await page.evaluate(
            async ({ snapshot, phase }) => {
              const r = decodeResult(snapshot.result);
              rf(r);
              const originalJob = workerJob;
              workerJob = (kind, source, input) =>
                originalJob(
                  kind,
                  () => {
                    let text = source();
                    if (kind === "paintability") {
                      text = text
                        .replace(
                          "const Q=",
                          `const profile={};
                  for(const name of ['facets','geometry','labels','quality','sourceLedger','microfieldCleanup']){
                    const original=PBN[name];PBN[name]=(...args)=>{const start=performance.now();
                      try{return original(...args);}finally{const v=profile[name]||={calls:0,ms:0};v.calls++;v.ms+=performance.now()-start;}};
                  }const Q=`,
                        )
                        .replace(
                          "postMessage({step,cm:r.cm",
                          "step.profile=profile;postMessage({step,cm:r.cm",
                        );
                    }
                    return text;
                  },
                  input,
                );
              const start = performance.now();
              const worked = await runPaintabilityBatch(
                r,
                snapshot.state || {},
                phase,
              );
              const ms = performance.now() - start;
              workerJob = originalJob;
              r.cm.set(worked.cm);
              if (worked.repairReferenceCM)
                r.repairReferenceCM = worked.repairReferenceCM;
              r.repairState = worked.step.state || worked.step.repairState;
              rf(r);
              return {
                ms,
                fields: r.a.n,
                unresolved: r.quality.unresolvedLabels,
                hardMicrofields:
                  Paintability.microfieldMetrics(r).remainingHardMicrofields,
                step: {
                  accepted: Array.isArray(worked.step.accepted)
                    ? worked.step.accepted.length
                    : worked.step.accepted,
                  trials: worked.step.trials,
                  stopReason: worked.step.stopReason,
                  timings: worked.step.timings,
                  profile: worked.step.profile,
                },
                map: Array.from(r.cm),
                labels: r.labels,
                source: PBN.sourceLedger(r).report(),
              };
            },
            { snapshot, phase },
          );
          sample.mapHash = hash(Buffer.from(sample.map));
          delete sample.map;
          sample.labelsHash = hash(JSON.stringify(sample.labels));
          delete sample.labels;
          if (pair.length) {
            assert.equal(sample.mapHash, pair[0].mapHash, id + " exact map");
            assert.equal(
              sample.labelsHash,
              pair[0].labelsHash,
              id + " exact labels",
            );
            assert.deepEqual(
              sample.source,
              pair[0].source,
              id + " exact source accounting",
            );
            assert.equal(sample.step.accepted, pair[0].step.accepted);
            if (phase === "shape")
              assert.equal(sample.step.trials, pair[0].step.trials);
          }
          pair.push(sample);
          rows.push({
            id,
            variant: variant ? "current" : "baseline",
            inputHash: hash(bytes),
            ...sample,
          });
          console.log(
            "DONE " +
              id +
              " " +
              JSON.stringify({ variant, ...sample, source: undefined }),
          );
          fs.writeFileSync(
            path.join(__dirname, "repair-preflight-results.json"),
            JSON.stringify(
              {
                scope:
                  "Native Worker frozen-input A/B. Exact map/labels/source and accepted edits; complete QA on accepted trials retained. Phase wall only, excludes image detection and later contours. No gallery or full-generation speedup claim.",
                baselineHtmlHash: hash(fs.readFileSync(base)),
                htmlHash: hash(fs.readFileSync(current)),
                host: { cpu: os.cpus()[0]?.model, ramBytes: os.totalmem() },
                rows,
              },
              null,
              2,
            ) + "\n",
          );
        } finally {
          await page.close();
        }
      }
    }
    const reportFile = path.join(__dirname, "repair-preflight-results.json");
    if (rows.length) {
      const report = JSON.parse(fs.readFileSync(reportFile));
      report.summary = [...new Set(rows.map((r) => r.id))].map((id) => {
        const list = rows.filter((r) => r.id === id),
          average = (variant, select) => {
            const selected = list.filter((r) => r.variant === variant);
            return (
              selected.reduce((sum, r) => sum + select(r), 0) / selected.length
            );
          },
          beforeMs = average("baseline", (r) => r.ms),
          afterMs = average("current", (r) => r.ms);
        return {
          id,
          samplesPerVariant: list.length / 2,
          beforeMs,
          afterMs,
          reductionPercent: 100 * (1 - afterMs / beforeMs),
          initializationBeforeMs:
            id === "eye-micro"
              ? average("baseline", (r) => r.step.timings.initializationMs)
              : null,
          initializationAfterMs:
            id === "eye-micro"
              ? average("current", (r) => r.step.timings.initializationMs)
              : null,
          exactMap: true,
          exactLabels: true,
          exactSource: true,
          exactAccepted: true,
        };
      });
      fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
