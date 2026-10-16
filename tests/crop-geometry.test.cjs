const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process"),
  { cropRectangle } = require("../src/app/crop-geometry.js");

test("Shared crop rectangle exactly preserves the released crop, including padding and edge clamps", () => {
  const source = execFileSync("git", ["show", "857f3c1:src/app/setup.js"], {
      encoding: "utf8",
    }).replace(/\r\n/g, "\n"),
    a = source.indexOf("function cr() {") + "function cr() {".length,
    body = source.slice(a, source.indexOf("\n}\nfunction frame", a)),
    previous = new Function("img", "crop", "dm", "$", body);
  for (const [iw, ih] of [
    [554, 554],
    [1024, 600],
    [700, 2000],
    [4096, 2048],
  ])
    for (const [w, h] of [
      [45, 45],
      [45, 55],
      [65, 45],
      [75, 55],
    ])
      for (const z of [0.3, 1, 1.37, 4])
        for (const [x, y] of [
          [0, 0],
          [0.35, 0.7],
          [0.5, 0.5],
          [1, 1],
        ]) {
          const view = { x, y, z };
          assert.deepEqual(
            cropRectangle(iw, ih, w, h, view),
            previous(
              { naturalWidth: iw, naturalHeight: ih },
              view,
              () => [w, h],
              () => ({ value: "", checked: false }),
            ),
          );
        }
});
