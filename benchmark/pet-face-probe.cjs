const fs = require("node:fs"),
  path = require("node:path"),
  { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto");
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const cases = [
  {
    id: "group-small",
    file: "../DodatkoweReferencje/ReferencjePicarta/45x65.png",
    size: "45x65",
    land: true,
    min: 7,
  },
  {
    id: "group-large",
    file: "../DodatkoweReferencje/ReferencjePicarta/55x75.jpg",
    size: "55x75",
    land: true,
    min: 8,
  },
  {
    id: "poodle",
    file: "../DodatkoweReferencje/images.jpg",
    size: "45x55",
    land: false,
    max: 0,
  },
  {
    id: "cats",
    file: "../DodatkoweReferencje/ReferencjePicarta/22.jpg",
    size: "45x65",
    land: true,
    max: 0,
  },
  {
    id: "portrait",
    file: "benchmark/images/portraits-01.jpg",
    size: "45x55",
    land: false,
    min: 1,
  },
];
(async () => {
  const b = await chromium.launch({
      channel: process.env.PBN_BROWSER || "msedge",
      headless: true,
    }),
    records = [];
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    for (const c of cases) {
      const seq = await p.evaluate(() => imgSeq);
      await p.locator("#fi").setInputFiles(path.resolve(c.file));
      await p.waitForFunction((n) => !!img && imgSeq > n, seq);
      const r = await p.evaluate(async (c) => {
        $("size").value = c.size;
        $("land").checked = c.land;
        crop = { x: 0.5, y: 0.5, z: 1 };
        dc();
        const cv = wk(1024 / Math.max(...dm(c.size, c.land).slice(0, 2))),
          W = cv.width,
          H = cv.height,
          dat = cv.getContext("2d").getImageData(0, 0, W, H).data,
          t = performance.now();
        const raw = await detectFaceFeatures(
            cv,
            W,
            H,
            dat,
            "cal-" + c.id,
            true,
          ),
          animal = await detectAnimals(cv, W, H, dat, "cal-" + c.id);
        if (!raw) throw Error("Face model unavailable: " + mpFail);
        const priorMask = raw.parts.slice(),
          animalMask = animal?.mask.slice(),
          start = performance.now(),
          det = filterPetFaceFeatures(raw, animal, W, H);
        return {
          rawFaces: raw.faces.length,
          faces: det.faces.length,
          rejected: det.petFaceRejected || 0,
          animals:
            animal?.animals.map((a) => ({
              type: a.type,
              confidence: a.confidence,
            })) || [],
          people: animal?.people?.length || 0,
          totalMs: performance.now() - t,
          filterMs: performance.now() - start,
          rawUnchanged: priorMask.every((v, i) => v === raw.parts[i]),
          animalUnchanged:
            !animal || animalMask.every((v, i) => v === animal.mask[i]),
          features: det.parts.reduce((n, v) => n + !!v, 0),
          rawFeaturePixels: raw.parts.reduce((n, v) => n + !!v, 0),
          same: raw === det,
        };
      }, c);
      assert(r.rawUnchanged && r.animalUnchanged);
      if (c.min !== undefined) assert(r.faces >= c.min, c.id);
      if (c.max !== undefined) assert(r.faces <= c.max, c.id);
      records.push({
        id: c.id,
        inputHash: hash(fs.readFileSync(c.file)),
        ...r,
      });
      console.log(JSON.stringify(records.at(-1)));
    }
    fs.writeFileSync(
      "benchmark/pet-face-results.json",
      JSON.stringify(
        {
          scope:
            "Real MediaPipe meshes and object classes in current app. Five 1024-long-side references. Person-supported boxes are retained, only strongly contained pet conflicts removed. No new inference inside filtering, no gallery. Heuristic calibration, not proof for all mixed human/pet scenes.",
          records,
          htmlHash: hash(fs.readFileSync("malowanie-po-numerach.html")),
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
