const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");
const account = (mean = 0, semantic = 0) => ({
  available: true,
  meanPositiveLoss: mean,
  semanticMeanPositiveLoss: semantic,
  limits: { meanLoss: 2.4, semanticMeanLoss: 1.2 },
});
test("Alternative source accounts permit bounded visual tradeoffs and never increase inherited mandatory excess", () => {
  assert(P.sourceAccountAdmissible(account(0.1, 0.1), account(0.3, 0.2)));
  assert(!P.sourceAccountAdmissible(account(), account(2.41, 0)));
  assert(!P.sourceAccountAdmissible(account(), account(0, 1.21)));
  assert(P.sourceAccountAdmissible(account(3, 2), account(3, 2)));
  assert(P.sourceAccountAdmissible(account(3, 2), account(2.9, 1.9)));
  assert(!P.sourceAccountAdmissible(account(3, 2), account(3.01, 2)));
  assert(!P.sourceAccountAdmissible(account(3, 2), account(3, 2.01)));
  for (const bad of [
    null,
    { available: false },
    account(NaN, 0),
    account(-1, 0),
    { ...account(), limits: { meanLoss: -1, semanticMeanLoss: 1.2 } },
    { ...account(), limits: { meanLoss: 3, semanticMeanLoss: 1.2 } },
  ])
    assert(!P.sourceAccountAdmissible(account(), bad));
});
function fixture() {
  const W = 80,
    H = 80,
    data = new Uint8Array(W * H * 4),
    pal = [100, 102, 104, 106, 108].map((v) => ({ c: [v, v, v], on: true }));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v =
        x > 10 && x < 65 && y > 10 && y < 70 ? 100 + 2 * ((x - 11) % 5) : 100;
      data.set([v, v, v, 255], (y * W + x) * 4);
    }
  return {
    W,
    H,
    data,
    options: {
      seed: 42,
      colors: 5,
      palette: pal,
      px: 20,
      minFacetPixels: 0,
      microfieldCleanup: false,
      regionAwareReduction: false,
      fieldBudgetMode: "custom",
      fieldBudgetLimit: 4,
      glyphFootprint: { width: 4, height: 4 },
      glyphFootprints: Array.from({ length: 5 }, () => ({
        width: 3,
        height: 4,
      })),
    },
  };
}
test("Number-aware map reaches real QA despite small positive source delta, while the baseline stays intact", () => {
  const a = fixture(),
    b = fixture(),
    old = P.process(a.data, a.W, a.H, {
      ...a.options,
      numberBudgetTradeoff: false,
    }),
    next = P.process(b.data, b.W, b.H, b.options);
  assert.equal(old.budgetCandidate, undefined);
  assert.equal(next.fieldBudget.numberAware.sourceImproved, false);
  assert(next.fieldBudget.numberAware.sourceDeltaE > 0);
  assert(next.fieldBudget.numberAware.candidateEligible);
  assert(next.budgetCandidate);
  assert(
    P.sourceAccountAdmissible(
      next.stats.sourceBudget,
      next.budgetCandidate.reduced.sourceBudget,
    ),
  );
  assert.deepEqual(old.cm, next.cm);
  assert.deepEqual(old.pal, next.pal);
  assert.equal(
    next.fieldBudget.numberAware.selected,
    false,
    "Eligibility is not a glyph/brush certificate",
  );
});
