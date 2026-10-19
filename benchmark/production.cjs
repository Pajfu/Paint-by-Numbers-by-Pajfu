// Local/private production comparison. Inputs and final user outputs remain separate.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  sharp = require("sharp");
const { Worker } = require("node:worker_threads");
const P = require("../src/engine/core.js"),
  palette = require("../palettes/default.json").colors;
const profiles = {
  standard: { resolution: 1024, minFacetPixels: 16 },
  detailed: { resolution: 2000, minFacetPixels: 13 },
};
function hash(v) {
  return crypto.createHash("sha256").update(v).digest("hex");
}
function run(engine, data, W, H, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      `const {parentPort,workerData:d}=require('node:worker_threads');(async()=>{const m=require(d.module);const r=await (d.engine==='v2'?m.process(...d.args):m(...d.args));parentPort.postMessage({cm:r.cm,pal:r.pal});})().catch(e=>{throw e});`,
      {
        eval: true,
        workerData: {
          engine,
          module: path.join(
            __dirname,
            engine === "v2" ? "../src/engine/core.js" : "reference.cjs",
          ),
          args: [data, W, H, options],
        },
      },
    );
    const timer = setTimeout(() => {
      worker.terminate();
      reject(Error("Engine exceeded 180 seconds"));
    }, 180000);
    worker.once("message", (r) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(r);
    });
    worker.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}
(async () => {
  const profile = process.argv[2] || "standard",
    config = profiles[profile];
  if (!config) throw Error("Unknown profile");
  const selected = process.argv.slice(3),
    manifest = require("./local-pairs.json");
  const out = path.join(__dirname, "outputs", "production", profile);
  fs.mkdirSync(out, { recursive: true });
  const report = {
    profile,
    config,
    colors: 30,
    referenceColorSpace: "RGB",
    referenceRemovalOrder: "smallest-first",
    maximumFacets: 100000,
    semanticDetection: false,
    preprocessing:
      "Sharp auto-orient; resize inside without enlargement; no blur; source aspect retained",
    coreSha256: hash(
      fs.readFileSync(path.join(__dirname, "../src/engine/core.js")),
    ),
    paletteSha256: hash(JSON.stringify(palette.map((p) => p.c))),
    reference: require("./reference-version.json"),
    records: [],
  };
  const save = () =>
    fs.writeFileSync(
      path.join(__dirname, `local-production-${profile}.json`),
      JSON.stringify(report, null, 2),
    );
  for (const item of manifest.records.filter(
    (r) => !selected.length || selected.includes(r.id),
  )) {
    const { data, info } = await sharp(path.resolve(__dirname, item.input.file))
      .rotate()
      .resize(config.resolution, config.resolution, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const W = info.width,
      H = info.height,
      options = {
        seed: 42,
        colors: 30,
        px: Math.max(W, H) / 45,
        palette,
        minFacetPixels: config.minFacetPixels,
        maxFacets: 100000,
        colorSpace: "RGB",
        removeFacetsFromLargeToSmall: false,
      };
    for (const engine of ["v2", "reference"]) {
      const record = {
        id: item.id,
        engine,
        inputSha256: item.input.sha256,
        W,
        H,
      };
      const started = Date.now();
      try {
        const r = await run(engine, data, W, H, options),
          rgb = Buffer.alloc(W * H * 3);
        let error = 0;
        for (let i = 0; i < W * H; i++) {
          const c = r.pal[r.cm[i]].c;
          rgb.set(c, i * 3);
          error += Math.sqrt(
            P.delta2(P.lab([...data.subarray(i * 4, i * 4 + 3)]), P.lab(c)),
          );
        }
        record.deltaE76 = error / (W * H);
        record.colors = new Set(r.cm).size;
        record.facets = P.facets(r.cm, W, H).n;
        record.outsidePalette = r.pal.filter(
          (p) => !palette.some((q) => q.c.join() === p.c.join()),
        ).length;
        await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
          .png()
          .toFile(path.join(out, `${item.id}-${engine}.png`));
      } catch (e) {
        record.error = e.message;
      }
      record.elapsedMs = Date.now() - started;
      report.records.push(record);
      save();
      console.log(JSON.stringify(record));
    }
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
