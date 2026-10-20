const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  { createOrderFolders } = require("../src/automation/order-folders.js");
const {
  writeOrderResult,
  reserveOrderOutputVersion,
} = require("../src/automation/order-output.js");
const { createOrderReview } = require("../src/automation/order-review.js");
const { createOrderEditPublisher } = require("../src/automation/order-edit.js");
const model = createOrderFolders([
  "45x45",
  "45x55",
  "45x65",
  "55x75",
  "65x65",
  "65x85",
]);
// Real temporary files through the browser's small file-handle interface.
// Native handle/stream behavior is additionally exercised by orders-browser.
class Directory {
  constructor(location) {
    this.location = location;
    this.name = path.basename(location);
    this.kind = "directory";
  }
  async *entries() {
    for (const e of await fs.readdir(this.location, { withFileTypes: true }))
      if (!e.isSymbolicLink())
        yield [
          e.name,
          e.isDirectory()
            ? new Directory(path.join(this.location, e.name))
            : new FileHandle(path.join(this.location, e.name)),
        ];
  }
  async getFileHandle(name, options = {}) {
    const location = path.join(this.location, name);
    try {
      await fs.stat(location);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      if (!options.create)
        throw new DOMException("Missing file", "NotFoundError");
      await fs.writeFile(location, "", { flag: "ax" });
    }
    return new FileHandle(location);
  }
  async getDirectoryHandle(name, options = {}) {
    const location = path.join(this.location, name);
    if (options.create) await fs.mkdir(location, { recursive: true });
    try {
      if (!(await fs.stat(location)).isDirectory())
        throw Error("Not a directory");
    } catch (e) {
      if (e.code === "ENOENT")
        throw new DOMException("Missing folder", "NotFoundError");
      throw e;
    }
    return new Directory(location);
  }
}
class FileHandle {
  constructor(location) {
    this.location = location;
    this.name = path.basename(location);
    this.kind = "file";
  }
  async getFile() {
    return new File([await fs.readFile(this.location)], this.name);
  }
  async createWritable() {
    let bytes;
    return {
      write: async (data) => {
        bytes = data;
      },
      close: async () => {
        await fs.writeFile(
          this.location,
          bytes?.arrayBuffer ? Buffer.from(await bytes.arrayBuffer()) : bytes,
        );
      },
      abort: async () => {},
    };
  }
}
async function fixture() {
  const out = path.resolve("benchmark/outputs/order-folders-tests");
  await fs.mkdir(out, { recursive: true });
  const root = await fs.mkdtemp(path.join(out, "case-"));
  for (const name of ["100", "101"]) {
    await fs.mkdir(path.join(root, name));
    await fs.writeFile(
      path.join(root, name, "zdjęcie.jpg"),
      "original-" + name,
    );
  }
  return new Directory(root);
}
async function store(order, document) {
  await fs.writeFile(
    path.join(order.handle.location, model.metadataName),
    JSON.stringify(document),
  );
}

test("Partial preparation save keeps an unreadable sibling's disk record and unsaved draft", async () => {
  const root = await fixture(),
    dir = path.join(root.location, "100");
  await fs.writeFile(path.join(dir, "broken.jpg"), "broken-image-bytes");
  const order = (await model.scan(root)).orders[0],
    healthy = order.items.find((r) => r.name === "zdjęcie.jpg"),
    broken = order.items.find((r) => r.name === "broken.jpg");
  await model.save(order);
  const savedBroken = structuredClone(
    order.document.items.find((r) => r.file === broken.name),
  );
  broken.error = "Cannot decode";
  broken.settings.difficulty = 5;
  healthy.settings.size = "55x75";
  await assert.rejects(model.save(order), /nieczytelnym/);
  await model.save(order, { onlyRow: healthy });
  assert.equal(model.rowNeedsSave(order, healthy), false);
  assert.equal(model.rowNeedsSave(order, broken), true);
  assert.equal(order.dirty, true);
  assert.equal(broken.settings.difficulty, 5);
  const reopened = (await model.scan(root)).orders[0];
  assert.equal(
    reopened.items.find((r) => r.name === healthy.name).settings.size,
    "55x75",
  );
  assert.deepEqual(
    reopened.document.items.find((r) => r.file === broken.name),
    savedBroken,
  );
  assert.equal(
    await fs.readFile(path.join(dir, "broken.jpg"), "utf8"),
    "broken-image-bytes",
  );
});

test("Dirty detection ignores a new unusable image but retains real edits and detects reversions", async () => {
  const root = await fixture(),
    order = (await model.scan(root)).orders[0],
    row = order.items[0];
  row.error = "Cannot decode";
  assert.equal(model.rowNeedsSave(order, row), false);
  row.settings.size = "45x55";
  assert.equal(model.rowNeedsSave(order, row), true);
  row.error = null;
  await model.save(order);
  row.settings.difficulty = 5;
  assert.equal(model.rowNeedsSave(order, row), true);
  row.settings.difficulty = 3;
  assert.equal(model.rowNeedsSave(order, row), false);
  await fs.writeFile(row.fileHandle.location, "replacement");
  const replacementOrder = (await model.scan(root)).orders[0];
  assert.equal(
    model.rowNeedsSave(replacementOrder, replacementOrder.items[0]),
    true,
  );
});
test("Order folders preserve independent settings and source bytes across a fresh scan", async () => {
  const root = await fixture();
  await fs.writeFile(path.join(root.location, "loose.png"), "ignored");
  await fs.mkdir(path.join(root.location, "100", "wyniki"));
  await fs.writeFile(
    path.join(root.location, "100", "wyniki", "ukończony.png"),
    "old-output",
  );
  const first = await model.scan(root);
  assert.equal(first.rootFiles, 1);
  assert.equal(first.orders.length, 2);
  assert.equal(first.orders[0].items.length, 1);
  first.orders[0].items[0].settings = {
    size: "55x75",
    orientation: "landscape",
    profile: "2000",
    difficulty: 5,
  };
  first.orders[1].items[0].settings.size = "45x55";
  for (const order of first.orders) await model.save(order);
  const reopened = await model.scan(new Directory(root.location));
  assert.deepEqual(
    reopened.orders.map((o) => o.items[0].settings.size),
    ["55x75", "45x55"],
  );
  assert.equal(reopened.orders[0].items[0].settings.difficulty, 5);
  assert(reopened.orders.every((o) => !o.dirty));
  assert.equal(
    await fs.readFile(path.join(root.location, "100", "zdjęcie.jpg"), "utf8"),
    "original-100",
  );
  assert.equal(
    await fs.readFile(
      path.join(root.location, "100", "wyniki", "ukończony.png"),
      "utf8",
    ),
    "old-output",
  );
});
test("Per-photo palette choice survives saving without changing crop, siblings or legacy default keys", async () => {
  const root = await fixture(),
    folder = await model.scan(root),
    order = folder.orders[0],
    row = order.items[0],
    oldKey = model.settingsKey(row.settings);
  assert.equal(oldKey, JSON.stringify([null, "auto", "1024", 3]));
  assert.equal(model.settingsKey({ ...row.settings, paletteId: null }), oldKey);
  const crop = (row.crop = { approved: "unchanged" });
  model.updateSettings(row, "paletteId", "test-palette");
  assert.strictEqual(row.crop, crop);
  row.crop = null;
  assert.notEqual(model.settingsKey(row.settings), oldKey);
  for (const invalid of ["", 5, {}, "x".repeat(201)])
    assert.throws(() => model.updateSettings(row, "paletteId", invalid));
  assert.equal(row.settings.paletteId, "test-palette");
  await model.save(order);
  const fresh = await model.scan(root);
  assert.equal(fresh.orders[0].items[0].settings.paletteId, "test-palette");
  assert.equal(fresh.orders[1].items[0].settings.paletteId, undefined);
  model.updateSettings(row, "paletteId", null);
  assert.equal(model.settingsKey(row.settings), oldKey);
  assert.equal(model.rowNeedsSave(order, row), true);
});

test("Completion indicators require the same source/settings and existing result files; they are not QA", async () => {
  const root = await fixture(),
    scanned = await model.scan(root),
    order = scanned.orders[0],
    row = order.items[0];
  row.settings.size = "45x55";
  await model.save(order);
  await fs.mkdir(path.join(order.handle.location, "wyniki"));
  await fs.writeFile(
    path.join(order.handle.location, "wyniki", "projekt.pbn"),
    "saved-project-marker",
  );
  const doc = structuredClone(order.document);
  doc.items[0].result = {
    sourceSha256: row.source.sha256,
    settingsKey: model.settingsKey(row.settings),
    generatedAt: new Date().toISOString(),
    files: ["wyniki/projekt.pbn"],
  };
  await store(order, doc);
  let current = (await model.scan(root)).orders[0].items[0];
  assert.equal(model.state(current).key, "generated");
  doc.items[0].result.approvedAt = new Date().toISOString();
  await store(order, doc);
  current = (await model.scan(root)).orders[0].items[0];
  assert.equal(model.state(current).key, "approved");
  model.updateSettings(current, "paletteId", "different-palette");
  assert.equal(model.state(current).key, "stale");
  model.updateSettings(current, "paletteId", null);
  assert.equal(model.state(current).key, "approved");
  current.settings.difficulty = 4;
  assert.equal(model.state(current).key, "stale");
  await fs.writeFile(
    path.join(order.handle.location, "zdjęcie.jpg"),
    "changed-image",
  );
  assert.equal(
    model.state((await model.scan(root)).orders[0].items[0]).key,
    "stale",
  );
  await fs.writeFile(
    path.join(order.handle.location, "zdjęcie.jpg"),
    "original-100",
  );
  await fs.unlink(path.join(order.handle.location, "wyniki", "projekt.pbn"));
  assert.equal(
    model.state((await model.scan(root)).orders[0].items[0]).key,
    "review",
  );
});
test("Malformed/unknown metadata stays untouched and does not prevent preparing other orders", async () => {
  for (const text of [
    "{bad-json",
    JSON.stringify({
      format: model.format,
      version: 99,
      orderId: "100",
      items: [],
    }),
  ]) {
    const root = await fixture(),
      file = path.join(root.location, "100", model.metadataName);
    await fs.writeFile(file, text);
    const result = await model.scan(root);
    assert(result.orders[0].error);
    assert.equal(result.orders[0].dirty, false);
    await assert.rejects(model.save(result.orders[0]));
    result.orders[1].items[0].settings.size = "45x65";
    await model.save(result.orders[1]);
    assert.equal(await fs.readFile(file, "utf8"), text);
  }
});
test("Unsafe result paths, duplicate photos and invalid settings cannot become saved completion", () => {
  const item = {
      file: "photo.jpg",
      source: { sha256: "a".repeat(64), size: 3 },
      settings: model.defaults(),
    },
    doc = { format: model.format, version: 1, orderId: "100", items: [item] };
  for (const file of [
    "../other/projekt.pbn",
    "/outside/a.pbn",
    "C:/outside/a.pbn",
    "wyniki/../a.pbn",
    "wyniki\\a.pbn",
  ])
    assert.throws(() =>
      model.validateDocument(
        {
          ...doc,
          items: [
            {
              ...item,
              result: {
                sourceSha256: "a".repeat(64),
                settingsKey: "x",
                generatedAt: new Date().toISOString(),
                files: [file],
              },
            },
          ],
        },
        "100",
      ),
    );
  assert.throws(() =>
    model.validateDocument({ ...doc, items: [item, item] }, "100"),
  );
  assert.throws(() =>
    model.validateSettings({ ...item.settings, difficulty: 0 }),
  );
  assert.throws(() =>
    model.validateSettings({ ...item.settings, size: "1x1" }),
  );
});
test("A second session or a changed source blocks stale writes without overwriting disk data", async () => {
  const root = await fixture(),
    order = (await model.scan(root)).orders[0];
  await model.save(order);
  const second = (await model.scan(root)).orders[0];
  order.items[0].settings.size = "55x75";
  await model.save(order);
  const text = await fs.readFile(
    path.join(order.handle.location, model.metadataName),
    "utf8",
  );
  await assert.rejects(model.save(second), /zmieniły się/);
  assert.equal(
    await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    ),
    text,
  );
  await fs.writeFile(
    path.join(order.handle.location, "zdjęcie.jpg"),
    "new-source",
  );
  await assert.rejects(model.save(order), /zmieniło się/);
  assert.equal(
    await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    ),
    text,
  );
});
test("Missing photos keep their recorded data when another photo is added and saved", async () => {
  const root = await fixture(),
    order = (await model.scan(root)).orders[0];
  order.items[0].settings.size = "45x65";
  await model.save(order);
  await fs.unlink(path.join(order.handle.location, "zdjęcie.jpg"));
  await fs.writeFile(path.join(order.handle.location, "new.png"), "new");
  const current = (await model.scan(root)).orders[0];
  assert.deepEqual(current.missing, ["zdjęcie.jpg"]);
  await model.save(current);
  assert.equal(current.document.items.length, 2);
  assert.equal(
    current.document.items.find((i) => i.file === "zdjęcie.jpg").settings.size,
    "45x65",
  );
});
test("Canceled scanning writes nothing and stream failure preserves the last settings", async () => {
  const root = await fixture();
  let checks = 0;
  await assert.rejects(
    model.scan(root, {
      check: () => {
        if (++checks > 2) throw new DOMException("Canceled", "AbortError");
      },
    }),
  );
  assert(
    !(await fs.readdir(path.join(root.location, "100"))).includes(
      model.metadataName,
    ),
  );
  const order = (await model.scan(root)).orders[0];
  await model.save(order);
  const file = path.join(order.handle.location, model.metadataName),
    previous = await fs.readFile(file, "utf8"),
    original = order.handle.getFileHandle.bind(order.handle);
  order.items[0].settings.size = "55x75";
  order.dirty = true;
  order.handle.getFileHandle = async (...args) => {
    const handle = await original(...args);
    handle.createWritable = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
    return handle;
  };
  await assert.rejects(model.save(order));
  assert.equal(await fs.readFile(file, "utf8"), previous);
  assert.equal(order.dirty, true);
});

function approvedCrop(row) {
  return {
    version: 1,
    sourceSha256: row.source.sha256,
    size: row.settings.size,
    orientation: row.settings.orientation,
    landscape: false,
    sourceWidth: 300,
    sourceHeight: 500,
    view: { x: 0.3, y: 0.6, z: 1.7 },
    transform: { rot: 2, flipX: true, flipY: false, angle: -3.5 },
    background: "#abcdef",
    approvedAt: new Date().toISOString(),
  };
}
async function outputFixture() {
  const root = await fixture(),
    order = (await model.scan(root)).orders[0],
    row = order.items[0];
  row.settings.size = "45x55";
  row.crop = approvedCrop(row);
  await model.save(order);
  return { root, order, row };
}
async function fakeOutput(input, emit, status = "generated") {
  // Storage transaction tests; native browser tests use the actual generator.
  const names = [
    "projekt.pbn",
    "podglad.png",
    "paleta.json",
    "raport.json",
    "oryginal.jpg",
  ];
  if (status === "generated")
    names.push(
      "ukonczony.png",
      "ponumerowany.png",
      "szablon.png",
      "paleta.png",
      "ukonczony.svg",
      "ponumerowany.svg",
      "szablon.svg",
    );
  for (const name of names) await emit(name, new Blob([name]));
  return { status, timings: { totalMs: 1 } };
}

test("Two photos compute concurrently but publish both records safely in the same order", async () => {
  const { root, order: original } = await outputFixture();
  await fs.writeFile(
    path.join(original.handle.location, "second.jpg"),
    "second source",
  );
  const order = (await model.scan(root)).orders[0];
  for (const row of order.items) {
    row.settings.size = "45x55";
    row.crop = approvedCrop(row);
  }
  await model.save(order);
  let active = 0,
    max = 0,
    release;
  const ready = new Promise((r) => (release = r));
  const results = await Promise.all(
    order.items.map((row) =>
      writeOrderResult(model, order, row, async (input, emit) => {
        active++;
        max = Math.max(max, active);
        if (active === 2) release();
        await ready;
        return fakeOutput(input, emit);
      }),
    ),
  );
  assert.equal(max, 2);
  assert(results.every((r) => /-v001$/.test(r.version)));
  assert.equal(new Set(results.map((r) => r.version)).size, 2);
  const reopened = (await model.scan(root)).orders[0];
  assert(reopened.items.every((r) => model.state(r).key === "generated"));
  assert.deepEqual(
    reopened.items.map((r) => r.result),
    order.items.map((r) => r.result),
  );
});
test("Source filenames have independent versions across dates, interruptions and collisions", async () => {
  const { order, row } = await outputFixture(),
    now = new Date(2026, 9, 19, 9, 2, 14);
  const first = await reserveOrderOutputVersion(order, row, () => {}, now);
  assert.equal(first.version, "100-2026-10-19-09-02-14-zdjecie-v001");
  await fs.writeFile(path.join(first.dir.location, "keep.txt"), "old bytes");
  const secondPhoto = await reserveOrderOutputVersion(
    order,
    { name: "kot.png" },
    () => {},
    now,
  );
  assert.equal(secondPhoto.version, "100-2026-10-19-09-02-14-kot-v001");
  const thirdPhoto = await reserveOrderOutputVersion(
    order,
    { name: "samochod.jpg" },
    () => {},
    now,
  );
  assert.match(thirdPhoto.version, /-samochod-v001$/);
  const correction = await reserveOrderOutputVersion(order, row, () => {}, now);
  assert.match(correction.version, /-zdjecie-v002$/);
  const results = await order.handle.getDirectoryHandle("wyniki");
  const occupied = "100-2026-10-19-09-02-14-zdjecie-v003";
  await fs.writeFile(path.join(results.location, occupied), "occupied path");
  const next = await reserveOrderOutputVersion(order, row, () => {}, now);
  assert.match(next.version, /-zdjecie-v004$/);
  const later = await reserveOrderOutputVersion(
    order,
    row,
    () => {},
    new Date(2026, 9, 20, 1, 2, 3),
  );
  assert.equal(later.version, "100-2026-10-20-01-02-03-zdjecie-v005");
  assert.match(
    (await reserveOrderOutputVersion(order, { name: "kot.png" }, () => {}, now))
      .version,
    /-kot-v002$/,
  );
  assert.equal(
    await fs.readFile(path.join(first.dir.location, "keep.txt"), "utf8"),
    "old bytes",
  );
  assert.equal(
    await fs.readFile(path.join(results.location, occupied), "utf8"),
    "occupied path",
  );
});

test("Final 3.0.0 history counts each source's own manifests, retaining folders and restarting safely", async () => {
  const { order, row } = await outputFixture(),
    results = await order.handle.getDirectoryHandle("wyniki", { create: true }),
    now = new Date(2026, 9, 19, 9, 2, 14);
  const originals = [];
  for (const [i, photo] of [
    row.name,
    "kot.png",
    "auto.jpg",
    row.name,
  ].entries()) {
    const name = "100-2026-10-19-08-00-00-v00" + (i + 1),
      dir = await results.getDirectoryHandle(name, { create: true });
    const text = JSON.stringify({
      format: "pbn-order-result",
      version: 1,
      orderId: order.name,
      photo,
    });
    await fs.writeFile(path.join(dir.location, "wynik.json"), text);
    originals.push([dir.location, text]);
  }
  // The old exclusive-lock file was empty.
  await fs.writeFile(path.join(results.location, ".pbn-version-lock"), "");
  const next = await reserveOrderOutputVersion(order, row, () => {}, now);
  assert.match(next.version, /-zdjecie-v003$/);
  assert.match(
    (await reserveOrderOutputVersion(order, { name: "kot.png" }, () => {}, now))
      .version,
    /-kot-v002$/,
  );
  assert.match(
    (
      await reserveOrderOutputVersion(
        order,
        { name: "nowy.jpg" },
        () => {},
        now,
      )
    ).version,
    /-nowy-v001$/,
  );
  for (const [dir, text] of originals)
    assert.equal(await fs.readFile(path.join(dir, "wynik.json"), "utf8"), text);
});

test("Sanitized source collisions, extensions, case and long names retain distinct stable namespaces", async () => {
  const { order } = await outputFixture(),
    now = new Date(2026, 9, 19, 9, 2, 14),
    names = [
      "żółć.jpg",
      "zolc.png",
      "ZOLC.jpg",
      "x".repeat(230) + ".jpg",
      "😀.png",
    ];
  const versions = [];
  for (const name of names)
    versions.push(
      await reserveOrderOutputVersion(
        { ...order, name: "Zażółć / Łódź " + "x".repeat(200) },
        { name },
        () => {},
        now,
      ),
    );
  assert.equal(
    new Set(versions.map((v) => v.version.toLowerCase())).size,
    names.length,
  );
  for (const v of versions) {
    assert.match(v.version, /^[a-zA-Z0-9-]{1,160}$/);
    assert.match(v.version, /-v001$/);
    assert.match(v.version, /^Zazolc-Lodz-x/);
  }
  for (const name of names)
    assert.match(
      (await reserveOrderOutputVersion(order, { name }, () => {}, now)).version,
      /-v002$/,
    );
});

test("Corrupt counters or historical manifests fail without replacing saved files or metadata", async () => {
  const { order, row } = await outputFixture(),
    results = await order.handle.getDirectoryHandle("wyniki", { create: true });
  const lock = path.join(results.location, ".pbn-version-lock");
  await fs.writeFile(lock, "bad json");
  await assert.rejects(reserveOrderOutputVersion(order, row), /indeksu wersji/);
  assert.equal(await fs.readFile(lock, "utf8"), "bad json");
  await fs.writeFile(lock, "");
  const dir = await results.getDirectoryHandle("old-result", { create: true });
  await fs.writeFile(path.join(dir.location, "wynik.json"), "broken");
  await assert.rejects(reserveOrderOutputVersion(order, row), /ustalić wersji/);
  assert.equal(
    await fs.readFile(path.join(dir.location, "wynik.json"), "utf8"),
    "broken",
  );
  for (const name of ["../x.jpg", "a/b.jpg", "", null])
    await assert.rejects(
      reserveOrderOutputVersion(order, { name }),
      /indeks wersji/,
    );
});

test("Published per-photo manifests can rebuild an empty counter file without changing colliding stems", async () => {
  const { order } = await outputFixture(),
    now = new Date(2026, 9, 19, 9, 2, 14),
    results = await order.handle.getDirectoryHandle("wyniki", { create: true });
  // Reserve the second colliding name before the lexical first one.
  for (const photo of ["zolc.png", "żółć.jpg"]) {
    const r = await reserveOrderOutputVersion(
      order,
      { name: photo },
      () => {},
      now,
    );
    await fs.writeFile(
      path.join(r.dir.location, "wynik.json"),
      JSON.stringify({
        format: "pbn-order-result",
        version: 1,
        orderId: order.name,
        photo,
        photoVersion: r.photoVersion,
      }),
    );
  }
  await fs.writeFile(path.join(results.location, ".pbn-version-lock"), "");
  const next = await reserveOrderOutputVersion(
    order,
    { name: "żółć.jpg" },
    () => {},
    now,
  );
  assert.match(next.version, /-zolc-2-v002$/);
  assert.match(
    (
      await reserveOrderOutputVersion(
        order,
        { name: "zolc.png" },
        () => {},
        now,
      )
    ).version,
    /-zolc-v002$/,
  );
});

test("Canceled or failed counter commits release the reservation without altering the previous index", async () => {
  const { order, row } = await outputFixture(),
    now = new Date(2026, 9, 19, 9, 2, 14);
  await reserveOrderOutputVersion(order, row, () => {}, now);
  const results = await order.handle.getDirectoryHandle("wyniki"),
    indexPath = path.join(results.location, ".pbn-version-lock"),
    before = await fs.readFile(indexPath, "utf8"),
    original = order.handle.getDirectoryHandle.bind(order.handle);
  for (const mode of ["cancel", "close-failure"]) {
    let written = false,
      aborted = false;
    order.handle.getDirectoryHandle = async (...args) => {
      const handle = await original(...args),
        getFile = handle.getFileHandle.bind(handle);
      handle.getFileHandle = async (...a) => {
        const file = await getFile(...a);
        if (a[0] !== ".pbn-version-lock") return file;
        const create = file.createWritable.bind(file);
        file.createWritable = async (...c) => {
          const stream = await create(...c),
            write = stream.write;
          stream.write = async (bytes) => {
            await write(bytes);
            written = true;
          };
          if (mode === "close-failure")
            stream.close = async () => {
              throw Error("counter close failed");
            };
          stream.abort = async () => {
            aborted = true;
          };
          return stream;
        };
        return file;
      };
      return handle;
    };
    await assert.rejects(
      reserveOrderOutputVersion(
        order,
        row,
        () => {
          if (mode === "cancel" && written) throw Error("cancel counter");
        },
        now,
      ),
      /counter/,
    );
    assert(aborted);
    assert.equal(await fs.readFile(indexPath, "utf8"), before);
    order.handle.getDirectoryHandle = original;
  }
  // Empty reservations left by failures remain occupied, never overwritten.
  const retried = await reserveOrderOutputVersion(order, row, () => {}, now);
  assert.match(retried.version, /-zdjecie-v004$/);
  await results.getDirectoryHandle("100-2026-10-19-10-00-00-zdjecie-v007", {
    create: true,
  });
  const tomorrow = await reserveOrderOutputVersion(
    order,
    row,
    () => {},
    new Date(2026, 9, 20, 1, 2, 3),
  );
  assert.match(tomorrow.version, /-zdjecie-v008$/);
});

test("Order outputs are append-only verified sets, with separate generated/review markers", async () => {
  const { root, order, row } = await outputFixture();
  const first = await writeOrderResult(model, order, row, fakeOutput),
    saved = structuredClone(row.result);
  assert.equal(first.status, "generated");
  assert.match(
    first.version,
    /^100-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}-zdjecie-v001$/,
  );
  assert.equal(saved.files.length, 13);
  for (const file of saved.files)
    assert((await fs.stat(path.join(order.handle.location, file))).size > 0);
  assert.equal(
    model.state((await model.scan(root)).orders[0].items[0]).key,
    "generated",
  );
  const second = await writeOrderResult(model, order, row, (i, e) =>
    fakeOutput(i, e, "review"),
  );
  assert.notEqual(first.version, second.version);
  assert.match(second.version, /-v002$/);
  assert.equal(model.state(row).label, "Do poprawy");
  assert(!row.result.files.some((f) => f.endsWith("szablon.svg")));
  assert.equal(
    await fs.readFile(
      path.join(
        order.handle.location,
        saved.files.find((f) => f.endsWith("projekt.pbn")),
      ),
      "utf8",
    ),
    "projekt.pbn",
  );
});

test("Returned timing objects do not retain the producing generator's objects", async () => {
  const { order, row } = await outputFixture(),
    timings = { totalMs: 5, generation: { buildMs: 3 } };
  const saved = await writeOrderResult(
    model,
    order,
    row,
    async (input, emit) => {
      const output = await fakeOutput(input, emit);
      output.timings = timings;
      return output;
    },
  );
  timings.generation.buildMs = 999;
  assert.equal(saved.timings.generation.buildMs, 3);
  assert.notEqual(saved.timings, timings);
});
test("Incomplete exports, cancellation, source changes and metadata conflicts never publish a success", async () => {
  const { order, row } = await outputFixture();
  await writeOrderResult(model, order, row, fakeOutput);
  const previous = structuredClone(row.result),
    text = order.text;
  await assert.rejects(
    writeOrderResult(model, order, row, async (i, e) => {
      await e("projekt.pbn", new Blob(["partial"]));
      return { status: "generated" };
    }),
    /pełnego zestawu/,
  );
  let cancelled = false;
  await assert.rejects(
    writeOrderResult(
      model,
      order,
      row,
      async (i, e) => {
        await e("projekt.pbn", new Blob(["partial"]));
        cancelled = true;
        await e("podglad.png", new Blob(["x"]));
      },
      () => {
        if (cancelled) throw Error("Canceled");
      },
    ),
    /Canceled/,
  );
  assert.deepEqual(row.result, previous);
  assert.equal(order.text, text);
  await assert.rejects(
    writeOrderResult(model, order, row, async (i, e) => {
      const outcome = await fakeOutput(i, e);
      await fs.writeFile(
        path.join(order.handle.location, model.metadataName),
        text + " ",
      );
      return outcome;
    }),
    /zmieniły się/,
  );
  assert.deepEqual(row.result, previous);
  assert.equal(
    await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    ),
    text + " ",
  );
  await fs.writeFile(
    path.join(order.handle.location, model.metadataName),
    text,
  );
  await assert.rejects(
    writeOrderResult(model, order, row, async (i, e) => {
      const outcome = await fakeOutput(i, e);
      await fs.writeFile(path.join(order.handle.location, row.name), "changed");
      return outcome;
    }),
    /zmieniły się/,
  );
  assert.deepEqual(row.result, previous);
});
test("Tampered outputs and failed metadata streams do not replace the previous result marker", async () => {
  const { order, row } = await outputFixture();
  await writeOrderResult(model, order, row, fakeOutput);
  const previous = structuredClone(row.result),
    getDirectory = order.handle.getDirectoryHandle.bind(order.handle);
  let outputDirectory;
  order.handle.getDirectoryHandle = async (...args) => {
    const results = await getDirectory(...args),
      original = results.getDirectoryHandle.bind(results);
    results.getDirectoryHandle = async (...a) =>
      (outputDirectory = await original(...a));
    return results;
  };
  await assert.rejects(
    writeOrderResult(model, order, row, async (i, e) => {
      const outcome = await fakeOutput(i, e);
      await fs.writeFile(
        path.join(outputDirectory.location, "projekt.pbn"),
        "tampered",
      );
      return outcome;
    }),
    /Zestaw wyników/,
  );
  assert.deepEqual(row.result, previous);
  const getFile = order.handle.getFileHandle.bind(order.handle);
  order.handle.getFileHandle = async (...args) => {
    const h = await getFile(...args);
    if (args[0] === model.metadataName)
      h.createWritable = async () => {
        throw Error("Disk denied");
      };
    return h;
  };
  await assert.rejects(
    writeOrderResult(model, order, row, fakeOutput),
    /Disk denied/,
  );
  assert.deepEqual(row.result, previous);
});
test("Cancellation before the metadata commit aborts the new marker and retains the previous disk record", async () => {
  const { order, row } = await outputFixture();
  await writeOrderResult(model, order, row, fakeOutput);
  const previous = structuredClone(row.result),
    text = order.text,
    getFile = order.handle.getFileHandle.bind(order.handle);
  let cancelled = false;
  order.handle.getFileHandle = async (...args) => {
    const handle = await getFile(...args);
    if (args[0] === model.metadataName) {
      const create = handle.createWritable.bind(handle);
      handle.createWritable = async (...a) => {
        const stream = await create(...a),
          write = stream.write;
        stream.write = async (value) => {
          await write(value);
          cancelled = true;
        };
        return stream;
      };
    }
    return handle;
  };
  await assert.rejects(
    writeOrderResult(model, order, row, fakeOutput, () => {
      if (cancelled) throw Error("Canceled before commit");
    }),
    /Canceled before commit/,
  );
  assert.deepEqual(row.result, previous);
  assert.equal(
    await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    ),
    text,
  );
});
test("Saving one photo preserves sibling drafts and can publish despite a broken or changed sibling", async () => {
  const { order, row } = await outputFixture();
  await fs.writeFile(
    path.join(order.handle.location, "second.jpg"),
    "second source",
  );
  const current = (
      await model.scan(new Directory(path.dirname(order.handle.location)))
    ).orders[0],
    first = current.items.find((r) => r.name === row.name),
    second = current.items.find((r) => r.name === "second.jpg");
  second.settings.size = "45x55";
  second.crop = approvedCrop(second);
  await model.save(current, { onlyRow: second });
  first.settings.difficulty = 5;
  current.dirty = true;
  await model.save(current, { onlyRow: second });
  assert(current.dirty, "another photo's draft must remain unsaved");
  assert.equal(
    current.document.items.find((r) => r.file === first.name).settings
      .difficulty,
    3,
  );
  assert.equal(first.settings.difficulty, 5);
  first.settings.difficulty = 3;
  first.crop.approvedAt = "2026-01-01T12:00:00Z";
  await model.save(current, { onlyRow: second });
  assert(
    current.dirty,
    "a new approval date is still an unsaved sibling change",
  );
  first.settings.difficulty = 5;
  const previous = structuredClone(
    current.document.items.find((r) => r.file === first.name),
  );
  first.error = "Unreadable sibling";
  await fs.writeFile(
    path.join(current.handle.location, first.name),
    "external change",
  );
  await writeOrderResult(model, current, second, fakeOutput);
  assert.equal(model.state(second).key, "generated");
  assert.deepEqual(
    current.document.items.find((r) => r.file === first.name),
    previous,
  );
  assert.equal(first.settings.difficulty, 5);
});
test("Approved crops persist independently and source/canvas/orientation changes require new approval", async () => {
  const root = await fixture(),
    first = await model.scan(root);
  for (const order of first.orders) {
    const row = order.items[0];
    row.settings.size = "45x65";
    row.crop = approvedCrop(row);
    if (order.name === "101") row.crop.view.x = 0.7;
    await model.save(order);
  }
  const reopened = await model.scan(root),
    row = reopened.orders[0].items[0];
  assert.equal(row.crop.view.x, 0.3);
  assert.equal(reopened.orders[1].items[0].crop.view.x, 0.7);
  assert(model.cropCurrent(row));
  assert.equal(model.state(row).key, "cropped");
  const key = model.cropKey(row.crop);
  row.crop.approvedAt = "2026-01-01T12:00:00Z";
  assert.equal(model.cropKey(row.crop), key);
  model.updateSettings(row, "profile", "2000");
  model.updateSettings(row, "difficulty", 5);
  assert(model.cropCurrent(row));
  model.updateSettings(row, "orientation", "landscape");
  assert.equal(row.crop, null);
  model.updateSettings(row, "orientation", "auto");
  assert(!model.cropCurrent(row), "changing back does not restore approval");
  row.crop = approvedCrop(row);
  model.updateSettings(row, "size", "55x75");
  assert(!model.cropCurrent(row));
  await fs.writeFile(path.join(root.location, "101", "zdjęcie.jpg"), "changed");
  const changed = (await model.scan(root)).orders[1].items[0];
  assert(!model.cropCurrent(changed));
  assert.equal(model.state(changed).key, "prepared");
});
test("Invalid crop geometry is rejected and a changed crop invalidates an existing result", async () => {
  const root = await fixture(),
    order = (await model.scan(root)).orders[0],
    row = order.items[0];
  row.settings.size = "45x55";
  row.crop = approvedCrop(row);
  await model.save(order);
  const good = structuredClone(row.crop);
  for (const change of [
    (c) => (c.view.z = 0),
    (c) => (c.view.x = 2),
    (c) => (c.transform.rot = 4),
    (c) => (c.transform.angle = Infinity),
    (c) => (c.transform.flipY = 1),
    (c) => (c.sourceHeight = 0),
    (c) => (c.sourceSha256 = "bad"),
    (c) => (c.background = "url(x)"),
    (c) => (c.orientation = "landscape"),
    (c) => (c.approvedAt = "yesterday"),
  ]) {
    const c = structuredClone(good);
    change(c);
    assert.throws(() => model.validateCrop(c), /kadru/);
    row.crop = c;
    await assert.rejects(model.save(order), /kadru/);
  }
  row.crop = good;
  row.result = {
    sourceSha256: row.source.sha256,
    settingsKey: model.settingsKey(row.settings),
    cropKey: model.cropKey(good),
    generatedAt: new Date().toISOString(),
    files: ["wyniki/projekt.pbn"],
  };
  row.outputsExist = true;
  assert.equal(model.state(row).key, "generated");
  row.crop.view.x += 0.1;
  assert.equal(model.state(row).key, "stale");
});

const reviewModel = createOrderReview(model);
async function reviewFixture(status = "generated", mutateReport = () => {}) {
  const fixture = await outputFixture();
  await writeOrderResult(
    model,
    fixture.order,
    fixture.row,
    async (input, emit) => {
      return fakeOutput(
        input,
        async (name, blob) => {
          if (name === "oryginal.jpg") blob = input.file;
          if (name === "podglad.png")
            blob = new Blob([
              Buffer.from(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=",
                "base64",
              ),
            ]);
          if (name === "raport.json") {
            const report = {
              format: "pbn-order-report",
              version: 1,
              status,
              requested: structuredClone(input.settings),
              effective: {
                size: input.settings.size,
                landscape: input.crop.landscape,
                difficulty: 3,
                usedColors: 21,
              },
              quality: { labelCoverage: 1 },
              fields: 100,
            };
            mutateReport(report);
            blob = new Blob([JSON.stringify(report)]);
          }
          await emit(name, blob);
        },
        status,
      );
    },
  );
  return fixture;
}
const resultLocation = (order, row, name) =>
  path.join(
    order.handle.location,
    row.result.files.find((p) => p.endsWith("/" + name)),
  );

test("Appearance approval verifies pinned evidence, persists after rescan and leaves sibling drafts/outputs alone", async () => {
  const { root, order, row } = await reviewFixture();
  const sibling = structuredClone(order.document.items[0]);
  sibling.file = "other.jpg";
  await fs.writeFile(
    path.join(order.handle.location, sibling.file),
    "other source",
  );
  const fresh = (await model.scan(root)).orders[0],
    first = fresh.items.find((r) => r.name === row.name),
    other = fresh.items.find((r) => r.name === sibling.file);
  await model.save(fresh);
  other.settings.size = "55x75";
  fresh.dirty = true;
  const oldSibling = structuredClone(
      fresh.document.items.find((r) => r.file === other.name),
    ),
    outputs = await Promise.all(
      first.result.files.map((f) =>
        fs.readFile(path.join(fresh.handle.location, f)),
      ),
    );
  const viewed = await reviewModel.inspect(fresh, first);
  assert(viewed.canApprove && viewed.anchored);
  assert.equal(viewed.report.effective.usedColors, 21);
  await reviewModel.approve(fresh, first, viewed);
  assert.equal(model.state(first).key, "approved");
  assert(fresh.dirty);
  assert.equal(other.settings.size, "55x75");
  assert.deepEqual(
    fresh.document.items.find((r) => r.file === other.name),
    oldSibling,
  );
  assert.equal(
    model.state(
      (await model.scan(root)).orders[0].items.find((r) => r.name === row.name),
    ).key,
    "approved",
  );
  assert.deepEqual(
    await Promise.all(
      first.result.files.map((f) =>
        fs.readFile(path.join(fresh.handle.location, f)),
      ),
    ),
    outputs,
  );
});

test("Changed/missing files, source, crop, settings and other-session metadata reject approval without overwriting it", async () => {
  for (const mutation of [
    async (o, r) =>
      fs.writeFile(resultLocation(o, r, "projekt.pbn"), "changed"),
    async (o, r) => fs.unlink(resultLocation(o, r, "szablon.svg")),
    async (o, r) => fs.writeFile(resultLocation(o, r, "wynik.json"), "{}"),
    async (o, r) =>
      fs.writeFile(path.join(o.handle.location, r.name), "changed source"),
    async (o, r) => {
      r.crop.view.x = 0.9;
    },
    async (o, r) => {
      r.settings.difficulty = 5;
    },
    async (o) =>
      fs.writeFile(
        path.join(o.handle.location, model.metadataName),
        o.text + " ",
      ),
  ]) {
    const { order, row } = await reviewFixture(),
      view = await reviewModel.inspect(order, row),
      previous = structuredClone(row.result);
    await mutation(order, row);
    const disk = await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    );
    await assert.rejects(reviewModel.approve(order, row, view));
    assert.deepEqual(row.result, previous);
    assert.equal(
      await fs.readFile(
        path.join(order.handle.location, model.metadataName),
        "utf8",
      ),
      disk,
    );
  }
});

test("Review results and unpinned older results remain viewable/editable but cannot be approved", async () => {
  for (const status of ["review", "generated"]) {
    const { order, row } = await reviewFixture(status);
    if (status === "generated") {
      delete row.result.manifestSha256;
      await model.save(order);
    }
    const view = await reviewModel.inspect(order, row),
      text = order.text;
    assert(!view.canApprove);
    assert(view.files.has("projekt.pbn") && view.files.has("podglad.png"));
    await assert.rejects(reviewModel.approve(order, row, view), /zatwierdzony/);
    assert.equal(order.text, text);
    assert.equal(row.result.approvedAt, null);
  }
});

test("Even correctly hashed output must have a valid matching report and complete manifest", async () => {
  for (const change of [
    (r) => {
      r.version = 99;
    },
    (r) => {
      r.status = "review";
    },
    (r) => {
      r.effective.size = "55x75";
    },
    (r) => {
      r.effective.landscape = !r.effective.landscape;
    },
    (r) => {
      r.requested.difficulty = 4;
    },
  ]) {
    const { order, row } = await reviewFixture("generated", change);
    await assert.rejects(reviewModel.inspect(order, row));
  }
  const { order, row } = await reviewFixture();
  row.result.files[0] = "wyniki/other/projekt.pbn";
  await assert.rejects(reviewModel.inspect(order, row), /jednej wersji/);
});

test("Approval rechecks evidence during staged metadata write and rolls back cancellation or disk failure", async () => {
  for (const mode of ["tamper", "cancel", "denied"]) {
    const { order, row } = await reviewFixture(),
      viewed = await reviewModel.inspect(order, row),
      previous = structuredClone(row.result),
      text = order.text,
      get = order.handle.getFileHandle.bind(order.handle);
    let cancelled = false;
    order.handle.getFileHandle = async (...args) => {
      const handle = await get(...args);
      if (args[0] === model.metadataName) {
        const create = handle.createWritable.bind(handle);
        handle.createWritable = async () => {
          if (mode === "denied") throw Error("Disk denied");
          const stream = await create(),
            write = stream.write;
          stream.write = async (data) => {
            await write(data);
            if (mode === "tamper")
              await fs.writeFile(
                resultLocation(order, row, "podglad.png"),
                "changed",
              );
            if (mode === "cancel") cancelled = true;
          };
          return stream;
        };
      }
      return handle;
    };
    await assert.rejects(
      reviewModel.approve(order, row, viewed, {
        check: () => {
          if (cancelled) throw Error("Canceled");
        },
      }),
    );
    assert.deepEqual(row.result, previous);
    assert.deepEqual(
      order.document.items[0].result,
      previous,
      "disk snapshot must not alias approval candidate",
    );
    assert.equal(order.text, text);
    assert.equal(
      await fs.readFile(
        path.join(order.handle.location, model.metadataName),
        "utf8",
      ),
      text,
    );
  }
});

test("A view of one version cannot approve a subsequently generated version", async () => {
  const { order, row } = await reviewFixture(),
    viewed = await reviewModel.inspect(order, row);
  row.result.generatedAt = new Date(Date.now() + 1000).toISOString();
  // A manifest replacement with recomputed hashes still cannot match the pinned view.
  const manifestPath = resultLocation(order, row, "wynik.json"),
    manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  manifest.generatedAt = row.result.generatedAt;
  await fs.writeFile(manifestPath, JSON.stringify(manifest));
  row.result.manifestSha256 = await model.digest(
    new Blob([await fs.readFile(manifestPath)]),
  );
  await model.save(order);
  await assert.rejects(reviewModel.approve(order, row, viewed), /zmienił się/);
  assert.equal(row.result.approvedAt, null);
});

async function editFixture() {
  const f = await reviewFixture(),
    viewed = await reviewModel.inspect(f.order, f.row);
  await reviewModel.approve(f.order, f.row, viewed);
  const publisher = createOrderEditPublisher(
    model,
    reviewModel,
    writeOrderResult,
    f.order,
    f.row,
    viewed,
  );
  const produce = async (input, emit, status = "generated") => {
    for (const [name, file] of viewed.files) {
      if (
        name === "wynik.json" ||
        (status === "review" &&
          /^(ukonczony|ponumerowany|szablon|paleta\.png)/.test(name))
      )
        continue;
      let content = file;
      if (name === "projekt.pbn") content = new Blob(["edited colors"]);
      if (name === "raport.json")
        content = new Blob([
          JSON.stringify({
            ...viewed.report,
            status,
            provenance: input.provenance,
          }),
        ]);
      await emit(name, content);
    }
    return { status };
  };
  return { ...f, viewed, publisher, produce };
}
test("Corrected order versions retain the approved parent, pin provenance and start without inherited appearance approval", async () => {
  const { root, order, row, viewed, publisher, produce } = await editFixture(),
    original = structuredClone(row.result),
    text = order.text;
  const outcome = await publisher.publish(produce);
  assert.equal(outcome.status, "generated");
  assert.equal(row.result.approvedAt, null);
  assert.notDeepEqual(row.result.files, original.files);
  const current = await reviewModel.inspect(order, row);
  assert.equal(current.manifest.previousResult.approvedAt, original.approvedAt);
  assert.deepEqual(current.manifest.previousResult.files, original.files);
  assert.equal(
    publisher.origin().baseProjectSha256,
    current.manifest.artifacts.find((a) => a.name === "projekt.pbn").sha256,
  );
  assert.equal(
    current.manifest.provenance.parentManifestSha256,
    original.manifestSha256,
  );
  assert.equal(
    current.manifest.provenance.parentProjectSha256,
    viewed.manifest.artifacts.find((a) => a.name === "projekt.pbn").sha256,
  );
  assert.equal(await current.files.get("projekt.pbn").text(), "edited colors");
  assert.equal(
    await fs.readFile(
      path.join(
        order.handle.location,
        original.files.find((p) => p.endsWith("projekt.pbn")),
      ),
      "utf8",
    ),
    "projekt.pbn",
  );
  assert.equal(
    JSON.parse(text).items[0].result.approvedAt,
    original.approvedAt,
  );
  assert.equal(
    model.state((await model.scan(root)).orders[0].items[0]).key,
    "generated",
  );
  await publisher.publish(produce);
  assert.equal(
    (await reviewModel.inspect(order, row)).manifest.provenance
      .parentManifestSha256,
    current.manifestHash,
  );
});
test("Corrected drafts with blockers publish review files only, never production exports or approval", async () => {
  const { order, row, publisher, produce } = await editFixture();
  await publisher.publish((i, e) => produce(i, e, "review"));
  const view = await reviewModel.inspect(order, row);
  assert.equal(view.manifest.status, "review");
  assert(!view.canApprove);
  assert.equal(row.result.files.length, 6);
  assert(!row.result.files.some((p) => p.endsWith("szablon.svg")));
});
test("Stale editor parents, source/settings/crop conflicts and canceled edits retain the approved version", async () => {
  for (const mutation of [
    async (o, r) => {
      r.settings.difficulty = 5;
    },
    async (o, r) => {
      r.crop.view.x = 0.9;
    },
    async (o, r) =>
      fs.writeFile(path.join(o.handle.location, r.name), "new source"),
    async (o) =>
      fs.writeFile(
        path.join(o.handle.location, model.metadataName),
        o.text + " ",
      ),
    async (o, r) =>
      fs.writeFile(resultLocation(o, r, "projekt.pbn"), "modified parent"),
  ]) {
    const { order, row, publisher, produce } = await editFixture(),
      previous = structuredClone(row.result);
    await mutation(order, row);
    const disk = await fs.readFile(
      path.join(order.handle.location, model.metadataName),
      "utf8",
    );
    await assert.rejects(publisher.publish(produce));
    assert.deepEqual(row.result, previous);
    assert.equal(
      await fs.readFile(
        path.join(order.handle.location, model.metadataName),
        "utf8",
      ),
      disk,
    );
  }
  const { order, row, publisher, produce } = await editFixture(),
    previous = structuredClone(row.result),
    text = order.text;
  let cancelled = false;
  await assert.rejects(
    publisher.publish(
      async (i, e) => {
        const result = await produce(i, e);
        cancelled = true;
        return result;
      },
      () => {
        if (cancelled) throw Error("Canceled");
      },
    ),
    /Canceled/,
  );
  assert.deepEqual(row.result, previous);
  assert.equal(order.text, text);
});
test("Parent/output mutation during staged correction metadata aborts the marker and preserves the approved parent", async () => {
  for (const target of ["parent", "output", "source"]) {
    const { order, row, publisher, produce } = await editFixture(),
      previous = structuredClone(row.result),
      text = order.text,
      parentFile = resultLocation(order, row, "projekt.pbn"),
      get = order.handle.getFileHandle.bind(order.handle);
    order.handle.getFileHandle = async (...args) => {
      const h = await get(...args);
      if (args[0] === model.metadataName) {
        const create = h.createWritable.bind(h);
        h.createWritable = async () => {
          const stream = await create(),
            write = stream.write;
          stream.write = async (value) => {
            await write(value);
            await fs.writeFile(
              target === "parent"
                ? parentFile
                : target === "source"
                  ? path.join(order.handle.location, row.name)
                  : resultLocation(order, row, "projekt.pbn"),
              "changed at commit",
            );
          };
          return stream;
        };
      }
      return h;
    };
    await assert.rejects(publisher.publish(produce));
    assert.deepEqual(row.result, previous);
    assert.equal(order.text, text);
    assert.equal(
      await fs.readFile(
        path.join(order.handle.location, model.metadataName),
        "utf8",
      ),
      text,
    );
  }
});

test("A cancellation arriving after the corrected metadata commit is still a committed success", async () => {
  const { order, row, viewed, produce } = await editFixture(),
    save = model.save;
  let canceled = false;
  const adapted = {
    ...model,
    save: async (...args) => {
      const value = await save(...args);
      canceled = true;
      return value;
    },
  };
  const publisher = createOrderEditPublisher(
    adapted,
    reviewModel,
    writeOrderResult,
    order,
    row,
    viewed,
  );
  const outcome = await publisher.publish(produce, () => {
    if (canceled) throw Error("Late cancel");
  });
  assert(canceled);
  assert.equal(outcome.status, "generated");
  assert.equal(row.result.status, "generated");
  assert.equal(row.result.approvedAt, null);
  assert.equal(
    JSON.parse(order.text).items[0].result.manifestSha256,
    row.result.manifestSha256,
  );
});

test("History follows published pins only, preserves per-version approval, and does not mutate operator or sibling state", async () => {
  const { order, row, publisher, produce } = await editFixture(),
    initial = structuredClone(row.result);
  await publisher.publish(produce);
  const middle = structuredClone(row.result);
  await publisher.publish((i, e) => produce(i, e, "review"));
  const current = structuredClone(row.result),
    before = JSON.stringify(order);
  const chain = await reviewModel.history(order, row);
  assert.equal(chain.issue, "");
  assert.equal(chain.entries.length, 3);
  assert.deepEqual(
    chain.entries.map((e) => e.result),
    [current, middle, initial],
  );
  assert.equal(chain.entries[2].result.approvedAt, initial.approvedAt);
  const old = await reviewModel.inspectHistorical(
    order,
    row,
    chain.entries[2].version,
  );
  assert(old.historical);
  assert(!old.canApprove && !old.anchored);
  assert(old.files.has("szablon.svg"));
  assert.equal(old.result.approvedAt, initial.approvedAt);
  await assert.rejects(reviewModel.approve(order, row, old));
  assert.equal(JSON.stringify(order), before);
  const results = path.join(order.handle.location, "wyniki"),
    orphan = "canceled-version";
  await fs.cp(
    path.join(results, chain.entries[1].version),
    path.join(results, orphan),
    { recursive: true },
  );
  assert.equal((await reviewModel.history(order, row)).entries.length, 3);
  await assert.rejects(
    reviewModel.inspectHistorical(order, row, orphan),
    /historii/,
  );
});
test("Historical preview uses its archived source and canvas, not the current photo or draft settings", async () => {
  const { order, row, publisher, produce } = await editFixture();
  await publisher.publish(produce);
  const chain = await reviewModel.history(order, row),
    version = chain.entries[1].version;
  row.settings.size = "55x75";
  row.crop = null;
  await fs.writeFile(row.fileHandle.location, "replacement photo");
  const archive = await reviewModel.inspectHistorical(order, row, version);
  assert.equal(archive.manifest.settings.size, "45x55");
  assert(archive.historical);
  await assert.rejects(reviewModel.inspect(order, row));
  assert.equal(row.settings.size, "55x75");
  assert.equal(row.crop, null);
});
test("Tampered or missing historical artifacts do not invalidate the current result or fabricate approval", async () => {
  for (const mode of ["tamper", "missing"]) {
    const { order, row, publisher, produce } = await editFixture();
    await publisher.publish(produce);
    const chain = await reviewModel.history(order, row),
      old = chain.entries[1],
      current = structuredClone(row.result);
    const file = path.join(
      order.handle.location,
      old.result.files.find((n) => n.endsWith("/podglad.png")),
    );
    if (mode === "tamper") await fs.writeFile(file, "tampered");
    else await fs.unlink(file);
    await assert.rejects(
      reviewModel.inspectHistorical(order, row, old.version),
    );
    assert.equal(
      (await reviewModel.inspect(order, row)).manifest.status,
      "generated",
    );
    assert.deepEqual(row.result, current);
    assert.equal(row.resultIssue, "");
  }
});
test("History stops at a broken pin and cancels or rejects metadata conflicts without writes", async () => {
  const { order, row, publisher, produce } = await editFixture();
  await publisher.publish(produce);
  const chain = await reviewModel.history(order, row),
    old = chain.entries[1];
  await fs.appendFile(
    path.join(
      order.handle.location,
      old.result.files.find((n) => n.endsWith("/wynik.json")),
    ),
    " ",
  );
  const shortened = await reviewModel.history(order, row);
  assert.equal(shortened.entries.length, 1);
  assert.match(shortened.issue, /Manifest/);
  await assert.rejects(reviewModel.inspectHistorical(order, row, old.version));
  const before = order.text;
  let calls = 0;
  await assert.rejects(
    reviewModel.history(order, row, {
      check() {
        if (++calls > 2) throw Error("cancel");
      },
    }),
    /cancel/,
  );
  assert.equal(order.text, before);
  await fs.appendFile(
    path.join(order.handle.location, model.metadataName),
    " ",
  );
  await assert.rejects(reviewModel.history(order, row), /zmieniły/);
});
