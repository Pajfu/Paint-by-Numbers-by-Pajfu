const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const root = path.join(__dirname, "..");
const modules = JSON.parse(
  fs.readFileSync(path.join(root, "src/modules.json"), "utf8"),
);
const defaultPalette = JSON.parse(
  fs.readFileSync(path.join(root, "palettes/default.json"), "utf8"),
);
const template = fs
    .readFileSync(path.join(root, "src/template.html"), "utf8")
    .replace(/\r\n/g, "\n")
    .replace("<!-- LEGAL_NOTICE -->", () =>
      require("./legal-bundle.cjs").legalBundle(root),
    )
    .replace(
      "/* ORDER_DASHBOARD_STYLES */",
      fs
        .readFileSync(path.join(root, "src/orders.css"), "utf8")
        .replace(/\r\n/g, "\n"),
    ),
  contourCode = require("./contour-bundle.cjs").contourBundle(),
  identity = require("./build-identity.cjs"),
  contourRevision = identity.contourRevision(
    contourCode,
    fs.readFileSync(path.join(root, "src/export/adaptive.js"), "utf8"),
  ),
  buildId = identity.digest(
    JSON.stringify({
      version: require("../package.json").version,
      template,
      contourCode,
      defaultPalette,
      modules: modules.map((f) => [
        f,
        fs
          .readFileSync(path.join(root, "src", f), "utf8")
          .replace(/\r\n/g, "\n"),
      ]),
    }),
  );
let code =
  "const APP_TEMPLATE = " +
  JSON.stringify(template) +
  ";\n" +
  contourCode +
  "const CONTOUR_CACHE_REVISION = " +
  JSON.stringify(contourRevision) +
  ";\n" +
  "const DEFAULT_PALETTE = " +
  JSON.stringify(defaultPalette) +
  ";\n" +
  "const APP_VERSION = " +
  JSON.stringify(require("../package.json").version) +
  ";\n" +
  "const APP_BUILD_ID = " +
  JSON.stringify(buildId) +
  ";\n" +
  modules
    .map(
      (f) =>
        "\n// Source: " +
        f +
        "\n" +
        fs
          .readFileSync(path.join(root, "src", f), "utf8")
          .replace(/\r\n/g, "\n"),
    )
    .join("\n");
new vm.Script(code);
const html = template.replace(
  "<!-- APP_SCRIPTS -->",
  () =>
    "<script>\n" + code.replace(/<\/script/gi, "<\\/script") + "\n</script>",
);
fs.writeFileSync(path.join(root, "malowanie-po-numerach.html"), html);
console.log("Built portable HTML (" + Buffer.byteLength(html) + " bytes).");
