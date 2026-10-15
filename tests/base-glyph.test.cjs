const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/engine/core.js");

function fixture(scale = 1, gap = 1.5) {
  const W = 100 * scale,
    H = W,
    pal = [50, 50.2, 50 + gap].map((L) => ({ l: [L, 0, 0] })),
    cm = new Uint8Array(W * H).fill(2),
    sourceLabs = new Float32Array(W * H * 3);
  for (let y = 10 * scale; y < 80 * scale; y++)
    for (let x = 49 * scale; x < 50 * scale; x++) cm[y * W + x] = 0;
  for (let y = 44 * scale; y < 46 * scale; y++)
    for (let x = 50 * scale; x < 51 * scale; x++) cm[y * W + x] = 1;
  for (let p = 0; p < cm.length; p++) sourceLabs.set(pal[cm[p]].l, p * 3);
  return {
    W,
    H,
    cm,
    pal,
    seed: 44 * scale * W + 50 * scale,
    opts: {
      px: 20 * scale,
      minFacetPixels: 3 * scale * scale,
      maxFacets: 100000,
      glyphFootprint: { width: 4 * scale, height: 4 * scale },
      sourceLabs,
      originalCM: cm.slice(),
    },
  };
}
function run(f, extra = {}) {
  return P.reduce(f.cm, f.W, f.H, f.pal, { ...f.opts, ...extra });
}

test("Base smallest-first reducer prefers a proven numberable union over a slightly closer thin recipient", () => {
  for (const scale of [1, 2, 4]) {
    const old = fixture(scale),
      current = fixture(scale);
    run(old, { baseGlyphPriority: false });
    run(current);
    assert.equal(old.cm[old.seed], 0);
    assert.equal(current.cm[current.seed], 2);
    assert.equal(P.facets(current.cm, current.W, current.H).n, 2);
  }
});
test("Numberability preference is bounded by source boundary cost and never treats an unknown box as a blocker", () => {
  const strong = fixture(1, 12);
  run(strong);
  assert.equal(strong.cm[strong.seed], 0);
  const unknown = fixture();
  run(unknown, { glyphFootprint: { width: 1024, height: 1024 } });
  assert.equal(unknown.cm[unknown.seed], 0);
});
test("Base glyph preference cannot override whole-component manual or measured-feature protection", () => {
  const source = fixture(),
    recipient = fixture();
  for (const [f, pixel] of [
    [source, source.seed],
    [recipient, 0],
  ]) {
    const protect = new Uint8Array(f.cm.length);
    protect[pixel] = 1;
    run(f, { protect });
  }
  assert.equal(source.cm[source.seed], 1);
  assert.deepEqual(source.cm, source.opts.originalCM);
  assert.equal(recipient.cm[recipient.seed], 0);
  for (let p = 0; p < recipient.cm.length; p++)
    if (recipient.opts.originalCM[p] === 2) assert.equal(recipient.cm[p], 2);
  const semantic = fixture();
  semantic.pal[1].l[0] = 46;
  const fg = [
    semantic.seed,
    semantic.seed + 1,
    semantic.seed + semantic.W,
    semantic.seed + semantic.W + 1,
  ];
  for (const p of fg) {
    semantic.cm[p] = 1;
    semantic.opts.sourceLabs.set(semantic.pal[1].l, p * 3);
  }
  semantic.opts.originalCM = semantic.cm.slice();
  semantic.opts.minFacetPixels = 5;
  run(semantic, {
    semanticEvidence: {
      features: [
        { foreground: fg, background: [0, 1, 2, 3], sourceContrast: -30 },
      ],
    },
  });
  assert.equal(semantic.cm[semantic.seed], 1);
  assert.deepEqual(
    P.semanticContrastFailures(
      {
        features: [
          { foreground: fg, background: [0, 1, 2, 3], sourceContrast: -30 },
        ],
      },
      semantic.cm,
      semantic.pal,
    ),
    [],
  );
});
