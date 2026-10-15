// Render existing private experiment maps. This does not generate a new PBN,
// fit contours, authorize export or put private geometry into the Git report.
const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp"),
  crypto = require("node:crypto");
const out = path.resolve(__dirname, "outputs/optimization-review"),
  config = JSON.parse(fs.readFileSync(path.join(out, "cases-private.json"))),
  hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex"),
  escape = (text) =>
    String(text).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
async function render(result) {
  const rgb = Buffer.alloc(result.W * result.H * 3);
  for (let i = 0; i < result.cm.length; i++)
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = result.pal[result.cm[i]].c[c];
  return sharp(rgb, { raw: { width: result.W, height: result.H, channels: 3 } })
    .png()
    .toBuffer();
}
const read = (file) => {
  const full = path.resolve(out, file),
    root = path.resolve(__dirname, "outputs") + path.sep;
  if (!full.startsWith(root))
    throw Error("Review inputs must stay in ignored benchmark outputs");
  const bytes = fs.readFileSync(full);
  return { data: JSON.parse(bytes), hash: hash(bytes) };
};
(async () => {
  const sections = [],
    evidence = [];
  for (const item of config.cases) {
    if (!/^[a-z0-9-]+$/.test(item.id)) throw Error("Invalid review id");
    const baseline = read(item.baseline),
      base = baseline.data.result,
      original = await render(base);
    await sharp(original)
      .resize({ width: 480 })
      .toFile(path.join(out, item.id + "-baseline.png"));
    const cards = [];
    for (const variant of item.variants) {
      if (!/^[a-z0-9-]+$/.test(variant.id)) throw Error("Invalid variant id");
      const loaded = read(variant.file),
        data = loaded.data,
        image = await render(data.result),
        stem = item.id + "-" + variant.id,
        row = {
          id: variant.id,
          label: variant.label,
          inputHash: loaded.hash,
          fields: data.fields ?? data.after,
          unresolved: data.unresolved,
          source: data.source,
          repairPixels: data.referenceChanged ?? data.repairPixels,
          changedPixels: data.changed ?? null,
          phaseMs: data.ms,
          accepted: false,
          reason: variant.reason,
        };
      const crops = [];
      for (const [name, box] of Object.entries(item.crops)) {
        if (!/^[a-z0-9-]+$/.test(name)) throw Error("Invalid crop id");
        const region = {
          left: Math.floor(base.W * box[0]),
          top: Math.floor(base.H * box[1]),
          width: Math.floor(base.W * box[2]),
          height: Math.floor(base.H * box[3]),
        };
        const a = await sharp(original)
            .extract(region)
            .resize({ width: 440 })
            .png()
            .toBuffer(),
          b = await sharp(image)
            .extract(region)
            .resize({ width: 440 })
            .png()
            .toBuffer(),
          h = (await sharp(a).metadata()).height,
          file = stem + "-" + name + ".png";
        await sharp({
          create: { width: 880, height: h, channels: 3, background: "white" },
        })
          .composite([
            { input: a, left: 0, top: 0 },
            { input: b, left: 440, top: 0 },
          ])
          .png()
          .toFile(path.join(out, file));
        crops.push(
          `<figure><img loading="lazy" src="${file}"><figcaption>${escape(name)}: po lewej obecna mapa, po prawej próba</figcaption></figure>`,
        );
      }
      const file = stem + "-overview.png",
        a = await sharp(original).resize({ width: 440 }).png().toBuffer(),
        b = await sharp(image).resize({ width: 440 }).png().toBuffer(),
        h = (await sharp(a).metadata()).height;
      await sharp({
        create: { width: 880, height: h, channels: 3, background: "white" },
      })
        .composite([
          { input: a, left: 0, top: 0 },
          { input: b, left: 440, top: 0 },
        ])
        .png()
        .toFile(path.join(out, file));
      evidence.push(row);
      cards.push(
        `<details ${variant.open ? "open" : ""}><summary>${escape(variant.label)} — ${row.fields} pól · ODRZUCONE</summary><p>${escape(variant.reason)} Brak numeru: ${row.unresolved}. Zmiana względem referencji napraw: ${row.repairPixels} px.</p><figure><img loading="lazy" src="${file}"><figcaption>Całość: obecna mapa po lewej, eksperyment po prawej</figcaption></figure>${crops.join("")}</details>`,
      );
    }
    sections.push(
      `<section><h2>${escape(item.title)}</h2><p>Obecny wynik: ${item.before} pól, limit ${item.limit}. Obecna mapa pozostaje bez zmian.</p>${cards.join("")}</section>`,
    );
  }
  fs.writeFileSync(
    path.join(out, "index.html"),
    `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Porównania optymalizacji</title><style>body{font:16px system-ui;margin:24px auto;padding:0 20px;max-width:1100px;color:#20242a;background:#fafafa}header,details{background:white;padding:18px;border:1px solid #ccc;border-radius:10px;margin:16px 0}summary{font-weight:650;cursor:pointer}img{width:100%;height:auto}figure{margin:16px 0}figcaption{color:#555}header strong{color:#923030}</style><header><h1>Porównania optymalizacji · ${new Date().toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw" })}</h1><p><strong>Eksperymenty odrzucone — nie zostały włączone do aplikacji.</strong></p><p>To podgląd istniejących map kolorów, bez ponownego generowania i dopasowywania adaptacyjnych konturów. Liczniki dotyczą diagnostyki rastra, a nie certyfikacji finalnego SVG. Porównania są prywatne i pozostają lokalnie.</p></header>${sections.join("")}</html>`,
  );
  fs.writeFileSync(
    path.join(out, "results-private.json"),
    JSON.stringify(evidence, null, 2) + "\n",
  );
  console.log(
    `Saved ${evidence.length} comparisons with crops in benchmark/outputs/optimization-review`,
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
