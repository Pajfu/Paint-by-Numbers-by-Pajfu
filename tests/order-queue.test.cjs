const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { createOrderFolders } = require("../src/automation/order-folders.js"),
  {
    createOrderQueue,
    orderQueueResources,
    createOrderWorkGate,
  } = require("../src/automation/order-queue.js");
const model = createOrderFolders(["45x55"]),
  queue = createOrderQueue(model);
function row(name) {
  return {
    name,
    source: { sha256: "a".repeat(64), size: 1 },
    settings: {
      size: "45x55",
      orientation: "auto",
      profile: "1024",
      difficulty: 3,
    },
    crop: {
      version: 1,
      sourceSha256: "a".repeat(64),
      size: "45x55",
      orientation: "auto",
      landscape: false,
      sourceWidth: 600,
      sourceHeight: 900,
      view: { x: 0.5, y: 0.5, z: 1 },
      transform: { rot: 0, flipX: false, flipY: false, angle: 0 },
      background: "#ffffff",
      approvedAt: new Date().toISOString(),
    },
    result: null,
    outputsExist: false,
    error: "",
  };
}
function complete(r, status = "generated") {
  r.result = {
    status,
    sourceSha256: r.source.sha256,
    settingsKey: model.settingsKey(r.settings),
    cropKey: model.cropKey(r.crop),
    generatedAt: new Date().toISOString(),
    files: ["wyniki/projekt.pbn"],
  };
  r.outputsExist = true;
}
const folder = (items) => ({ orders: [{ name: "1001", items, error: "" }] });
test("Palette content changes invalidate saved results and prepared queues; missing inventory is blocked before execution", () => {
  const Library = require("../src/app/palette-library.js");
  const colors = [
    { id: "p1", c: [30, 60, 90], on: true },
    { id: "p2", c: [150, 180, 200], on: true },
  ];
  let issue = "";
  const m = createOrderFolders(["45x55"], {
    paletteState: () => ({ issue, fingerprint: Library.fingerprint(colors) }),
  });
  const q = createOrderQueue(m),
    r = row("palette");
  complete(r);
  r.result.paletteFingerprint = Library.fingerprint(colors);
  assert.equal(m.state(r).key, "generated");
  const planned = q.plan(folder([r]))[0];
  colors[0].name = "Only a display name";
  q.assertCurrent(planned);
  assert.equal(m.state(r).key, "generated");
  colors[0].c[0]++;
  assert.equal(m.state(r).key, "stale");
  assert.throws(() => q.assertCurrent(planned));
  r.result.paletteFingerprint = Library.fingerprint(colors);
  colors[0].on = false;
  assert.equal(m.state(r).key, "stale");
  issue = "Missing selected palette";
  const blocked = q.plan(folder([r]))[0];
  assert.equal(blocked.category, "blocked");
  assert(!blocked.eligible);
  assert.equal(blocked.reason, issue);
  assert.throws(() => q.assertCurrent(blocked));
});

test("Parallel queue admits at most two, fills a released slot, isolates errors and reports in input order", async () => {
  const entries = queue.plan(
      folder([row("a"), row("b"), row("bad"), row("d")]),
    ),
    gates = new Map();
  let active = 0,
    max = 0;
  const running = queue.run(entries, {
    concurrency: 2,
    execute: async ({ row: r }) => {
      active++;
      max = Math.max(max, active);
      await new Promise((resolve) => gates.set(r.name, resolve));
      active--;
      if (r.name === "bad") throw Error("bad");
      return { status: "generated" };
    },
  });
  await new Promise(setImmediate);
  assert.deepEqual([...gates.keys()], ["a", "b"]);
  gates.get("b")();
  await new Promise(setImmediate);
  assert(gates.has("bad"));
  gates.get("bad")();
  await new Promise(setImmediate);
  assert(gates.has("d"));
  gates.get("d")();
  gates.get("a")();
  const summary = await running;
  assert.equal(max, 2);
  assert.equal(summary.maxActive, 2);
  assert.equal(summary.generated, 3);
  assert.equal(summary.errors.length, 1);
  assert.equal(summary.remaining, 0);
  assert.deepEqual(
    summary.completed.map((c) => c.entry.row.name),
    ["a", "b", "d"],
  );
  assert(
    summary.totalMs >= 0 && summary.completed.every((c) => c.elapsedMs >= 0),
  );
});

test("Cancel drains both active jobs, preserves a late committed success and never starts the next", async () => {
  let canceled = false;
  const gates = new Map(),
    started = [];
  const running = queue.run(
    queue.plan(folder([row("a"), row("b"), row("c")])),
    {
      concurrency: 2,
      check: () => {
        if (canceled) throw Error("cancel");
      },
      execute: async ({ row: r }) => {
        started.push(r.name);
        await new Promise((resolve) => gates.set(r.name, resolve));
        if (r.name === "b") throw Error("cancel");
        return { status: "generated" };
      },
    },
  );
  await new Promise(setImmediate);
  canceled = true;
  gates.get("b")();
  gates.get("a")();
  const summary = await running;
  assert(summary.cancelled);
  assert.equal(summary.generated, 1);
  assert.equal(summary.errors.length, 0);
  assert.equal(summary.remaining, 2);
  assert.deepEqual(started, ["a", "b"]);
});

test("Memory admission can reduce two slots to one without stranding work", async () => {
  let active = 0,
    max = 0;
  const result = await queue.run(
    queue.plan(folder([row("a"), row("b"), row("c")])),
    {
      concurrency: 2,
      canStart: () => false,
      execute: async () => {
        active++;
        max = Math.max(max, active);
        await new Promise(setImmediate);
        active--;
        return { status: "generated" };
      },
    },
  );
  assert.equal(max, 1);
  assert.equal(result.generated, 3);
});

test("Parallel resource policy preserves the default and bounds CPU/low-memory execution", () => {
  assert.deepEqual(
    orderQueueResources({ hardwareConcurrency: 32, deviceMemory: 8 }),
    { concurrency: 1, fitWorkers: 4 },
  );
  assert.deepEqual(
    orderQueueResources({
      parallel: true,
      hardwareConcurrency: 32,
      deviceMemory: 8,
    }),
    { concurrency: 2, fitWorkers: 4 },
  );
  assert.deepEqual(
    orderQueueResources({
      parallel: true,
      hardwareConcurrency: 8,
      deviceMemory: 8,
    }),
    { concurrency: 2, fitWorkers: 3 },
  );
  for (const settings of [
    { hardwareConcurrency: 2 },
    { hardwareConcurrency: 32, deviceMemory: 4 },
    { hardwareConcurrency: 32, heapRatio: 0.8 },
  ])
    assert.equal(
      orderQueueResources({ parallel: true, ...settings }).concurrency,
      1,
    );
});

test("Shared export gate releases after failure and checks cancellation before waiting work starts", async () => {
  const gate = createOrderWorkGate();
  let release,
    secondRan = false;
  const first = gate(async () => {
    await new Promise((r) => (release = r));
    throw Error("first failed");
  });
  const second = gate(
    () => {
      secondRan = true;
    },
    () => {
      throw Error("cancel");
    },
  );
  const third = gate(() => 42);
  await new Promise(setImmediate);
  release();
  const results = await Promise.allSettled([first, second, third]);
  assert.equal(results[0].status, "rejected");
  assert.equal(results[1].status, "rejected");
  assert.equal(results[2].value, 42);
  assert.equal(secondRan, false);
});
test("Queue defaults select only new approved crops, never prior results or invalid recipes", () => {
  const rows = Array.from({ length: 6 }, (_, i) => row(String(i)));
  complete(rows[1]);
  rows[1].result.approvedAt = new Date().toISOString();
  complete(rows[2], "review");
  complete(rows[3]);
  rows[3].settings.difficulty = 4;
  rows[4].crop = null;
  rows[5].error = "Bad image";
  const entries = queue.plan(folder(rows));
  assert.deepEqual(
    entries.map((e) => e.category),
    ["new", "existing", "review", "stale", "blocked", "blocked"],
  );
  assert.deepEqual(
    entries.map((e) => e.selected),
    [true, false, false, false, false, false],
  );
  assert.deepEqual(
    entries.map((e) => e.eligible),
    [true, true, true, true, false, false],
  );
});
test("Queue runs one photo at a time, retains committed outcomes and continues after errors", async () => {
  const f = folder([row("a"), row("bad"), row("b")]);
  let active = 0,
    max = 0;
  const names = [];
  const summary = await queue.run(queue.plan(f), {
    execute: async ({ row: r }) => {
      active++;
      max = Math.max(max, active);
      names.push(r.name);
      await new Promise(setImmediate);
      active--;
      if (r.name === "bad") throw Error("Injected failure");
      const status = r.name === "b" ? "review" : "generated";
      complete(r, status);
      return { status };
    },
  });
  assert.equal(max, 1);
  assert.deepEqual(names, ["a", "bad", "b"]);
  assert.equal(summary.generated, 1);
  assert.equal(summary.review, 1);
  assert.equal(summary.errors.length, 1);
  assert.equal(summary.remaining, 0);
  assert.deepEqual(
    queue
      .plan(f)
      .filter((e) => e.selected)
      .map((e) => e.row.name),
    ["bad"],
  );
});
test("Cancellation stops current/unstarted work; completed photos are skipped when planning again", async () => {
  const f = folder([row("a"), row("b"), row("c")]);
  let cancelled = false;
  const summary = await queue.run(queue.plan(f), {
    check: () => {
      if (cancelled) throw Error("Cancel");
    },
    execute: async ({ row: r }) => {
      if (r.name === "b") {
        cancelled = true;
        throw Error("Aborted");
      }
      complete(r);
      return { status: "generated" };
    },
  });
  assert(summary.cancelled);
  assert.equal(summary.generated, 1);
  assert.equal(summary.remaining, 2);
  assert.equal(summary.errors.length, 0);
  assert.deepEqual(
    queue
      .plan(f)
      .filter((e) => e.selected)
      .map((e) => e.row.name),
    ["b", "c"],
  );
});
test("A cancellation after publication keeps that success and stops before the next photo", async () => {
  const f = folder([row("a"), row("b")]);
  let cancelled = false;
  const summary = await queue.run(queue.plan(f), {
    check: () => {
      if (cancelled) throw Error("Cancel");
    },
    execute: async ({ row: r }) => {
      complete(r);
      cancelled = true;
      return { status: "generated" };
    },
  });
  assert(summary.cancelled);
  assert.equal(summary.generated, 1);
  assert.equal(summary.remaining, 1);
});
test("Changing a planned recipe rejects that photo without reinterpreting the operator's selection", async () => {
  const f = folder([row("a"), row("b")]),
    entries = queue.plan(f),
    calls = [];
  f.orders[0].items[0].crop.view.z = 2;
  const summary = await queue.run(entries, {
    execute: async ({ row: r }) => {
      calls.push(r.name);
      return { status: "generated" };
    },
  });
  assert.deepEqual(calls, ["b"]);
  assert.equal(summary.errors.length, 1);
  assert.match(summary.errors[0].message, /zmieniła/);
});
