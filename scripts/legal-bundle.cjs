const fs = require("node:fs"),
  path = require("node:path");
const files = [
  "LICENSE",
  "THIRD-PARTY-NOTICES.md",
  "licenses/APACHE-2.0.txt",
  "licenses/MIT-reference.txt",
  "licenses/MIT-prettier.txt",
  "licenses/Playwright-NOTICE.txt",
];
const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function legalBundle(root) {
  return files
    .map(
      (name) =>
        `<section><h3>${escape(name)}</h3><pre>${escape(
          fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/g, "\n"),
        )}</pre></section>`,
    )
    .join("\n");
}
module.exports = { legalBundle, files };
