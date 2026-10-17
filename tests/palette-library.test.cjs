const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/app/palette-library.js"),
  factory = require("../palettes/picarta.json");
test("palette library keeps factory paint identity and owns its data", () => {
  const l = P.factory(factory.colors);
  assert.equal(l.defaultId, "picarta");
  assert.equal(l.palettes[0].p.length, 117);
  assert.equal(l.palettes[0].p[0].id, factory.colors[0].id);
  assert.deepEqual(l.palettes[0].p[0].sourceRows, factory.colors[0].sourceRows);
  l.palettes[0].p[0].c[0] = 255;
  assert.notEqual(factory.colors[0].c[0], 255);
});
test("default identity survives rename and serializing without LAB cache", () => {
  const l = P.factory(factory.colors);
  l.palettes.push({
    id: "custom",
    n: "Własna",
    p: [{ c: [10, 20, 30], on: true, l: [999] }],
  });
  l.defaultId = "custom";
  l.palettes[1].n = "Nowa nazwa";
  const restored = P.validate(JSON.parse(JSON.stringify(l)));
  assert.equal(restored.defaultId, "custom");
  assert.equal(restored.palettes[1].n, "Nowa nazwa");
  assert(!("l" in restored.palettes[1].p[0]));
});
test("cannot persist empty or disabled default, missing factory, unknown versions", () => {
  for (const mutate of [
    (l) => (l.palettes[0].p = []),
    (l) => l.palettes[0].p.forEach((p) => (p.on = false)),
    (l) => (l.defaultId = "missing"),
    (l) => (l.palettes[0].id = l.defaultId = "other"),
    (l) => (l.version = 2),
  ]) {
    const l = P.factory(factory.colors);
    mutate(l);
    assert.throws(() => P.validate(l));
  }
});
test("ambiguous names, duplicate RGB/paint IDs and invalid RGB are rejected", () => {
  const l = P.factory(factory.colors);
  l.palettes.push({
    ...l.palettes[0],
    id: "copy",
    n: " PICARTA — PALETA GŁÓWNA ",
  });
  assert.throws(() => P.validate(l), /nazwie/);
  assert.throws(
    () => P.colors([{ c: [0, 0, 0] }, { c: [0, 0, 0] }]),
    /więcej niż raz/,
  );
  assert.throws(
    () =>
      P.colors([
        { id: "x", c: [1, 2, 3] },
        { id: "x", c: [3, 2, 1] },
      ]),
    /identyfikator/,
  );
  for (const c of [
    [256, 0, 0],
    [1.5, 0, 0],
    [1, 2],
    ["1", 2, 3],
  ])
    assert.throws(() => P.colors([{ c }]));
});
test("empty custom draft permitted but bounded library and colors enforced", () => {
  const l = P.factory(factory.colors);
  l.palettes.push({ id: "draft", n: "Szkic", p: [] });
  assert.equal(P.validate(l).palettes.length, 2);
  assert.throws(() => P.colors(Array(251).fill({ c: [0, 0, 0] })));
  assert.throws(() => P.name(" "));
  assert.throws(() => P.name("n".repeat(101)));
});
