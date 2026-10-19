const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
function parse(text) {
  const colors = [],
    byRGB = new Map(),
    duplicates = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    if (!/^\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*$/.test(line))
      throw Error("Invalid RGB at line " + (i + 1));
    const c = line.split(",").map(Number);
    if (c.some((v) => v > 255))
      throw Error("RGB exceeds 255 at line " + (i + 1));
    const key = c.join(",");
    if (byRGB.has(key)) {
      const existing = byRGB.get(key);
      existing.sourceRows.push(i + 1);
      duplicates.push({ line: i + 1, duplicateOf: existing.sourceRows[0], c });
      continue;
    }
    const value = {
      id: "paint-" + c.map((v) => v.toString(16).padStart(2, "0")).join(""),
      c,
      on: true,
      name: "Kolor RGB " + key,
      code: "",
      sourceRows: [i + 1],
    };
    byRGB.set(key, value);
    colors.push(value);
  }
  if (!colors.length) throw Error("Empty palette");
  return {
    format: "pbn-palette",
    version: 1,
    name: "Paleta użytkownika",
    source: "Lista RGB użytkownika",
    sourceSha256: crypto.createHash("sha256").update(text).digest("hex"),
    note: "Rows are positions in the supplied list, not manufacturer paint codes. Identical RGB entries share one paint ID.",
    duplicates,
    colors,
  };
}
if (require.main === module) {
  if (!process.argv[2])
    throw Error(
      "Usage: node scripts/import-palette.cjs INPUT.txt [OUTPUT.json]",
    );
  const file = path.resolve(process.argv[2]),
    palette = parse(fs.readFileSync(file, "utf8")),
    out = path.resolve(
      process.argv[3] ||
        path.join(
          __dirname,
          "../benchmark/outputs/local-palettes/palette.json",
        ),
    );
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(palette, null, 2) + "\n");
  console.log(
    `${palette.colors.length} unique colors; ${palette.duplicates.length} duplicate RGB rows; saved ${out}`,
  );
}
module.exports = { parse };
