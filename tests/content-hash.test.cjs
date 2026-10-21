const test = require("node:test"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  hash = require("../src/app/content-hash.js"),
  P = require("../src/app/palette-library.js");
test("Recipe SHA-256 matches native SHA-256 for UTF-8 and block boundaries", () => {
  for (const s of [
    "",
    "abc",
    "Zażółć gęślą jaźń 🎨",
    ...[1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 10000].map((n) =>
      "a".repeat(n),
    ),
  ])
    assert.equal(hash(s), crypto.createHash("sha256").update(s).digest("hex"));
});
test("Palette fingerprint tracks effective paints but ignores display-only rename", () => {
  const p = [
    { id: "a", c: [1, 2, 3], on: true, name: "A" },
    { id: "b", c: [4, 5, 6], on: false },
  ];
  const base = P.fingerprint(p);
  p[0].name = "Renamed";
  assert.equal(P.fingerprint(p), base);
  p[1].on = true;
  assert.notEqual(P.fingerprint(p), base);
  p[1].on = false;
  p[0].c[0]++;
  assert.notEqual(P.fingerprint(p), base);
});
