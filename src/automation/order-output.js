// Append-only output versions. A completion marker is published only after
// every closed file has been read back and checked, and metadata saves succeed.
async function writeOrderResult(model, order, row, produce, check = () => {}) {
  check();
  if (!model.cropCurrent(row) || row.error || order.error)
    throw Error("Najpierw zatwierdź aktualny kadr i sprawdź dane zamówienia.");
  model.validateSettings(row.settings);
  model.validateCrop(row.crop);
  if (order.dirty) await model.save(order, { check, onlyRow: row });
  const input = {
    name: row.name,
    source: structuredClone(row.source),
    settings: structuredClone(row.settings),
    crop: structuredClone(row.crop),
    file: await row.fileHandle.getFile(),
  };
  const assertCurrent = async () => {
    check();
    if (
      model.settingsKey(row.settings) !== model.settingsKey(input.settings) ||
      model.cropKey(row.crop) !== model.cropKey(input.crop) ||
      (await model.digest(await row.fileHandle.getFile())) !==
        input.source.sha256
    )
      throw Error(
        "Zdjęcie, kadr lub ustawienia zmieniły się. Odczytaj folder ponownie.",
      );
    check();
  };
  await assertCurrent();
  if ((await model.digest(input.file)) !== input.source.sha256)
    throw Error("Zdjęcie zmieniło się podczas odczytu.");
  const version =
      new Date().toISOString().replace(/[:.]/g, "-") +
      "-" +
      crypto.randomUUID(),
    results = await order.handle.getDirectoryHandle("wyniki", { create: true }),
    dir = await results.getDirectoryHandle(version, { create: true }),
    artifacts = [];
  for await (const _ of dir.entries())
    throw Error("Folder wynikowy nie jest pusty.");
  const emit = async (name, blob) => {
    check();
    if (
      !/^[a-z0-9-]+\.[a-z0-9]+$/.test(name) ||
      artifacts.some((f) => f.name === name) ||
      !blob?.size
    )
      throw Error("Nieprawidłowy lub pusty plik wyniku.");
    // A version is private to this run. Even within it, do not overwrite files.
    try {
      await dir.getFileHandle(name);
      throw Error("Plik wyniku już istnieje.");
    } catch (e) {
      if (e.name !== "NotFoundError") throw e;
    }
    const hash = await model.digest(blob),
      file = await dir.getFileHandle(name, { create: true });
    let stream;
    try {
      stream = await file.createWritable({ mode: "exclusive" });
      check();
      await stream.write(blob);
      check();
      await stream.close();
    } catch (e) {
      try {
        await stream?.abort();
      } catch (_) {}
      throw e;
    }
    check();
    const reread = await file.getFile();
    if (reread.size !== blob.size || (await model.digest(reread)) !== hash)
      throw Error("Nie udało się zweryfikować zapisanego pliku: " + name);
    artifacts.push({ name, bytes: blob.size, sha256: hash });
  };
  const outcome = await produce(input, emit);
  const required = [
    "projekt.pbn",
    "podglad.png",
    "paleta.json",
    "raport.json",
    "oryginal." + row.name.split(".").at(-1).toLowerCase(),
  ];
  if (outcome?.status === "generated")
    required.push(
      "ukonczony.png",
      "ponumerowany.png",
      "szablon.png",
      "paleta.png",
      "ukonczony.svg",
      "ponumerowany.svg",
      "szablon.svg",
    );
  else if (outcome?.status !== "review")
    throw Error("Brak rozstrzygnięcia kontroli jakości.");
  if (required.some((name) => !artifacts.some((a) => a.name === name)))
    throw Error("Nie zapisano pełnego zestawu wyników.");
  await assertCurrent();
  const manifest = {
    format: "pbn-order-result",
    version: 1,
    orderId: order.name,
    photo: row.name,
    source: input.source,
    settings: input.settings,
    crop: input.crop,
    status: outcome.status,
    generatedAt: new Date().toISOString(),
    timings: outcome.timings,
    artifacts: structuredClone(artifacts),
  };
  await emit(
    "wynik.json",
    new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }),
  );
  // Recheck the whole set after the manifest closes. A missing/tampered file
  // cannot leave an authoritative success record in the order metadata.
  for (const a of artifacts) {
    check();
    const file = await (await dir.getFileHandle(a.name)).getFile();
    if (file.size !== a.bytes || (await model.digest(file)) !== a.sha256)
      throw Error("Zestaw wyników zmienił się podczas zapisu.");
  }
  await assertCurrent();
  const previous = { result: row.result, outputsExist: row.outputsExist };
  row.result = {
    status: outcome.status,
    sourceSha256: input.source.sha256,
    settingsKey: model.settingsKey(input.settings),
    cropKey: model.cropKey(input.crop),
    generatedAt: manifest.generatedAt,
    manifestSha256: artifacts.find((a) => a.name === "wynik.json").sha256,
    approvedAt: null,
    files: artifacts.map((a) => `wyniki/${version}/${a.name}`),
  };
  row.outputsExist = true;
  try {
    await model.save(order, { check, onlyRow: row });
  } catch (e) {
    Object.assign(row, previous);
    throw e;
  }
  row.resultIssue = "";
  return { version, status: outcome.status, files: row.result.files };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { writeOrderResult };
