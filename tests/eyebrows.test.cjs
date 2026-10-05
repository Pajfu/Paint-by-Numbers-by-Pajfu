const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
test("Uniform dark brows are supported by surrounding skin; uniform skin invents no brows", () => {
  const W = 30,
    H = 20;
  const context = {
    LMI: { lipsI: [] },
    hull: (p) => p,
    fillPoly: (roi, w, h, points) => {
      if (points.length)
        for (let y = 8; y < 11; y++)
          for (let x = 8; x < 22; x++) roi[y * w + x] = 1;
    },
  };
  vm.createContext(context);
  vm.runInContext(
    fs.readFileSync(
      require("node:path").join(__dirname, "../src/detection/evidence.js"),
      "utf8",
    ),
    context,
  );
  for (const dark of [false, true]) {
    const data = new Uint8Array(W * H * 4).fill(200),
      parts = new Uint16Array(W * H);
    if (dark)
      for (let y = 8; y < 11; y++)
        for (let x = 8; x < 22; x++)
          data.fill(40, (y * W + x) * 4, (y * W + x) * 4 + 3);
    context.extraFaceFeatures(() => [0, 0], parts, W, H, data);
    assert.equal(parts.filter((v) => v & 8192).length, dark ? 42 : 0);
  }
});
