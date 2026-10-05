const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const version = require("./reference-version.json");
(async () => {
  const destination = path.join(__dirname, "reference");
  fs.mkdirSync(destination, { recursive: true });
  for (const file of version.files) {
    const remote = file.name === "main.js" ? "scripts/main.js" : file.name;
    const url = `https://raw.githubusercontent.com/${version.repository}/${version.commit}/${remote}`;
    const response = await fetch(url);
    if (!response.ok) throw Error(`${response.status}: ${url}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== file.sha256)
      throw Error("Reference checksum mismatch: " + file.name);
    fs.writeFileSync(path.join(destination, file.name), bytes);
    console.log("Verified " + file.name);
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
