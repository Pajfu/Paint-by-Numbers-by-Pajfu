// Each measurement runs in a fresh process; maxRSS includes Node and sharp.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { execFileSync } = require("node:child_process");
if (process.argv[2] === "--worker") {
  (async () => {
    const sharp = require("sharp"),
      P = require("../src/engine/core.js"),
      size = +process.argv[3];
    const data = await sharp(path.join(__dirname, "images/portraits-01.jpg"))
      .rotate()
      .resize(size, size)
      .flatten({ background: "#fff" })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const start = performance.now(),
      px = size / 45,
      r = P.process(data, size, size, {
        colors: 20,
        seed: 42,
        detail: 3,
        px,
        brushMm: 1,
        maxFacets: 1500,
      });
    const coreMs = performance.now() - start,
      a = P.facets(r.cm, size, size),
      g = P.geometry(a, size, size, (0.25 * px) / 10),
      numbers = Object.fromEntries(r.pal.map((_, i) => [i, i + 1]));
    const labels = P.labels(a, g, r.cm, numbers, px, (t, f) => ({
      width: t.length * f * 0.7,
      height: f,
    }));
    console.log(
      JSON.stringify({
        size,
        coreMs,
        totalMs: performance.now() - start,
        peakRssBytes: process.resourceUsage().maxRSS * 1024,
        fields: a.n,
        points: g.points,
        unresolved: labels.filter((l) => l.unresolved).length,
      }),
    );
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
} else {
  const records = [];
  for (const size of [256, 512, 960])
    for (let repeat = 0; repeat < 3; repeat++) {
      const r = JSON.parse(
        execFileSync(process.execPath, [__filename, "--worker", String(size)], {
          encoding: "utf8",
        }),
      );
      records.push({ ...r, repeat });
      console.log(size, r.totalMs.toFixed(0) + " ms");
    }
  fs.writeFileSync(
    path.join(__dirname, "performance-results.json"),
    JSON.stringify(
      {
        environment: {
          platform: process.platform,
          arch: process.arch,
          node: process.version,
          cpu: os.cpus()[0].model,
          logicalCpus: os.cpus().length,
          ramBytes: os.totalmem(),
        },
        note: "V2 core plus shared geometry and conservative labels. No MediaPipe, browser paint or input decode in elapsed time; isolated peak RSS includes runtime, sharp, decoded image and results. One portrait, three fresh-process repetitions per resolution; not a competitor comparison.",
        records,
      },
      null,
      2,
    ),
  );
}
