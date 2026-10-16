const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  { createOrderFolders } = require("../src/automation/order-folders.js");
const { writeOrderResult } = require("../src/automation/order-output.js");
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
test("Order outputs are append-only verified sets, with separate generated/review markers", async () => {
  const { root, order, row } = await outputFixture();
  const first = await writeOrderResult(model, order, row, fakeOutput),
    saved = structuredClone(row.result);
  assert.equal(first.status, "generated");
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
