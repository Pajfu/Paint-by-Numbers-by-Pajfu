// Lineage hints never replace independent image/frame validation or QA.
function validOrderProjectOrigin(o) {
  const name = (v) =>
    typeof v === "string" &&
    v.length > 0 &&
    v.length <= 255 &&
    !/[\\/\x00-\x1f]/.test(v) &&
    ![".", ".."].includes(v);
  return (
    !!o &&
    typeof o === "object" &&
    !Array.isArray(o) &&
    o.version === 1 &&
    name(o.orderId) &&
    name(o.photo) &&
    (o.variant == null || o.variant === "ai") &&
    (o.kind === "published"
      ? /^[a-zA-Z0-9-]{1,160}$/.test(o.publicationId)
      : o.kind === "draft" && /^[a-f0-9]{64}$/.test(o.baseProjectSha256))
  );
}
function copyOrderProjectOrigin(o) {
  if (!validOrderProjectOrigin(o))
    throw Error("Nieprawidłowe pochodzenie projektu zamówienia.");
  return {
    version: 1,
    kind: o.kind,
    orderId: o.orderId,
    photo: o.photo,
    ...(o.variant === "ai" ? { variant: "ai" } : {}),
    ...(o.kind === "draft"
      ? { baseProjectSha256: o.baseProjectSha256 }
      : { publicationId: o.publicationId }),
  };
}
function orderResumeLineageMatches(
  candidate,
  expected,
  exactCurrentFile = false,
) {
  if (!validOrderProjectOrigin(expected) || expected.kind !== "draft")
    return false;
  return (
    exactCurrentFile ||
    (validOrderProjectOrigin(candidate) &&
      candidate.kind === "draft" &&
      candidate.orderId === expected.orderId &&
      candidate.photo === expected.photo &&
      (candidate.variant ?? "source") === (expected.variant ?? "source") &&
      candidate.baseProjectSha256 === expected.baseProjectSha256)
  );
}
function orderResumePolicyMatches(candidate, baseline) {
  return (
    [
      candidate?.minFontPt,
      candidate?.brushMm,
      baseline?.minFontPt,
      baseline?.brushMm,
    ].every(Number.isFinite) &&
    candidate.minFontPt >= Math.max(4.5, baseline.minFontPt) &&
    candidate.brushMm >= Math.max(1, baseline.brushMm)
  );
}
if (typeof module !== "undefined" && module.exports)
  module.exports = {
    validOrderProjectOrigin,
    copyOrderProjectOrigin,
    orderResumeLineageMatches,
    orderResumePolicyMatches,
  };
