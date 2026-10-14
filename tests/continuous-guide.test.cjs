const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  guide = require("../src/engine/contours/continuous-guide.cjs");
// Executable original linear sampler; all interpolation and fitting stays equal.
const source = fs.readFileSync(
    require.resolve("../src/engine/contours/continuous-guide.cjs"),
    "utf8",
  ),
  reference = { exports: {} };
vm.runInNewContext(
  source.replace(
    /\n    let i = 1;[\s\S]*?    const u =/,
    "\n    let i = 1; while (i < arc.length - 1 && arc[i] < t) i++; const u =",
  ),
  { module: reference },
);
test("Binary arc lookup gives exact original open/closed candidates, duplicate knots and physical scales", () => {
  for (const px of [10, 16, 20, 40]) {
    const raw = Array.from({ length: 81 }, (_, i) => [
      (Math.round(i / 3) * 10) / px,
      (Math.round(8 * Math.sin(i / 17)) * 10) / px,
    ]);
    for (const points of [
      raw,
      [...raw, raw[0]],
      ...[129, 513].map((n) =>
        Array.from({ length: n }, (_, i) => [
          (Math.round((i / (n - 1)) * 28) * 10) / px,
          (Math.round(8 * Math.sin((i / (n - 1)) * 4)) * 10) / px,
        ]),
      ),
      [
        [0, 0],
        [0, 0],
        [1, 0],
        [1, 0],
        [2, 0],
      ],
      [
        [0, 0],
        [0, 0],
      ],
    ])
      for (const closed of [false, true])
        for (const options of [
          {},
          { fixedStart: true },
          { cornerAtStart: true },
        ])
          assert.equal(
            JSON.stringify(guide.candidates(points, closed, options)),
            JSON.stringify(
              reference.exports.candidates(points, closed, options),
            ),
          );
  }
});
