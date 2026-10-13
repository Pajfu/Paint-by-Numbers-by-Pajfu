const { chromium } = require("playwright"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  try {
    const p = await b.newPage();
    await p.goto(
      "file:///" +
        path.resolve("malowanie-po-numerach.html").replaceAll("\\", "/"),
    );
    const result = await p.evaluate(() => {
      const W = 80,
        H = 50,
        shared = 20 * W + 32,
        faces = [
          {
            box: { x: 5, y: 5, w: 30, h: 35 },
            contour: [
              { x: 5, y: 5 },
              { x: 35, y: 5 },
              { x: 35, y: 40 },
              { x: 5, y: 40 },
            ],
            featurePixels: Int32Array.of(shared),
            featureBits: Uint16Array.of(1),
          },
          {
            box: { x: 30, y: 5, w: 30, h: 35 },
            contour: [
              { x: 30, y: 5 },
              { x: 60, y: 5 },
              { x: 60, y: 40 },
              { x: 30, y: 40 },
            ],
            featurePixels: Int32Array.of(shared),
            featureBits: Uint16Array.of(2),
          },
        ],
        parts = new Uint16Array(W * H),
        faceMask = new Uint8Array(W * H);
      parts[shared] = 3;
      for (const f of faces) fillPoly(faceMask, W, H, f.contour, 1);
      const raw = { faces, parts, faceMask, mode: "model" },
        animal = {
          animals: [
            {
              type: "dog",
              confidence: 0.7,
              bbox: { x: 0, y: 0, w: 40, h: 50 },
            },
          ],
          people: [],
        },
        filtered = filterPetFaceFeatures(raw, animal, W, H);
      return {
        rejected: filtered.petFaceRejected,
        faces: filtered.faces.length,
        shared: filtered.parts[shared],
        original: raw.parts[shared],
        keptMask: filtered.faceMask[20 * W + 50],
        removedMask: filtered.faceMask[20 * W + 10],
        cachedUnchanged:
          raw.faces.length === 2 && raw.faceMask[20 * W + 10] === 1,
        noConflictSame:
          filterPetFaceFeatures(
            raw,
            { ...animal, people: [{ x: 0, y: 0, w: 80, h: 50 }] },
            W,
            H,
          ) === raw,
      };
    });
    assert.deepEqual(result, {
      rejected: 1,
      faces: 1,
      shared: 2,
      original: 3,
      keptMask: 1,
      removedMask: 0,
      cachedUnchanged: true,
      noConflictSame: true,
    });
    const legacy = await p.evaluate(() => {
      const W = 80,
        H = 50,
        boxes = [
          { x: 5, y: 5, w: 30, h: 35 },
          { x: 30, y: 5, w: 30, h: 35 },
        ],
        mask = new Uint8Array(W * H);
      for (const f of boxes)
        ell(mask, W, H, f.x + f.w / 2, f.y + f.h / 2, f.w * 0.7, f.h * 0.8, 1);
      const animal = {
          animals: [
            {
              type: "dog",
              confidence: 0.7,
              bbox: { x: 0, y: 0, w: 40, h: 50 },
            },
          ],
          people: [],
        },
        filtered = filterLegacyPetFaces(mask, boxes, animal, W, H),
        kept = boxes[1];
      const support = new Uint8Array(W * H);
      ell(
        support,
        W,
        H,
        kept.x + kept.w / 2,
        kept.y + kept.h / 2,
        kept.w * 0.7,
        kept.h * 0.8,
        1,
      );
      return {
        rejected: filtered.rejected,
        kept: filtered.boxes.length,
        keptPixels: support.every((v, i) => !v || filtered.mask[i] === mask[i]),
        sharedPixel: filtered.mask[20 * W + 32],
        removedPixel: filtered.mask[20 * W + 10],
        original: mask[20 * W + 10],
        forced:
          filterLegacyPetFaces(mask, boxes, animal, W, H, true).mask === mask,
        supported:
          filterLegacyPetFaces(
            mask,
            boxes,
            { ...animal, people: [{ x: 0, y: 0, w: 80, h: 50 }] },
            W,
            H,
          ).boxes === boxes,
        weak:
          filterLegacyPetFaces(
            mask,
            boxes,
            { animals: [{ ...animal.animals[0], confidence: 0.4 }] },
            W,
            H,
          ).mask === mask,
        partial:
          filterLegacyPetFaces(
            mask,
            boxes,
            {
              animals: [
                { ...animal.animals[0], bbox: { x: 0, y: 0, w: 20, h: 50 } },
              ],
            },
            W,
            H,
          ).mask === mask,
      };
    });
    assert.deepEqual(legacy, {
      rejected: 1,
      kept: 1,
      keptPixels: true,
      sharedPixel: 1,
      removedPixel: 0,
      original: 1,
      forced: true,
      supported: true,
      weak: true,
      partial: true,
    });
    console.log(
      "PASS modern/legacy pet conflict policy: accepted overlap retained, forced people/person support, weak/partial evidence and untouched cache.",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
