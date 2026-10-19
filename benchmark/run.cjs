const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  legacy = require("./legacy.cjs"),
  reference = require("./reference.cjs");
const defaultPalette = process.env.PBN_PALETTE !== "synthetic",
  paintList = require("../palettes/default.json"),
  paletteHash = cryptoHash(JSON.stringify(paintList.colors.map((p) => p.c)));
function cryptoHash(v) {
  return require("node:crypto").createHash("sha256").update(v).digest("hex");
}
const modes = defaultPalette ? ["default-palette"] : ["free", "fixed"];
const local = process.env.PBN_LOCAL === "1",
  resultFile = path.join(
    __dirname,
    defaultPalette
      ? local
        ? "local-default-palette-results.json"
        : "default-palette-results.json"
      : local
        ? "local-results.json"
        : "results.json",
  );
const crypto = require("node:crypto"),
  coreHash = crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(__dirname, "../src/engine/core.js")))
    .digest("hex");
const E = require("./evaluator-v1.cjs");
const manifest = JSON.parse(
    fs
      .readFileSync(
        path.join(__dirname, local ? "local-manifest.json" : "manifest.json"),
        "utf8",
      )
      .replace(/^\uFEFF/, ""),
  ),
  out = path.join(
    __dirname,
    "outputs",
    defaultPalette ? "default-palette" : "synthetic",
  );
const outputRelative = path.relative(__dirname, out).replace(/\\/g, "/");
fs.mkdirSync(out, { recursive: true });
const escape = (s) =>
  String(s).replace(
    /[<>&"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c],
  );
const { Worker } = require("node:worker_threads");
function boundedReference(data, W, H, options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      `const {parentPort,workerData}=require('node:worker_threads');require(workerData.module)(...workerData.args).then(result=>parentPort.postMessage({result})).catch(e=>parentPort.postMessage({error:e.message}));`,
      {
        eval: true,
        workerData: {
          module: path.join(__dirname, "reference.cjs"),
          args: [data, W, H, options],
        },
      },
    );
    const timer = setTimeout(() => {
      worker.terminate();
      reject(Error("Reference exceeded 60 seconds"));
    }, 60000);
    worker.on("message", (m) => {
      clearTimeout(timer);
      worker.terminate();
      m.error ? reject(Error(m.error)) : resolve(m.result);
    });
    worker.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}
async function main() {
  const records = [],
    limit = Number(process.env.PBN_BENCH_LIMIT) || manifest.length;
  for (const image of manifest.slice(0, limit)) {
    const ratio = local ? image.width / image.height : 1,
      W = Math.round(ratio >= 1 ? 256 : 256 * ratio),
      H = Math.round(ratio >= 1 ? 256 / ratio : 256),
      px = 256 / 45;
    const source = path.join(__dirname, image.file),
      data = await sharp(source)
        .rotate()
        .resize(W, H, { fit: "cover" })
        .flatten({ background: "#fff" })
        .blur(0.5)
        .ensureAlpha()
        .raw()
        .toBuffer();
    await sharp(data, { raw: { width: W, height: H, channels: 4 } })
      .png()
      .toFile(path.join(out, image.id + "-source.png"));
    for (const seed of [42, 73])
      for (const mode of modes) {
        const palette =
            mode === "default-palette"
              ? paintList.colors.map((p) => ({ ...p, l: P.lab(p.c) }))
              : mode === "fixed"
                ? Array.from({ length: 32 }, (_, i) => {
                    const c =
                      i < 8
                        ? [i * 36, i * 36, i * 36]
                        : [
                            Math.round((Math.sin(i * 2.4) + 1) * 127.5),
                            Math.round((Math.sin(i * 2.4 + 2) + 1) * 127.5),
                            Math.round((Math.sin(i * 2.4 + 4) + 1) * 127.5),
                          ];
                    return { c, l: P.lab(c), on: true };
                  })
                : null,
          options = {
            colors: 20,
            detail: 3,
            seed,
            px,
            maxFacets: 1500,
            brushMm: 1,
            refineColors: process.env.PBN_REFINE_COLORS !== "0",
            palette,
          };
        for (const [name, fn] of [
          ["v1", legacy],
          ["v2", P.process],
          ["reference", boundedReference],
        ]) {
          const start = performance.now();
          let r;
          try {
            r = await fn(data, W, H, options);
          } catch (e) {
            records.push({
              id: image.id,
              category: image.category,
              engine: name,
              seed,
              mode,
              error: e.message,
            });
            console.log(image.id + " " + name + " " + e.message);
            continue;
          }
          const ms = performance.now() - start;
          const allowed = palette && new Set(palette.map((p) => p.c.join(",")));
          const outsidePalettePixels = allowed
            ? Array.from(r.cm).filter((c) => !allowed.has(r.pal[c].c.join(",")))
                .length
            : 0;
          r.pal.forEach((p) => (p.l = p.l || P.lab(p.c)));
          const a = E.facets(r.cm, W, H),
            g = E.geometry(a, W, H, name === "v2" ? (0.25 * px) / 10 : 0);
          a.W = W;
          const num = {};
          r.pal.forEach((p, i) => (num[i] = i + 1));
          const labels = E.labels(a, g, r.cm, num, px, (text, f) => ({
            width: text.length * f * 0.7,
            height: f,
          }));
          let error = 0;
          const preview = Buffer.alloc(W * H * 3);
          for (let i = 0; i < W * H; i++) {
            const c = r.pal[r.cm[i]].c;
            for (let j = 0; j < 3; j++) preview[i * 3 + j] = c[j];
            error += Math.sqrt(
              P.delta2(
                P.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]),
                r.pal[r.cm[i]].l,
              ),
            );
          }
          const record = {
            id: image.id,
            sourceHash: image.sha256,
            W,
            H,
            px,
            category: image.category,
            engine: name,
            seed,
            mode,
            ms,
            sourceSha256: image.sha256,
            inputSha256: cryptoHash(data),
            paletteHash: palette
              ? cryptoHash(JSON.stringify(palette.map((p) => p.c)))
              : null,
            W,
            H,
            px,
            outsidePalettePixels,
            deltaE76: error / (W * H),
            colors: new Set(r.cm).size,
            ...E.quality(a, labels, px, 1),
            svgGeometryPoints: g.points,
            rssBytes: process.memoryUsage().rss,
          };
          records.push(record);
          if (seed === 42 && mode === modes[0]) {
            await sharp(preview, { raw: { width: W, height: H, channels: 3 } })
              .png()
              .toFile(path.join(out, image.id + "-" + name + ".png"));
            if (name === "v2") {
              let svg =
                `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="white"/><g fill="none" stroke="#444" stroke-width="${0.022 * px}">` +
                g.chains
                  .map(
                    (c) =>
                      `<path d="M${c.points.map((p) => p.join(" ")).join("L")}"/>`,
                  )
                  .join("") +
                "</g>";
              svg +=
                labels
                  .filter((l) => !l.unresolved)
                  .map(
                    (l) =>
                      `<text x="${l.x}" y="${l.y}" text-anchor="middle" font-family="sans-serif" font-size="${l.font}">${l.text}</text>`,
                  )
                  .join("") + "</svg>";
              fs.writeFileSync(path.join(out, image.id + "-v2.svg"), svg);
            }
          }
        }
      }
    console.log(image.id + " completed");
    fs.writeFileSync(
      resultFile,
      JSON.stringify(
        {
          configuration: {
            coreHash,
            refinement: process.env.PBN_REFINE_COLORS !== "0",
            referenceVersion: require("./reference-version.json"),
            evaluatorVersion: "df3f9de:src/engine/core.js",
            W,
            H,
            longestSideCm: 45,
            aspect: local ? "source aspect" : "square crop",
            seeds: [42, 73],
            colors: 20,
            mode: modes,
            palette: defaultPalette ? paintList.name : "synthetic/free",
            paletteHash: defaultPalette ? paletteHash : null,
            semanticDetection: false,
            metricNote:
              "Common raster-derived field/label assessment, conservative font width; not native V1/reference label output. RSS is cumulative process RSS, not per-engine peak. Reference performs its native vector steps; v1/v2 ms measure processing before common geometry.",
          },
          records,
        },
        null,
        2,
      ),
    );
  }
  const rows = manifest
    .slice(0, limit)
    .map(
      (i) =>
        `<article><h2>${escape(i.id)}</h2><div class="grid">${["source", "v1", "v2", "reference"].map((n) => `<figure><figcaption>${n}</figcaption><img src="${outputRelative}/${i.id}-${n}.png"></figure>`).join("")}</div><details><summary>Szablon V2</summary><img width="700" src="outputs/${i.id}-v2.svg"></details><p><a href="${escape(i.source)}">${escape(i.title)}</a> · ${escape(String(i.author).replace(/<[^>]*>/g, ""))} · <a href="${escape(i.licenseUrl)}">${escape(i.license)}</a>. Zmiany: kadrowanie, skalowanie i segmentacja.</p></article>`,
    )
    .join("");
  fs.writeFileSync(
    path.join(
      __dirname,
      defaultPalette
        ? local
          ? "local-default-palette-gallery.html"
          : "default-palette-gallery.html"
        : local
          ? "local-gallery.html"
          : "gallery.html",
    ),
    `<!doctype html><meta charset="utf-8"><title>Porównanie generatorów</title><style>body{font:14px system-ui;background:#eee;padding:20px}.grid{display:grid;grid-template-columns:repeat(4,1fr)}figure{margin:5px}img{max-width:100%}article{background:white;padding:20px;margin:20px 0}</style><h1>V1 / V2 / referencja — ${manifest.length} obrazów, seed 42, 20 kolorów, ${defaultPalette ? "paleta podstawowa 150" : "paleta swobodna"}</h1><p>To porównanie rdzenia bez detekcji semantycznej. Nie zastępuje oceny portretów, czytelności wydruku ani testów z ludźmi.</p>${rows}`,
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
