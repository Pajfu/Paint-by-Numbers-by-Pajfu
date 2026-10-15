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
  assert.deepEqual(P.colors(), [18, 20, 22, 23, 24, 26, 27, 29]);
  assert.deepEqual(P.colors(21), [18, 20, 21]);
  assert.deepEqual(P.colors(3), [18]);
  assert(P.colors(100).every((n) => n >= 18 && n <= 29));
});
test("Standard prefers about 23 over a smaller palette of similar quality", () => {
  const r = P.choose([c(18, 4.3), c(23, 4.1), c(29, 3.9)], 3);
  assert.equal(r.recommended.nc, 23);
  assert.equal(r.reference.nc, 29);
});
test("Selected difficulty is fixed and harder levels allow less color loss", () => {
  assert.equal(
    P.choose([c(18, 4.5, 4.3, 1), c(29, 4, 4, 1)], 1).recommended.nc,
    18,
  );
  assert.equal(
    P.choose([c(18, 4.5, 4.3, 5), c(29, 4, 4, 5), c(18, 0, 0, 1)], 5)
      .recommended.nc,
    29,
  );
  assert.throws(() => P.choose([c(23, 4)], 0));
});
test("Few colors cannot win by hiding important-detail or label loss", () => {
  assert.equal(P.choose([c(23, 3, 12), c(29, 4, 4)], 3).recommended.nc, 29);
  assert.equal(
    P.choose([c(23, 4, 4, 3, { coverage: 0.8 }), c(29, 4, 4)], 3).recommended
      .nc,
    29,
  );
  assert.equal(
    P.choose([c(23, 4, 4, 3, { feat: 0.6 }), c(29, 4, 4, 3, { feat: 1 })], 3)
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
    P.choose([c(18, 12, 12), c(29, 4, 4, 3, { coverage: 0.8 })], 3).recommended
      .nc,
    29,
  );
});

test("Difficulty targets span 18/20/23/26/29 and ignore out-of-range palettes", () => {
  for (const [index, target] of [18, 20, 23, 26, 29].entries()) {
    const dt = index + 1;
    const r = P.choose(
      [
        ...P.colors().map((n) => c(n, 4, 4, dt)),
        c(6, 0, 0, dt),
        c(38, 0, 0, dt),
      ],
      dt,
    );
    assert.equal(r.recommended.nc, target);
    assert.equal(r.target, target);
  }
});

test("Targets cannot override quality gates or invent unavailable candidates", () => {
  assert.equal(P.choose([c(23, 9), c(29, 4)], 3).recommended.nc, 29);
  assert.equal(P.choose([c(18, 4), c(20, 4)], 3).recommended.nc, 20);
  assert.equal(P.choose([c(22, 4), c(24, 4)], 3).recommended.nc, 22);
});
