const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");

test("Semantic protection checks live part anchors without scanning an entire mask for each non-anchor shade", () => {
  const W = 24,
    H = 24,
    cm = new Uint8Array(W * H),
    pri = new Uint8Array(cm.length),
    pal = [90, 50, 10, 11].map((v) => ({ l: [v, 0, 0] }));
  for (let y = 4; y < 20; y++)
    for (let x = 4; x < 20; x++) {
      cm[y * W + x] = 1;
      pri[y * W + x] = 7;
    }
  for (let y = 9; y < 15; y++)
    for (let x = 9; x < 15; x++) {
      cm[y * W + x] = 2;
      pri[y * W + x] = 15;
    }
  const shade = 11 * W + 11;
  cm[shade] = 3;
  const r = { W, H, cm, pri, pal, px: 20, a: P.facets(cm, W, H, pri) },
    features = P.featureInstances(r),
    source = r.a.id[shade],
    pupil = features[0].parts.find((p) => p.tag === 15),
    old = r.a.id[pupil.seed];
  assert.notEqual(source, old);
  features[0].pixels.some = () => {
    throw Error("Full feature membership scan is redundant");
  };
  assert.equal(P.preservesFeature(r, source, 1, features), true);
  assert.equal(P.preservesFeature(r, old, 1, features), false);
  // Simulate the incremental reducer absorbing the dominant pupil into this
  // shade. The same private feature snapshot now has a different live owner.
  for (let p = 0; p < cm.length; p++)
    if (r.a.id[p] === old) {
      r.a.id[p] = source;
      cm[p] = 3;
    }
  r.a.fields[source].area += r.a.fields[old].area;
  assert.equal(
    P.preservesFeature(r, source, 1, features),
    false,
    "An earlier non-anchor decision cannot be cached after absorption",
  );
});
