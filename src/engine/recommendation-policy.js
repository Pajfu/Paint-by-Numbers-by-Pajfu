function createRecommendationPolicy() {
  function colors(limit = 29) {
    limit = Math.max(18, Math.min(29, Math.floor(limit)));
    return [
      ...new Set(
        [18, 20, 22, 23, 24, 26, 27, 29].map((n) => Math.min(n, limit)),
      ),
    ];
  }
  function choose(candidates, difficulty) {
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5)
      throw Error("Wybierz poziom trudności.");
    const valid = candidates.filter(
      (c) =>
        c.dt === difficulty &&
        c.nc >= 18 &&
        c.nc <= 29 &&
        Number.isFinite(c.meanError) &&
        Number.isFinite(c.detailError) &&
        Number.isFinite(c.coverage),
    );
    if (!valid.length) throw Error("Brak poprawnych kandydatów rekomendacji.");
    const reference = [...valid].sort(
      (a, b) =>
        a.meanError + a.detailError - b.meanError - b.detailError ||
        b.coverage - a.coverage ||
        (b.feat ?? -1) - (a.feat ?? -1) ||
        a.detailError - b.detailError ||
        a.nc - b.nc,
    )[0];
    // Mean LAB-error allowance, not a guarantee of perceptual equivalence.
    // Harder levels allow less extra error; important features get half this allowance.
    const allowance = [1.2, 1, 0.8, 0.6, 0.4][difficulty - 1];
    const eligible = valid.filter(
      (c) =>
        c.meanError <= reference.meanError + allowance &&
        c.detailError <= reference.detailError + allowance / 2 &&
        (reference.feat == null ||
          (c.feat != null && c.feat >= reference.feat - 0.02)) &&
        c.coverage >= reference.coverage - 0.01,
    );
    const target = [18, 20, 23, 26, 29][difficulty - 1];
    const recommended = eligible.sort(
      (a, b) =>
        Math.abs(a.nc - target) - Math.abs(b.nc - target) ||
        a.nc - b.nc ||
        a.meanError - b.meanError,
    )[0];
    return { recommended, reference, allowance, target };
  }
  function orientation(iw, ih, w, h, current) {
    if (![iw, ih, w, h].every((n) => Number.isFinite(n) && n > 0))
      throw Error("Nieprawidłowy rozmiar kadru.");
    const ratio = iw / ih,
      portrait = Math.min(ratio / (w / h), w / h / ratio),
      landscape = Math.min(ratio / (h / w), h / w / ratio);
    return Math.abs(portrait - landscape) < 1e-9
      ? current
      : landscape > portrait;
  }
  return { colors, choose, orientation };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = createRecommendationPolicy();
const RecommendationPolicy = createRecommendationPolicy();
