// Optional network/model regression. No screenshots or private references.
const { chromium } = require("playwright"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const rows = [];
    for (const [id, type] of [
      ["portraits-01", "face"],
      ["glasses-05", "face"],
      ["cats-01", "animal"],
      ["dogs-05", "animal"],
    ]) {
      const previous = await page.evaluate(() => imgSeq);
      await page
        .locator("#fi")
        .setInputFiles("benchmark/images/" + id + ".jpg");
      await page.waitForFunction((n) => !!img && imgSeq > n, previous);
      const result = await page.evaluate(
        async ({ id, type }) => {
          $("sc").value = type === "face" ? "people" : "animals";
          const cv = document.createElement("canvas"),
            scale = Math.min(1, 512 / Math.max(img.width, img.height));
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          const dat = cv
              .getContext("2d")
              .getImageData(0, 0, cv.width, cv.height).data,
            call = (key) =>
              type === "face"
                ? detectFaceFeatures(cv, cv.width, cv.height, dat, key, true)
                : detectAnimals(cv, cv.width, cv.height, dat, key);
          fcache = { k: null };
          acache = { k: null };
          faceInference = null;
          animalInference = null;
          const first = await call(id + "-first");
          if (!first && !(type === "animal" && animalInference))
            throw Error(
              "Model unavailable/no supported detection: " +
                mpFail +
                " " +
                anFail,
            );
          fcache = { k: null };
          acache = { k: null };
          const reused = await call(id + "-reuse");
          fcache = { k: null };
          acache = { k: null };
          faceInference = null;
          animalInference = null;
          const fresh = await call(id + "-fresh");
          const hashable = (v) =>
            JSON.stringify(v, (_key, value) =>
              ArrayBuffer.isView(value) ? Array.from(value) : value,
            );
          const native = type === "face" ? await mpLoad(false) : await anLoad();
          const raw = native.detect(cv),
            lease = orderDetectorPool.acquire(),
            started = performance.now();
          const shared = await lease.get(type === "face" ? "face" : "animal"),
            coldModelMs = performance.now() - started;
          const firstShared = shared.detect(cv);
          lease.release();
          const warmLease = orderDetectorPool.acquire(),
            warmAt = performance.now();
          const warm = await warmLease.get(type === "face" ? "face" : "animal"),
            warmModelMs = performance.now() - warmAt;
          const secondShared = warm.detect(cv);
          warmLease.release();
          if (
            window.previousOrderDetection &&
            hashable(window.previousOrderDetection.result) !==
              window.previousOrderDetection.hash
          )
            throw Error(
              "A subsequent photo mutated another order's raw detection",
            );
          window.previousOrderDetection = {
            result: secondShared,
            hash: hashable(secondShared),
          };
          if (
            hashable(raw) !== hashable(firstShared) ||
            hashable(firstShared) !== hashable(secondShared) ||
            shared !== warm
          )
            throw Error("Shared order model changed raw inference");
          return {
            sharedModelsIdentical: true,
            coldModelMs,
            warmModelMs,
            identical:
              hashable(first) === hashable(reused) &&
              hashable(first) === hashable(fresh),
            objects: first?.faces?.length ?? first?.animals?.length ?? 0,
            mode:
              first?.mode ||
              "successful model inference without supported objects",
            eyebrows: first?.parts
              ? Array.from(first.parts).filter((v) => v & 8192).length
              : null,
          };
        },
        { id, type },
      );
      assert(
        result.identical,
        id + " inference reuse must preserve every mask/landmark/feature",
      );
      rows.push({ id, ...result });
      console.log(JSON.stringify(rows.at(-1)));
    }
    assert(
      rows
        .filter(
          (r) => r.id.startsWith("portraits") || r.id.startsWith("glasses"),
        )
        .some((r) => r.objects > 0),
      "Actual face inference required",
    );
    fs.writeFileSync(
      "benchmark/detection-reuse-live-results.json",
      JSON.stringify(
        {
          htmlHash: crypto
            .createHash("sha256")
            .update(fs.readFileSync("malowanie-po-numerach.html"))
            .digest("hex"),
          scope:
            "Actual CPU models, public photos, complete exact feature/mask comparison with uncached inference; not a detection accuracy certificate",
          rows,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
