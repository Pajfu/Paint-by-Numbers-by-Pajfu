// Exact UI pipeline, including MediaPipe and measured typography.
// node scripts/browser-cli.cjs input.jpg output.svg recipe.json
// node scripts/browser-cli.cjs --batch jobs.json
const fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
async function convert(input, output, recipe = {}, browser) {
  const owned = !browser;
  browser ||= await chromium.launch({
    headless: true,
    channel: process.env.PBN_BROWSER || "msedge",
  });
  const page = await browser.newPage();
  try {
    await page.goto(
      pathToFileURL(path.resolve(__dirname, "../malowanie-po-numerach.html"))
        .href,
    );
    page.on("dialog", (dialog) => dialog.dismiss());
    if (path.extname(input).toLowerCase() === ".pbn") {
      const text = fs.readFileSync(input, "utf8");
      await page.evaluate(
        (text) => openProject(new File([text], "input.pbn")),
        text,
      );
    } else {
      await page.locator("#fi").setInputFiles(path.resolve(input));
      await page.waitForFunction(() => !!img);
      await page.evaluate(async (recipe) => {
        $("dt").value = "3"; // Explicit manual recipe default; UI waits for the user's choice.
        if (recipe.controls?.["production-profile"]) {
          $("production-profile").value = recipe.controls["production-profile"];
          $("production-profile").onchange();
        } else if (recipe.controls?.px !== undefined) {
          $("production-profile").value = "physical";
        }
        for (const [id, value] of Object.entries(recipe.controls || {})) {
          const e = $(id);
          if (!e || !e.matches("input,select") || e.type === "file")
            throw Error("Unknown control: " + id);
          if (e.type === "checkbox") e.checked = !!value;
          else {
            e.value = String(value);
            if (e.value !== String(value)) throw Error("Invalid value: " + id);
          }
        }
        if (recipe.palette) pal = validatePalette(recipe.palette);
        if (recipe.excluded) excl = new Set(recipe.excluded);
        if (recipe.crop) {
          if (!["x", "y", "z"].every((k) => Number.isFinite(recipe.crop[k])))
            throw Error("Invalid crop");
          crop = { ...recipe.crop };
        }
        dc();
        R = null;
        await exclusive(async () => {
          R = await build(+$("seed").value, outputPx());
          await prepareProduction(R);
        });
        if (!R) throw Error($("st").textContent);
      }, recipe);
    }
    const result = await page.evaluate((fill) => {
      if (!R) throw Error("Project does not contain generated fields");
      return {
        attribution: exportAttribution(R),
        svg: svgDocument(R, fill),
        result: resultData(R),
        quality: R.quality,
        labels: R.labels,
      };
    }, recipe.fill !== false);
    fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
    fs.writeFileSync(output, result.svg);
    fs.writeFileSync(
      output + ".json",
      JSON.stringify(
        {
          pipeline: "browser-ui",
          attribution: result.attribution,
          recipe,
          result: result.result,
          quality: result.quality,
          labels: result.labels,
        },
        null,
        2,
      ),
    );
    return result;
  } finally {
    await page.close();
    if (owned) await browser.close();
  }
}
if (require.main === module)
  (async () => {
    const args = process.argv.slice(2);
    if (args[0] === "--batch") {
      const browser = await chromium.launch({
        headless: true,
        channel: process.env.PBN_BROWSER || "msedge",
      });
      try {
        for (const job of JSON.parse(fs.readFileSync(args[1], "utf8")))
          await convert(job.input, job.output, job.settings || {}, browser);
      } finally {
        await browser.close();
      }
    } else {
      if (args.length < 2)
        throw Error(
          "Usage: node scripts/browser-cli.cjs input.jpg output.svg [recipe.json]",
        );
      const r = await convert(
        args[0],
        args[1],
        args[2] ? JSON.parse(fs.readFileSync(args[2], "utf8")) : {},
      );
      console.log(JSON.stringify(r.quality));
    }
  })().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { convert };
