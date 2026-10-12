// Small sharing preview rendered by the same browser from the validated SVGs.
// Keep vector originals locally; no frozen inputs/projects enter the package.
const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright");
const out = path.resolve(__dirname, "outputs/contour-review");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await browser.newPage();
    await p.goto(
      "file:///" + path.join(out, "gallery.html").replaceAll("\\", "/"),
    );
    const files = fs.readdirSync(out).filter((f) => f.endsWith(".svg"));
    let bytes = 0;
    for (const file of files) {
      const encoded = await p.evaluate(
        async ({ file, width, encodedSVG }) => {
          const image = new Image();
          await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(Error("Cannot render " + file));
            image.src = "data:image/svg+xml;base64," + encodedSVG;
          });
          const c = document.createElement("canvas");
          c.width = width;
          c.height = Math.round(
            (width * image.naturalHeight) / image.naturalWidth,
          );
          const ctx = c.getContext("2d");
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(image, 0, 0, c.width, c.height);
          return c.toDataURL("image/png").split(",")[1];
        },
        {
          file,
          width: file.includes("-crop") ? 900 : 1600,
          encodedSVG: fs.readFileSync(path.join(out, file)).toString("base64"),
        },
      );
      const png = Buffer.from(encoded, "base64");
      bytes += png.length;
      fs.writeFileSync(path.join(out, file.replace(/\.svg$/, ".png")), png);
    }
    const html = fs
      .readFileSync(path.join(out, "gallery.html"), "utf8")
      .replaceAll(".svg", ".png")
      .replaceAll("SVG: szablon", "PNG: podgląd")
      .replaceAll("SVG: kolory", "PNG: kolory")
      .replaceAll("pełny SVG", "pełny PNG")
      .replace(
        "<h1>Porównanie konturów</h1>",
        "<h1>Porównanie konturów</h1><p>Wersja do udostępnienia: podglądy PNG z dokładnych SVG. Nie są to pliki do wydruku; oryginalne wektory pozostają w lokalnej galerii.</p>",
      );
    fs.writeFileSync(path.join(out, "gallery-light.html"), html);
    console.log(
      JSON.stringify({
        previews: files.length,
        pngBytes: bytes,
        html: "gallery-light.html",
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
