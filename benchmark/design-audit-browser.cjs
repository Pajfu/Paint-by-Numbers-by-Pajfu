// Read-only experiments on cloned maps; never changes application defaults.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  cp = require("node:child_process");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const html = path.resolve(
  root,
  process.env.PBN_HTML || "malowanie-po-numerach.html",
);
const buildHash = hash(fs.readFileSync(html)),
  commit = cp
    .execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" })
    .trim();
const out = path.join(
  __dirname,
  "outputs",
  process.env.PBN_OUTPUT_TAG || "design-audit",
);
fs.mkdirSync(out, { recursive: true });
const records = [
  ...require("./manifest.json"),
  ...require("./local-pairs.json").records.map((r) => ({
    ...r,
    file: r.input.file,
  })),
  ...(process.env.PBN_USER_INPUT
    ? [{ id: "user-65", file: process.env.PBN_USER_INPUT }]
    : []),
];
const ids = (process.env.PBN_IDS || "user-65,portraits-01,cats-01").split(",");
(async () => {
  const b = await chromium.launch({ channel: "msedge", headless: true });
  const results = [];
  try {
    const p = await b.newPage();
    p.setDefaultTimeout(300000);
    const entry = path.join(out, "runtime.html");
    fs.writeFileSync(
      entry,
      fs
        .readFileSync(html, "utf8")
        .replace(
          "<head>",
          '<head><base href="file:///' + root.replace(/\\/g, "/") + '/">',
        ),
    );
    await p.goto("file:///" + entry.replace(/\\/g, "/"));
    const probeSource = fs.readFileSync(
      path.join(__dirname, "design-audit-probes.js"),
      "utf8",
    );
    await p.addScriptTag({ content: probeSource });
    const candidateSource = fs.readFileSync(
      path.join(root, "src/engine/core.js"),
      "utf8",
    );
    await p.addScriptTag({
      content:
        "globalThis.auditLabelEngine=(" +
        candidateSource.slice(
          0,
          candidateSource.indexOf("const PBN = createPBN();"),
        ) +
        ")();",
    });
    await p.evaluate(() => {
      const run = runEngine;
      runEngine = async (data, W, H, options) => {
        globalThis.auditInput = { data: data.slice(), W, H, options };
        return run(data, W, H, options);
      };
    });
    for (const id of ids) {
      console.log("AUDIT START", id);
      const rec = records.find((r) => r.id === id);
      if (!rec)
        throw new Error("Unknown audit id; user-65 requires PBN_USER_INPUT");
      const file = path.resolve(__dirname, rec.file);
      const seq = await p.evaluate(() => imgSeq);
      await p.locator("#fi").setInputFiles(file);
      await p.waitForFunction((n) => imgSeq > n, seq);
      const result = await p.evaluate(
        async ({ id, finalOnly, baselineOnly, overrides }) => {
          const size = overrides.size || (id === "user-65" ? "65x65" : "45x55");
          $("size").value = size;
          $("production-profile").value = "1024";
          $("production-profile").onchange();
          $("paintability-mode").value = "physical";
          $("nc").value = overrides.colors || (id === "user-65" ? 26 : 30);
          $("dt").value = overrides.detail || 4;
          $("sc").value =
            id === "user-65"
              ? "auto"
              : id.startsWith("cats")
                ? "animals"
                : "people";
          if (overrides.scene) $("sc").value = overrides.scene;
          $("land").checked = overrides.landscape;
          const [w, h] = dm(size, overrides.landscape),
            ratio = img.naturalWidth / img.naturalHeight;
          crop.z = Math.min(1, ratio / (w / h), w / h / ratio);
          if (overrides.zoom) crop.z = Number(overrides.zoom);
          dc();
          const raw = await build(42, outputPx());
          rf(raw);
          const input = auditInput;
          const result = await auditProbes(raw, input, finalOnly, baselineOnly);
          const digest = async (bytes) =>
            Array.from(
              new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
              (b) => b.toString(16).padStart(2, "0"),
            ).join("");
          const priorityHistogram = {};
          for (const code of raw.pri || [])
            priorityHistogram[code] = (priorityHistogram[code] || 0) + 1;
          return {
            id,
            ...result,
            settings: captureInput().controls,
            W: raw.W,
            H: raw.H,
            seed: 42,
            profile: "1024",
            detector: { faces: raw.nf, mode: raw.mode, priorityHistogram },
            preparedRasterHash: await digest(input.data),
            semanticMaskHash: raw.pri ? await digest(raw.pri) : null,
          };
        },
        {
          id,
          finalOnly: process.env.PBN_FINAL_ONLY === "1",
          baselineOnly: process.env.PBN_BASELINE_ONLY === "1",
          overrides: {
            size: process.env.PBN_SIZE,
            colors: process.env.PBN_COLORS,
            detail: process.env.PBN_DETAIL,
            scene: process.env.PBN_SCENE,
            landscape: process.env.PBN_LANDSCAPE === "1",
            zoom: process.env.PBN_ZOOM,
          },
        },
      );
      result.provenance = {
        buildHash,
        inputHash: hash(fs.readFileSync(file)),
        settingsHash: hash(JSON.stringify(result.settings)),
        workspaceHead: commit,
        dirty: !!cp
          .execFileSync("git", ["status", "--porcelain"], {
            cwd: root,
            encoding: "utf8",
          })
          .trim(),
        candidateCoreHash: hash(candidateSource),
        probeHash: hash(probeSource),
      };
      if (process.env.PBN_SAVE_FINAL === "1") {
        const snapshot = await p.evaluate(() => {
          const r = globalThis.auditFinal,
            saved = {};
          for (const key of [
            "W",
            "H",
            "cm",
            "originalCM",
            "sourceRGB",
            "pri",
            "protect",
            "pal",
            "num",
            "numberById",
            "px",
            "brushMm",
            "minFontPt",
            "toleranceMm",
            "repairReferenceCM",
            "repairState",
            "paintabilityMode",
          ])
            if (r[key] !== undefined) saved[key] = r[key];
          return JSON.stringify(saved, (_, v) =>
            ArrayBuffer.isView(v)
              ? { typed: v.constructor.name, data: Array.from(v) }
              : v,
          );
        });
        fs.writeFileSync(path.join(out, id + "-final.json"), snapshot);
      }
      results.push(result);
      fs.writeFileSync(
        path.join(out, "results.json"),
        JSON.stringify(results, null, 2),
      );
      console.log(
        "AUDIT DONE",
        id,
        JSON.stringify(
          result.labels
            ? { ...result.labels, records: undefined }
            : result.final || result.baseline,
        ),
      );
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
