// Append-only output versions. A completion marker is published only after
// every closed file has been read back and checked, and metadata saves succeed.
async function writeOrderResult(
  model,
  order,
  row,
  produce,
  check = () => {},
  { savePreparation = true, provenance = null, beforeCommit = null } = {},
) {
  check();
  if (!model.cropCurrent(row) || row.error || order.error)
    throw Error("Najpierw zatwierdź aktualny kadr i sprawdź dane zamówienia.");
  model.validateSettings(row.settings);
  model.validateCrop(row.crop);
  if (provenance && !validOrderProvenance(provenance))
    throw Error("Nieprawidłowe pochodzenie poprawionej wersji.");
  if (savePreparation && order.dirty)
    await model.save(order, { check, onlyRow: row });
  let expectedResult = JSON.stringify(row.result);
  const previousResult = row.result ? structuredClone(row.result) : null;
  const input = {
    name: row.name,
    orderId: order.name,
    source: structuredClone(row.source),
    settings: structuredClone(row.settings),
    crop: structuredClone(row.crop),
    file: await row.fileHandle.getFile(),
    ...(provenance ? { provenance: structuredClone(provenance) } : {}),
  };
  const assertCurrent = async () => {
    check();
    if (
      model.settingsKey(row.settings) !== model.settingsKey(input.settings) ||
      model.cropKey(row.crop) !== model.cropKey(input.crop) ||
      JSON.stringify(row.result) !== expectedResult ||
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
  input.outputVersion = version;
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
    // Preserve the prior version's appearance decision after the live metadata
    // starts pointing at this version. This record never approves the new result.
    ...(previousResult ? { previousResult } : {}),
    timings: outcome.timings,
    ...(provenance ? { provenance: structuredClone(provenance) } : {}),
    artifacts: structuredClone(artifacts),
  };
  await emit(
    "wynik.json",
    new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }),
  );
  // Recheck the whole set after the manifest closes. A missing/tampered file
  // cannot leave an authoritative success record in the order metadata.
  const verifyArtifacts = async () => {
    for (const a of artifacts) {
      check();
      const file = await (await dir.getFileHandle(a.name)).getFile();
      if (file.size !== a.bytes || (await model.digest(file)) !== a.sha256)
        throw Error("Zestaw wyników zmienił się podczas zapisu.");
    }
  };
  await verifyArtifacts();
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
  expectedResult = JSON.stringify(row.result);
  try {
    await model.save(order, {
      check,
      onlyRow: row,
      beforeCommit: async () => {
        if (beforeCommit) {
          await beforeCommit();
          await verifyArtifacts();
        }
        await assertCurrent();
      },
    });
  } catch (e) {
    Object.assign(row, previous);
    throw e;
  }
  row.resultIssue = "";
  return {
    version,
    status: outcome.status,
    files: row.result.files,
    projectSha256: artifacts.find((a) => a.name === "projekt.pbn").sha256,
  };
}
function validOrderProvenance(p) {
  return (
    p &&
    p.kind === "manual-edit" &&
    /^[a-zA-Z0-9-]{1,160}$/.test(p.parentVersion) &&
    /^[a-f0-9]{64}$/.test(p.parentManifestSha256) &&
    /^[a-f0-9]{64}$/.test(p.parentProjectSha256)
  );
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { writeOrderResult, validOrderProvenance };
