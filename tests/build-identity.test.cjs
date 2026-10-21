const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { digest, contourRevision } = require("../scripts/build-identity.cjs");
test("Build identities are deterministic, line-ending independent, and change with content", () => {
  assert.equal(digest("a\r\nb"), digest("a\nb"));
  assert.notEqual(digest("a"), digest("b"));
  assert.match(digest("a"), /^[a-f0-9]{64}$/);
});
test("Contour candidate compatibility changes with validators or fitting", () => {
  assert.notEqual(
    contourRevision("fit1", "guard1"),
    contourRevision("fit2", "guard1"),
  );
  assert.notEqual(
    contourRevision("fit1", "guard1"),
    contourRevision("fit1", "guard2"),
  );
});
