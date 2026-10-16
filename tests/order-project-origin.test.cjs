const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  {
    validOrderProjectOrigin,
    copyOrderProjectOrigin,
    orderResumeLineageMatches,
    orderResumePolicyMatches,
  } = require("../src/automation/order-project-origin.js");
const origin = {
  version: 1,
  kind: "draft",
  orderId: "1001",
  photo: "zdjęcie.jpg",
  baseProjectSha256: "a".repeat(64),
};
test("Published project markers and draft lineage are bounded metadata, never arbitrary paths or commands", () => {
  assert(validOrderProjectOrigin(origin));
  assert(
    validOrderProjectOrigin({
      version: 1,
      kind: "published",
      orderId: "1001",
      photo: "zdjęcie.jpg",
      publicationId: "2026-10-16T10-00Z-version",
    }),
  );
  for (const change of [
    (o) => (o.version = 2),
    (o) => (o.kind = "other"),
    (o) => (o.photo = "../image.jpg"),
    (o) => (o.orderId = "a/b"),
    (o) => (o.photo = "a\u0000.jpg"),
    (o) => (o.orderId = "a".repeat(256)),
    (o) => (o.baseProjectSha256 = "bad"),
  ]) {
    const bad = structuredClone(origin);
    change(bad);
    assert(!validOrderProjectOrigin(bad));
    assert.throws(() => copyOrderProjectOrigin(bad));
  }
});
test("Copying a project origin retains only known lineage fields", () => {
  const input = { ...origin, extra: { localPath: "should not be retained" } },
    copied = copyOrderProjectOrigin(input);
  assert.deepEqual(copied, origin);
  assert.notEqual(copied, input);
  copied.photo = "other.jpg";
  assert.equal(input.photo, origin.photo);
});
test("Drafts must match the current published base and exact order/photo, even if canvas/image names are similar", () => {
  assert(orderResumeLineageMatches({ ...origin }, origin));
  for (const change of [
    { baseProjectSha256: "b".repeat(64) },
    { orderId: "1002" },
    { photo: "other.jpg" },
    { kind: "published", publicationId: "version" },
  ])
    assert(!orderResumeLineageMatches({ ...origin, ...change }, origin));
  assert(!orderResumeLineageMatches(null, origin));
});
test("An independently verified exact current PBN can be reopened without a draft marker", () => {
  assert(orderResumeLineageMatches(null, origin, true));
  assert(!orderResumeLineageMatches(null, origin, false));
  assert(!orderResumeLineageMatches(null, { ...origin, version: 99 }, true));
});
test("Resuming cannot reduce the base font/brush checks or bypass the fixed production minimums", () => {
  const base = { minFontPt: 4.5, brushMm: 1 };
  assert(orderResumePolicyMatches(base, base));
  assert(orderResumePolicyMatches({ minFontPt: 6, brushMm: 2 }, base));
  for (const candidate of [
    { minFontPt: 4, brushMm: 1 },
    { minFontPt: 4.5, brushMm: 0.6 },
    { minFontPt: NaN, brushMm: 1 },
    { minFontPt: 4.5, brushMm: Infinity },
  ])
    assert(!orderResumePolicyMatches(candidate, base));
  assert(!orderResumePolicyMatches(base, { minFontPt: 6, brushMm: 1 }));
  assert(
    !orderResumePolicyMatches(
      { minFontPt: 4, brushMm: 0.5 },
      { minFontPt: 4, brushMm: 0.5 },
    ),
  );
});
