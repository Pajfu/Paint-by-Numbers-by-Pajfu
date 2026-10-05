const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  sharp = require("sharp");
const root = path.resolve(
  process.argv[2] ||
    path.join(__dirname, "../../DodatkoweReferencje/ReferencjePicarta"),
);
async function describe(file) {
  const full = path.join(root, file),
    m = await sharp(full).metadata();
  return {
    file: path.relative(__dirname, full).replace(/\\/g, "/"),
    width: m.width,
    height: m.height,
    sha256: crypto
      .createHash("sha256")
      .update(fs.readFileSync(full))
      .digest("hex"),
  };
}
(async () => {
  const files = fs.readdirSync(root),
    records = [];
  for (const file of files
    .filter((f) => /^\d+\.(jpg|jpeg|png)$/i.test(f))
    .sort((a, b) => parseInt(a) - parseInt(b))) {
    const id = path.parse(file).name,
      mate = files.find((f) =>
        new RegExp("^" + id + "b\\.(jpg|jpeg|png)$", "i").test(f),
      );
    const input = await describe(file),
      output = mate ? await describe(mate) : null;
    records.push({
      id: "picarta-" + id,
      input,
      output,
      alignment: !output
        ? "missing-output"
        : Math.abs(
              Math.log(
                input.width / input.height / (output.width / output.height),
              ),
            ) > 0.02
          ? "different-aspect-review-required"
          : "similar-aspect-not-registered",
    });
  }
  fs.writeFileSync(
    path.join(__dirname, "local-pairs.json"),
    JSON.stringify({ private: true, redistribution: false, records }, null, 2),
  );
  console.log(
    JSON.stringify({
      inputs: records.length,
      pairs: records.filter((r) => r.output).length,
      review: records
        .filter((r) => r.alignment !== "similar-aspect-not-registered")
        .map((r) => ({ id: r.id, reason: r.alignment })),
    }),
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
