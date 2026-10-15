const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/recommendation-policy.js");
const c = (nc, meanError, detailError = meanError, dt = 3, extra = {}) => ({
  nc,
  dt,
  meanError,
  detailError,
  coverage: 1,
  feat: null,
  ...extra,
});
test("Palette candidates cover small palettes and never exceed 29", () => {
  assert.deepEqual(P.colors(), [6, 9, 12, 15, 18, 21, 24, 27, 29]);
  assert.deepEqual(P.colors(11), [6, 9, 11]);
  assert.deepEqual(P.colors(3), [6]);
  assert(P.colors(100).every((n) => n <= 29));
});
test("Choose the smallest palette close to the visually best candidate", () => {
  const r = P.choose([c(6, 12), c(12, 4.3), c(18, 4), c(29, 3.9)], 3);
  assert.equal(r.recommended.nc, 12);
  assert.equal(r.reference.nc, 29);
});
test("Selected difficulty is fixed and harder levels allow less color loss", () => {
  assert.equal(
    P.choose([c(12, 4.5, 4.3, 1), c(29, 4, 4, 1)], 1).recommended.nc,
    12,
  );
  assert.equal(
    P.choose([c(12, 4.5, 4.3, 5), c(29, 4, 4, 5), c(6, 0, 0, 1)], 5).recommended
      .nc,
    29,
  );
  assert.throws(() => P.choose([c(12, 4)], 0));
});
test("Few colors cannot win by hiding important-detail or label loss", () => {
  assert.equal(P.choose([c(6, 3, 12), c(29, 4, 4)], 3).recommended.nc, 29);
  assert.equal(
    P.choose([c(6, 4, 4, 3, { coverage: 0.8 }), c(29, 4, 4)], 3).recommended.nc,
    29,
  );
  assert.equal(
    P.choose([c(6, 4, 4, 3, { feat: 0.6 }), c(29, 4, 4, 3, { feat: 1 })], 3)
      .recommended.nc,
    29,
  );
});
test("Orientation maximizes retained source, respects ties and is resolution independent", () => {
  assert.equal(P.orientation(1600, 900, 45, 65, false), true);
  assert.equal(P.orientation(900, 1600, 45, 65, true), false);
  assert.equal(
    P.orientation(160, 90, 45, 65, false),
    P.orientation(1600, 900, 45, 65, false),
  );
  assert.equal(P.orientation(100, 100, 45, 65, true), true);
  assert.equal(P.orientation(1600, 900, 45, 45, false), false);
});
test("Provisional label coverage cannot make a visually poor palette the reference", () => {
  assert.equal(
    P.choose([c(6, 12, 12), c(29, 4, 4, 3, { coverage: 0.8 })], 3).recommended
      .nc,
    29,
  );
});
