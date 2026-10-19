const test = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/app/palette-library.js"),
  factory = require("../palettes/default.json");
test("palette library keeps factory paint identity and owns its data", () => {
  const l = P.factory(factory.colors);
  assert.equal(l.defaultId, "factory-150");
  assert.equal(l.palettes[0].p.length, 150);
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
test("cannot persist empty or disabled default, unknown default or versions", () => {
  for (const mutate of [
    (l) => (l.palettes[0].p = []),
    (l) => l.palettes[0].p.forEach((p) => (p.on = false)),
    (l) => (l.defaultId = "missing"),
    (l) => (l.version = 2),
  ]) {
    const l = P.factory(factory.colors);
    mutate(l);
    assert.throws(() => P.validate(l));
  }
});

test("adding neutral factory preserves an existing local library and its default", () => {
  const old = {
    version: 1,
    defaultId: "local-user-list",
    palettes: [
      {
        id: "local-user-list",
        n: "Moja paleta",
        p: [
          {
            id: "user-paint",
            c: [12, 34, 56],
            on: true,
            name: "Mój kolor",
            code: "A1",
          },
        ],
      },
    ],
  };
  const before = JSON.stringify(old),
    upgraded = P.withFactory(old, factory.colors);
  assert.equal(JSON.stringify(old), before);
  assert.equal(upgraded.defaultId, "local-user-list");
  assert.deepEqual(upgraded.palettes[0], P.validate(old).palettes[0]);
  assert.equal(upgraded.palettes[1].id, "factory-150");
  assert.equal(upgraded.palettes[1].p.length, 150);
  assert.deepEqual(P.withFactory(upgraded, factory.colors), upgraded);
});

test("full local library is retained instead of losing a user palette", () => {
  const old = {
    version: 1,
    defaultId: "user-0",
    palettes: Array.from({ length: 100 }, (_, i) => ({
      id: "user-" + i,
      n: "Paleta " + i,
      p: [{ c: [0, 0, 0], on: true }],
    })),
  };
  assert.deepEqual(P.withFactory(old, factory.colors), P.validate(old));
});
test("ambiguous names, duplicate RGB/paint IDs and invalid RGB are rejected", () => {
  const l = P.factory(factory.colors);
  l.palettes.push({
    ...l.palettes[0],
    id: "copy",
    n: " PALETA PODSTAWOWA — 150 KOLORÓW ",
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
