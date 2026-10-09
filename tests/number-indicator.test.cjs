const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
test("Only standalone 6 and 9 have indicators, contained in measured bounds", () => {
  for (const text of ["6", "9"]) {
    const m = P.labelIndicator(text, 10, 90),
      size = P.labelMetrics(text, 10, () => ({ width: 5.6, height: 10 }), 90);
    assert.ok(m.y > 5);
    assert.ok(m.y + m.height <= size.height / 2);
    assert.ok(m.width < size.width);
  }
  for (const text of ["1", "8", "16", "19", "26", "29", "69"])
    assert.equal(P.labelIndicator(text, 10), null);
});
test("Upright digits fit without reserving unnecessary indicator space", () => {
  const cm = new Uint8Array(100),
    a = P.facets(cm, 10, 10);
  a.W = 10;
  const g = {
      paths: [
        [
          [
            [3.5, 3.5],
            [7.5, 3.5],
            [7.5, 7.5],
            [3.5, 7.5],
          ],
        ],
      ],
    },
    measure = (t, f) => ({ width: f * 0.56, height: f });
  const check = (n) =>
    P.labels(
      a,
      g,
      cm,
      { 0: n },
      20,
      measure,
      { 0: { x: 5.5, y: 5.5 } },
      4.5,
    )[0];
  assert.ok(!check(8).unresolved);
  assert.ok(!check(6).unresolved);
  assert.equal(check(6).angle, 0);
  assert.ok(!check(9).unresolved);
  for (const angle of [0, 360, -360])
    assert.equal(P.labelIndicator("6", 10, angle), null);
  for (const angle of [30, 90, 180, -45])
    assert.ok(P.labelIndicator("9", 10, angle));
});
test("SVG rotates marker and digit as one group", () => {
  const s = P.numberLabelSVG(
    { text: "9", x: 12, y: 14, font: 10, angle: 90 },
    "#222",
  );
  assert.ok(s.includes("translate(12 14) rotate(90)"));
  assert.ok(s.includes("data-number-indicator"));
  assert.ok(
    !P.numberLabelSVG({ text: "19", x: 0, y: 0, font: 10 }, "#222").includes(
      "<rect",
    ),
  );
});
