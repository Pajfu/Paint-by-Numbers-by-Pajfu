const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  sharp = require("sharp");
const folder = path.resolve(
  process.argv[2] || path.join(__dirname, "../../DodatkoweReferencje"),
);
(async () => {
  const files = fs
      .readdirSync(folder)
      .filter((n) => /\.(jpe?g|png|webp|avif)$/i.test(n))
      .sort(),
    manifest = [];
  for (const [index, name] of files.entries()) {
    const input = path.join(folder, name),
      meta = await sharp(input).metadata();
    manifest.push({
      id: "user-" + String(index + 1).padStart(2, "0"),
      category: "user-reference",
      file: path.relative(__dirname, input).replace(/\\/g, "/"),
      title: name,
      source: "User supplied local reference",
      license: "User supplied; redistribution not asserted",
      author: "Not specified",
      licenseUrl: "",
      sha256: crypto
        .createHash("sha256")
        .update(fs.readFileSync(input))
        .digest("hex"),
      width: meta.width,
      height: meta.height,
      orientation: meta.orientation || 1,
    });
  }
  fs.writeFileSync(
    path.join(__dirname, "local-manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
  const thumbs = [];
  for (const [i, r] of manifest.entries()) {
    const label = Buffer.from(
      `<svg width="250" height="25"><rect width="100%" height="100%" fill="white"/><text x="5" y="18" font-size="12">${r.id} ${r.title.replace(/[<>&]/g, "").slice(0, 25)}</text></svg>`,
    );
    const thumb = await sharp(path.resolve(__dirname, r.file))
      .rotate()
      .resize(250, 210, { fit: "contain", background: "white" })
      .extend({ bottom: 25, background: "white" })
      .composite([{ input: label, left: 0, top: 210 }])
      .png()
      .toBuffer();
    thumbs.push({
      input: thumb,
      left: (i % 3) * 260,
      top: Math.floor(i / 3) * 245,
    });
  }
  await sharp({
    create: {
      width: 780,
      height: Math.ceil(files.length / 3) * 245,
      channels: 3,
      background: "white",
    },
  })
    .composite(thumbs)
    .png()
    .toFile(path.join(__dirname, "local-contact.png"));
  console.log(
    "Imported " + files.length + " local references (originals unchanged).",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
