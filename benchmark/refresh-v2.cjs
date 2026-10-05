// Re-evaluate V2 only; preserve measured V1/reference rows with explicit provenance.
// Refuses to reuse baselines for changed inputs, palette or benchmark settings.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  sharp = require("sharp"),
  P = require("../src/engine/core.js"),
  E = require("./evaluator-v1.cjs");
const hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
(async () => {
  const local = process.env.PBN_LOCAL === "1",
    root = __dirname,
    file = path.join(
      root,
      local ? "local-picarta-results.json" : "picarta-results.json",
    ),
    original = fs.readFileSync(file),
    report = JSON.parse(original),
    manifest = JSON.parse(
      fs
        .readFileSync(
          path.join(root, local ? "local-manifest.json" : "manifest.json"),
          "utf8",
        )
        .replace(/^\uFEFF/, ""),
    ),
    palette = require("../palettes/picarta.json").colors.map((p) => ({
      ...p,
      l: P.lab(p.c),
    })),
    paletteHash = hash(JSON.stringify(palette.map((p) => p.c)));
  if (
    report.configuration.paletteHash !== paletteHash ||
    report.configuration.colors !== 20 ||
    report.configuration.evaluatorVersion !== "df3f9de:src/engine/core.js" ||
    report.configuration.semanticDetection !== false
  )
    throw Error("Baseline configuration mismatch");
  if (
    report.records.length !== manifest.length * 6 ||
    report.records.some((r) => r.error)
  )
    throw Error("Complete successful baseline report required");
  const records = [];
  for (const item of manifest) {
    const ratio = local ? item.width / item.height : 1,
      W = Math.round(ratio >= 1 ? 256 : 256 * ratio),
      H = Math.round(ratio >= 1 ? 256 / ratio : 256),
      px = 256 / 45,
      data = await sharp(path.resolve(root, item.file))
        .rotate()
        .resize(W, H, { fit: "cover" })
        .flatten({ background: "#fff" })
        .blur(0.5)
        .ensureAlpha()
        .raw()
        .toBuffer(),
      inputHash = hash(data);
    for (const seed of [42, 73]) {
      const old = report.records.filter(
        (r) => r.id === item.id && r.seed === seed,
      );
      if (
        old.length !== 3 ||
        old.some(
          (r) =>
            r.inputSha256 !== inputHash ||
            r.paletteHash !== paletteHash ||
            r.W !== W ||
            r.H !== H ||
            r.px !== px ||
            r.mode !== "picarta",
        )
      )
        throw Error("Baseline input mismatch: " + item.id);
      for (const row of old.filter((r) => r.engine !== "v2"))
        records.push({ ...row, reusedFromReportSha256: hash(original) });
      const start = performance.now(),
        r = P.process(data, W, H, {
          colors: 20,
          detail: 3,
          seed,
          px,
          maxFacets: 1500,
          brushMm: 1,
          palette,
        }),
        ms = performance.now() - start,
        a = E.facets(r.cm, W, H),
        g = E.geometry(a, W, H, (0.25 * px) / 10),
        num = Object.fromEntries(r.pal.map((_, i) => [i, i + 1]));
      a.W = W;
      const labels = E.labels(a, g, r.cm, num, px, (t, f) => ({
        width: t.length * f * 0.7,
        height: f,
      }));
      let error = 0,
        outside = 0;
      const allowed = new Set(palette.map((p) => p.c.join(","))),
        preview = Buffer.alloc(W * H * 3);
      for (let i = 0; i < W * H; i++) {
        const c = r.pal[r.cm[i]];
        error += Math.sqrt(
          P.delta2(P.lab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]), c.l),
        );
        if (!allowed.has(c.c.join(","))) outside++;
        preview.set(c.c, i * 3);
      }
      records.push({
        ...old.find((r) => r.engine === "v2"),
        ms,
        deltaE76: error / (W * H),
        colors: new Set(r.cm).size,
        ...E.quality(a, labels, px, 1),
        svgGeometryPoints: g.points,
        rssBytes: process.memoryUsage().rss,
        outsidePalettePixels: outside,
        refinement: r.stats,
      });
      if (seed === 42) {
        await sharp(preview, { raw: { width: W, height: H, channels: 3 } })
          .png()
          .toFile(path.join(root, "outputs/picarta", item.id + "-v2.png"));
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="white"/><g fill="none" stroke="#444" stroke-width="${0.022 * px}">${g.chains.map((c) => `<path d="M${c.points.map((p) => p.join(" ")).join("L")}"/>`).join("")}</g><g text-anchor="middle" dominant-baseline="central" font-family="sans-serif">${labels
          .filter((l) => !l.unresolved)
          .map(
            (l) =>
              `<text x="${l.x}" y="${l.y}" font-size="${l.font}">${l.text}</text>`,
          )
          .join("")}</g></svg>`;
        fs.writeFileSync(
          path.join(root, "outputs/picarta", item.id + "-v2.svg"),
          svg,
        );
      }
    }
  }
  // Keep the exact source report, so reused rows remain independently auditable.
  const baseBackup = file.replace("-results.json", "-before-refinement.json");
  const backup =
    fs.existsSync(baseBackup) &&
    hash(fs.readFileSync(baseBackup)) !== hash(original)
      ? baseBackup.replace(".json", "-" + hash(original).slice(0, 12) + ".json")
      : baseBackup;
  fs.writeFileSync(backup, original);
  report.configuration = {
    ...report.configuration,
    coreHash: hash(fs.readFileSync(path.join(root, "../src/engine/core.js"))),
    refinement: true,
    baselineSourceReportSha256: hash(original),
    baselineSourceReportFile: path.basename(backup),
  };
  report.records = records;
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(
    "Updated " +
      records.filter((r) => r.engine === "v2").length +
      " V2 runs; baseline inputs verified",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
