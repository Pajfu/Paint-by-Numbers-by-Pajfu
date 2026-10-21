const { chromium } = require("playwright"),
  { pathToFileURL } = require("node:url"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict"),
  sharp = require("sharp");
(async () => {
  const browser = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    errors = [],
    out = path.resolve("benchmark/outputs/export-provenance");
  fs.mkdirSync(out, { recursive: true });
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) =>
      d.type() === "confirm" ? d.accept() : d.dismiss(),
    );
    await page.goto(
      pathToFileURL(path.resolve("malowanie-po-numerach.html")).href,
    );
    await page.locator("#fi").setInputFiles({
      name: "origin.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="140"><rect width="160" height="140" fill="#b37b55"/><circle cx="80" cy="70" r="40" fill="#344d63"/></svg>',
      ),
    });
    await page.waitForFunction(() => !!img);
    const first = await page.evaluate(async () => {
      $("sc").value = "none";
      $("dt").value = "3";
      $("nc").value = "6";
      $("production-profile").value = "physical";
      $("production-profile").onchange();
      $("px").value = "10";
      $("smoothing").value = "strong";
      $("free").checked = true;
      $("dpi").value = "72";
      await exclusive(gen);
      if (!R || !productionReady(R, true)) throw Error($("st").textContent);
      const meta = exportAttribution(R),
        project = projectData(),
        svg = svgDocument(R, true),
        parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
      const pixelHash = async (text) => {
        const url = URL.createObjectURL(
          new Blob([text], { type: "image/svg+xml" }),
        );
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 240;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0, 240, 240);
          return [
            ...new Uint8Array(
              await crypto.subtle.digest(
                "SHA-256",
                ctx.getImageData(0, 0, 240, 240).data,
              ),
            ),
          ].join(",");
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      const withOrigin = await pixelHash(svg);
      parsed.querySelector("metadata").remove();
      const withoutOrigin = await pixelHash(
        new XMLSerializer().serializeToString(parsed),
      );
      // Capture the original encoded PNG as well as the actual download.
      const oldAnnotate = pngAttribution,
        oldDownload = dl;
      let before, after;
      pngAttribution = async (blob, ...args) => {
        before = blob;
        return oldAnnotate(blob, ...args);
      };
      dl = (blob) => {
        after = blob;
      };
      try {
        if (!(await writePNG("done", "test")) || !before || !after)
          throw Error("Missing PNG");
        const originalPNG = before,
          exportedPNG = after;
        const legendButton = [
          ...$("export-options").querySelectorAll("button"),
        ].find((b) => b.textContent === "PNG: wzornik kolorów");
        after = null;
        await legendButton.onclick();
        if (!after) throw Error("Missing legend PNG");
        return {
          meta,
          project,
          svg,
          withOrigin,
          withoutOrigin,
          before: [...new Uint8Array(await originalPNG.arrayBuffer())],
          after: [...new Uint8Array(await exportedPNG.arrayBuffer())],
          legend: [...new Uint8Array(await after.arrayBuffer())],
        };
      } finally {
        pngAttribution = oldAnnotate;
        dl = oldDownload;
      }
    });
    assert.equal(
      first.withOrigin,
      first.withoutOrigin,
      "SVG metadata must not change rendered pixels",
    );
    assert.equal(first.meta.software.licenseScope, "software-only");
    assert.equal(
      first.meta.software.version,
      require("../package.json").version,
    );
    assert.equal(first.project.engine, require("../package.json").version);
    assert.equal(first.meta.software.licensor, "Mikołaj Pawełek");
    assert.equal(
      first.project.result.exportOrigin.patternId,
      first.meta.patternId,
    );
    assert.deepEqual(first.project.attribution, first.meta);
    const before = Buffer.from(first.before),
      after = Buffer.from(first.after);
    assert.deepEqual(
      await sharp(before).raw().toBuffer(),
      await sharp(after).raw().toBuffer(),
    );
    assert.equal((await sharp(after).metadata()).density, 72);
    for (const bytes of [after, Buffer.from(first.legend)]) {
      const pngOrigins = [];
      for (let i = 8; i < bytes.length;) {
        const n = bytes.readUInt32BE(i),
          type = bytes.toString("ascii", i + 4, i + 8),
          data = bytes.subarray(i + 8, i + n + 8);
        if (type === "iTXt" && data.toString().startsWith("PBN-Origin\0"))
          pngOrigins.push(JSON.parse(data.subarray(15).toString("utf8")));
        i += n + 12;
      }
      assert.deepEqual(pngOrigins, [first.meta]);
    }
    const lifecycle = await page.evaluate(async (saved) => {
      const id = R.exportOrigin.patternId;
      const field = R.a.fields.find((f) => f.neighbors.size),
        target = [...field.neighbors.keys()][0];
      apply(field.id, R.a.fields[target].color);
      await undo();
      await $("redo").onclick();
      if (R.exportOrigin.patternId !== id)
        throw Error("Editing changed pattern identity");
      await exclusive(() =>
        openProject(new File([JSON.stringify(saved)], "saved.pbn")),
      );
      const restored = exportAttribution(R),
        svg = svgDocument(R, true),
        live = R,
        invalid = structuredClone(saved);
      invalid.result.exportOrigin.patternId = "invalid";
      let rejected = false;
      try {
        await openProject(new File([JSON.stringify(invalid)], "bad.pbn"));
      } catch {
        rejected = true;
      }
      if (!rejected || R !== live)
        throw Error("Invalid identity must not replace the live project");
      await exclusive(gen);
      return { restored, svg, newIdentity: exportAttribution(R) };
    }, first.project);
    assert.deepEqual(lifecycle.restored, first.meta);
    assert.equal(lifecycle.svg, first.svg);
    assert.notEqual(lifecycle.newIdentity.patternId, first.meta.patternId);
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(out, "sample.svg"), first.svg);
    fs.writeFileSync(path.join(out, "sample.png"), after);
    fs.writeFileSync(
      path.resolve("benchmark/export-provenance-results.json"),
      JSON.stringify(
        {
          htmlSha256: require("node:crypto")
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          scope:
            "Synthetic native generation and exports; no photo-quality or speed claim.",
          identicalPNGPixels: true,
          identicalSVGRendering: true,
          DPI: 72,
          sameIdentityAcrossFormats: true,
          editingUndoRedoAndImport: true,
          invalidImportPreservesLiveProject: true,
          regenerationCreatesNewIdentity: true,
        },
        null,
        2,
      ),
    );
    console.log(
      "PASS export provenance: real generation, PNG/SVG pixels unchanged, DPI, shared PBN origin, edit/Undo/Redo/import, invalid import atomicity and new generation identity.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
