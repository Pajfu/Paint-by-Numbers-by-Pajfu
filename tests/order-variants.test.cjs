const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { createOrderFolders } = require("../src/automation/order-folders.js"),
  { createOrderQueue } = require("../src/automation/order-queue.js"),
  recipe = require("../src/automation/ai-recipe.js");
function fixture() {
  const model = createOrderFolders(["45x45"]),
    source = { sha256: "ab".repeat(32), size: 100 },
    settings = {
      size: "45x45",
      orientation: "portrait",
      profile: "1024",
      difficulty: 3,
    };
  const crop = {
    version: 1,
    sourceSha256: source.sha256,
    size: "45x45",
    orientation: "portrait",
    landscape: false,
    sourceWidth: 100,
    sourceHeight: 100,
    view: { x: 0.5, y: 0.5, z: 1 },
    transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
    background: "#ffffff",
    approvedAt: new Date().toISOString(),
  };
  const row = {
    name: "photo.png",
    source,
    settings,
    crop,
    result: null,
    error: "",
    outputsExist: false,
  };
  const order = { name: "test", items: [row] };
  return { model, row, order };
}
test("Final source keys remain identical and source mode changes only scheduling, while AI settings have independent identities", () => {
  const { model, row } = fixture(),
    key = model.settingsKey(row.settings);
  row.settings.sourceMode = "both";
  row.settings.aiModel = recipe.models[1];
  assert.equal(model.settingsKey(row.settings), key);
  const ai = model.variantRow(row, "ai");
  assert.notEqual(model.settingsKey(ai.settings), key);
  assert.equal(model.variantRow(row, "ai"), ai);
  assert.equal(model.sourceRow(ai), row);
  assert.notEqual(
    model.aiIdentity(row),
    model.aiIdentity({
      ...row,
      crop: { ...row.crop, view: { x: 0.4, y: 0.5, z: 1 } },
    }),
  );
});
test("Variant result and approval state cannot overwrite the source result, and queue expands both variants separately", () => {
  const { model, row, order } = fixture();
  row.settings.sourceMode = "both";
  const ai = model.variantRow(row, "ai");
  ai.result = { sentinel: true };
  assert.equal(row.result, null);
  assert.equal(row.aiResult.sentinel, true);
  assert(model.contains(order, ai));
  ai.result = null;
  const queue = createOrderQueue(model),
    entries = queue.plan({ orders: [order] });
  assert.equal(entries.length, 2);
  assert(entries.every((e) => e.selected));
  assert.notEqual(entries[0].key, entries[1].key);
  row.settings.aiQuality = "low";
  assert.doesNotThrow(() => queue.assertCurrent(entries[0]));
  assert.throws(() => queue.assertCurrent(entries[1]));
});
test("Variant options, geometry-dependent recipes and persistent AI artifact paths are validated", () => {
  const { model, row, order } = fixture();
  for (const settings of [
    { sourceMode: "maybe" },
    { aiAttempt: -1 },
    { aiQuality: "ultra" },
    { aiModel: "unknown" },
  ])
    assert.throws(() =>
      model.validateSettings({ ...row.settings, ...settings }),
    );
  const before = model.aiIdentity(row);
  row.settings.difficulty = 5;
  assert.equal(model.aiIdentity(row), before);
  row.settings.aiAttempt = 1;
  assert.notEqual(model.aiIdentity(row), before);
  const p = {
    version: 1,
    recipeHash: "cd".repeat(32),
    sha256: "ef".repeat(32),
    inputSha256: "aa".repeat(32),
    createdAt: new Date().toISOString(),
    path: ".pbn-ai/" + "cd".repeat(32) + "/prepared.png",
    inputPath: ".pbn-ai/" + "cd".repeat(32) + "/input.png",
  };
  assert.doesNotThrow(() => model.validateAIPreparation(p));
  assert.throws(() =>
    model.validateAIPreparation({ ...p, path: "../secret.png" }),
  );
  assert.deepEqual(
    recipe.dimensions(55, 45).map((x) => x % 16),
    [0, 0],
  );
  for (const [w, h] of [
    [45, 45],
    [45, 55],
    [45, 65],
    [55, 75],
    [65, 65],
    [65, 85],
  ])
    for (const [x, y] of [
      [w, h],
      [h, w],
    ]) {
      const d = recipe.dimensions(x, y);
      assert.equal(d[0] / d[1], x / y);
      assert(Math.max(...d) <= 1536);
    }
  assert.throws(() => recipe.options({ model: "unlisted" }));
  assert.doesNotThrow(() =>
    model.validateDocument(
      {
        format: model.format,
        version: 1,
        orderId: order.name,
        items: [
          {
            file: row.name,
            source: row.source,
            settings: row.settings,
            crop: row.crop,
            aiPreparation: p,
          },
        ],
      },
      order.name,
    ),
  );
});
