// Append-only output versions. A completion marker is published only after
// every closed file has been read back and checked, and metadata saves succeed.
const orderOutputGates = new WeakMap();
async function withOrderOutputLock(order, work) {
  const previous = orderOutputGates.get(order) || Promise.resolve();
  let release;
  const tail = new Promise((r) => (release = r));
  orderOutputGates.set(order, tail);
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (orderOutputGates.get(order) === tail) orderOutputGates.delete(order);
  }
}
function outputNamePart(value, fallback, limit) {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l")
      .replace(/Ł/g, "L")
      .replace(/[^a-zA-Z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, limit)
      .replace(/-+$/g, "") || fallback
  );
}
function validatePhotoVersionIndex(value) {
  if (
    !value ||
    value.format !== "pbn-photo-version-index" ||
    value.version !== 1 ||
    !Array.isArray(value.photos) ||
    value.photos.length > 5000
  )
    throw Error(
      "Nieprawidłowy indeks wersji zdjęć. Zachowano dotychczasowe wyniki.",
    );
  const names = new Set(),
    stems = new Set();
  return {
    format: value.format,
    version: 1,
    photos: value.photos.map((p) => {
      if (
        !p ||
        typeof p.photo !== "string" ||
        !p.photo ||
        p.photo.length > 255 ||
        /[\\/\x00-\x1f]/.test(p.photo) ||
        [".", ".."].includes(p.photo) ||
        names.has(p.photo) ||
        typeof p.stem !== "string" ||
        !/^[a-zA-Z0-9-]{1,56}$/.test(p.stem) ||
        stems.has(p.stem.toLowerCase()) ||
        !Number.isSafeInteger(p.highest) ||
        p.highest < 0
      )
        throw Error(
          "Nieprawidłowy indeks wersji zdjęć. Zachowano dotychczasowe wyniki.",
        );
      names.add(p.photo);
      stems.add(p.stem.toLowerCase());
      return { photo: p.photo, stem: p.stem, highest: p.highest };
    }),
  };
}
function addPhotoVersionEntry(index, photo) {
  const existing = index.photos.find((p) => p.photo === photo);
  if (existing) return existing;
  if (index.photos.length >= 5000)
    throw Error("Przekroczono limit zdjęć w indeksie wersji zamówienia.");
  const isAI = photo.endsWith("#ai");
  const base = outputNamePart(
    (isAI ? photo.slice(0, -3) : photo).replace(/\.[^.]+$/, "") +
      (isAI ? "-ai" : ""),
    "obraz",
    44,
  );
  let stem = base,
    suffix = 1;
  while (index.photos.some((p) => p.stem.toLowerCase() === stem.toLowerCase()))
    stem = base + "-" + ++suffix;
  const entry = { photo, stem, highest: 0 };
  index.photos.push(entry);
  return entry;
}
async function reserveOrderOutputVersion(
  order,
  row,
  check = () => {},
  now = new Date(),
) {
  // The full source filename identifies a photo; source contents/settings may
  // change without resetting its sequence. The index is naming data, never QA.
  validatePhotoVersionIndex({
    format: "pbn-photo-version-index",
    version: 1,
    photos: [{ photo: row?.name, stem: "obraz", highest: 0 }],
  });
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()))
    throw Error("Nieprawidłowa data wyniku.");
  check();
  const results = await order.handle.getDirectoryHandle("wyniki", {
      create: true,
    }),
    lock = await results.getFileHandle(".pbn-version-lock", { create: true });
  let stream,
    closed = false;
  try {
    // The committed file doubles as an index. Read only after acquiring the
    // exclusive stream; close publishes counters and releases the disk lock.
    stream = await lock.createWritable({ mode: "exclusive" });
  } catch (e) {
    if (e.name === "NoModificationAllowedError")
      throw Error("Inna karta rezerwuje folder wyniku. Ponów zapis za chwilę.");
    throw e;
  }
  try {
    check();
    const file = await lock.getFile();
    if (file.size > 1e6) throw Error("Indeks wersji zdjęć jest zbyt duży.");
    const text = await file.text(),
      names = new Set(),
      directories = [];
    let index;
    try {
      index = text.trim() ? validatePhotoVersionIndex(JSON.parse(text)) : null;
    } catch (_) {
      throw Error(
        "Nie można odczytać indeksu wersji zdjęć. Zachowano dotychczasowe wyniki.",
      );
    }
    for await (const [name, handle] of results.entries()) {
      check();
      names.add(name.toLowerCase());
      if (handle.kind === "directory") directories.push(handle);
    }
    if (!index) {
      index = { format: "pbn-photo-version-index", version: 1, photos: [] };
      const counts = new Map(),
        maxima = new Map();
      // Import the final 3.0.0 history once. Its vNNN was order-wide, so count
      // manifests for each exact photo rather than inheriting that suffix.
      directories.sort((a, b) => a.name.localeCompare(b.name, "en"));
      for (const dir of directories) {
        check();
        let manifest;
        try {
          const f = await (await dir.getFileHandle("wynik.json")).getFile();
          if (f.size > 2e6)
            throw Error("Raport historycznego wyniku jest zbyt duży.");
          manifest = JSON.parse(await f.text());
        } catch (e) {
          if (e.name === "NotFoundError") continue; // Interrupted/unrelated folder.
          throw Error(
            "Nie można ustalić wersji zdjęcia z folderu „" +
              dir.name +
              "”. Zachowano wyniki.",
          );
        }
        if (
          manifest.format !== "pbn-order-result" ||
          manifest.version !== 1 ||
          manifest.orderId !== order.name
        )
          continue;
        validatePhotoVersionIndex({
          format: index.format,
          version: 1,
          photos: [{ photo: manifest.photo, stem: "obraz", highest: 0 }],
        });
        const photo = manifest.photo + (manifest.variant === "ai" ? "#ai" : "");
        counts.set(photo, (counts.get(photo) || 0) + 1);
        if (manifest.photoVersion !== undefined) {
          const v = manifest.photoVersion;
          if (!v || v.number < 1)
            throw Error("Nieprawidłowa wersja zdjęcia w historii wyników.");
          validatePhotoVersionIndex({
            format: index.format,
            version: 1,
            photos: [{ photo, stem: v.stem, highest: v.number }],
          });
          const existing = index.photos.find((p) => p.photo === photo);
          if (existing && existing.stem !== v.stem)
            throw Error("Sprzeczne nazwy zdjęcia w historii wyników.");
          if (!existing) index.photos.push({ photo, stem: v.stem, highest: 0 });
          validatePhotoVersionIndex(index);
          maxima.set(photo, Math.max(maxima.get(photo) || 0, v.number));
        }
      }
      for (const photo of [...counts.keys()].sort())
        addPhotoVersionEntry(index, photo).highest = Math.max(
          counts.get(photo),
          maxima.get(photo) || 0,
        );
    }
    const entry = addPhotoVersionEntry(
        index,
        row.name + (row.variant === "ai" ? "#ai" : ""),
      ),
      orderId = outputNamePart(order.name, "zamowienie", 60),
      pad = (n) => String(n).padStart(2, "0"),
      date = [
        now.getFullYear(),
        pad(now.getMonth() + 1),
        pad(now.getDate()),
      ].join("-"),
      time = [now.getHours(), now.getMinutes(), now.getSeconds()]
        .map(pad)
        .join("-"),
      prefix = orderId + "-" + date + "-" + time + "-" + entry.stem + "-v";
    let number = entry.highest,
      version;
    // A canceled counter commit or a copied newer output can leave a folder
    // ahead of the index. Recognize only this exact source's full namespace.
    const reservedName = new RegExp(
      "^" +
        orderId +
        "-\\d{4,6}-\\d{2}-\\d{2}-\\d{2}-\\d{2}-\\d{2}-" +
        entry.stem +
        "-v(\\d+)$",
      "i",
    );
    for (const handle of directories) {
      const match = reservedName.exec(handle.name),
        n = match ? Number(match[1]) : 0;
      if (Number.isSafeInteger(n)) number = Math.max(number, n);
    }
    do {
      if (!Number.isSafeInteger(++number))
        throw Error("Przekroczono zakres numerów wersji.");
      version = prefix + String(number).padStart(3, "0");
    } while (names.has(version.toLowerCase()));
    check();
    const dir = await results.getDirectoryHandle(version, { create: true });
    for await (const _ of dir.entries())
      throw Error("Folder wynikowy nie jest pusty.");
    entry.highest = number;
    const encoded = JSON.stringify(validatePhotoVersionIndex(index));
    if (new TextEncoder().encode(encoded).length > 1e6)
      throw Error("Indeks wersji zdjęć jest zbyt duży.");
    await stream.write(encoded);
    check();
    await stream.close();
    closed = true;
    check();
    return { version, dir, photoVersion: { number, stem: entry.stem } };
  } finally {
    if (!closed) await stream.abort();
  }
}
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
  const palette = model.paletteState(row);
  if (palette.issue) throw Error(palette.issue);
  model.validateCrop(row.crop);
  if (provenance && !validOrderProvenance(provenance))
    throw Error("Nieprawidłowe pochodzenie poprawionej wersji.");
  if (savePreparation && order.dirty)
    await withOrderOutputLock(order, () =>
      model.save(order, { check, onlyRow: row }),
    );
  let expectedResult = JSON.stringify(row.result);
  const previousResult = row.result ? structuredClone(row.result) : null;
  const input = {
    name: row.name,
    orderId: order.name,
    source: structuredClone(row.source),
    settings: structuredClone(row.settings),
    ...(palette.fingerprint ? { paletteFingerprint: palette.fingerprint } : {}),
    crop: structuredClone(row.crop),
    file: await row.fileHandle.getFile(),
    ...(row.variant === "ai"
      ? { variant: "ai", aiPreparation: structuredClone(row.aiPreparation) }
      : {}),
    ...(provenance ? { provenance: structuredClone(provenance) } : {}),
  };
  if (input.variant === "ai") {
    model.validateAIPreparation(input.aiPreparation);
    const read = async (p) => {
      let dir = order.handle;
      const parts = p.split("/");
      for (const part of parts.slice(0, -1))
        dir = await dir.getDirectoryHandle(part);
      return (await dir.getFileHandle(parts.at(-1))).getFile();
    };
    input.preparedFile = await read(input.aiPreparation.path);
    input.aiInputFile = await read(input.aiPreparation.inputPath);
    if (
      (await model.digest(input.preparedFile)) !== input.aiPreparation.sha256 ||
      (await model.digest(input.aiInputFile)) !==
        input.aiPreparation.inputSha256
    )
      throw Error(
        "Przygotowane zdjęcie AI zmieniło się. Wynik zachowano bez publikacji.",
      );
  }
  const assertCurrent = async () => {
    check();
    if (
      model.settingsKey(row.settings) !== model.settingsKey(input.settings) ||
      (model.paletteState(row).fingerprint ?? null) !==
        (input.paletteFingerprint ?? null) ||
      model.cropKey(row.crop) !== model.cropKey(input.crop) ||
      JSON.stringify(row.result) !== expectedResult ||
      (input.variant === "ai" &&
        JSON.stringify(row.aiPreparation) !==
          JSON.stringify(input.aiPreparation)) ||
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
  const { version, dir, photoVersion } = await withOrderOutputLock(order, () =>
      reserveOrderOutputVersion(order, row, check),
    ),
    artifacts = [];
  input.outputVersion = version;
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
  if (
    input.variant === "ai" &&
    ["zrodlo-ai.png", "wejscie-ai.png"].some(
      (n) => !artifacts.some((a) => a.name === n),
    )
  )
    throw Error("Brak źródła przygotowanego przez AI.");
  await assertCurrent();
  const manifest = {
    format: "pbn-order-result",
    version: 1,
    orderId: order.name,
    photo: row.name,
    ...(input.variant === "ai"
      ? { variant: "ai", aiPreparation: input.aiPreparation }
      : {}),
    photoVersion,
    source: input.source,
    settings: input.settings,
    crop: input.crop,
    status: outcome.status,
    ...(outcome.paletteFingerprint || input.paletteFingerprint
      ? {
          paletteFingerprint:
            outcome.paletteFingerprint || input.paletteFingerprint,
        }
      : {}),
    ...(outcome.attribution
      ? { attribution: structuredClone(outcome.attribution) }
      : {}),
    generatedAt: new Date().toISOString(),
    // Preserve the prior version's appearance decision after the live metadata
    // starts pointing at this version. This record never approves the new result.
    ...(previousResult ? { previousResult } : {}),
    timings: structuredClone(outcome.timings),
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
  await withOrderOutputLock(order, async () => {
    await assertCurrent();
    const previous = { result: row.result, outputsExist: row.outputsExist };
    row.result = {
      status: outcome.status,
      sourceSha256: input.source.sha256,
      settingsKey: model.settingsKey(input.settings),
      cropKey: model.cropKey(input.crop),
      generatedAt: manifest.generatedAt,
      manifestSha256: artifacts.find((a) => a.name === "wynik.json").sha256,
      ...(input.variant === "ai"
        ? { aiImageSha256: input.aiPreparation.sha256 }
        : {}),
      ...(manifest.paletteFingerprint
        ? { paletteFingerprint: manifest.paletteFingerprint }
        : {}),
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
  });
  row.resultIssue = "";
  return {
    version,
    status: outcome.status,
    files: row.result.files,
    projectSha256: artifacts.find((a) => a.name === "projekt.pbn").sha256,
    // Child-realm objects can keep a disposed generator window alive.
    timings: structuredClone(outcome.timings),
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
  module.exports = {
    writeOrderResult,
    validOrderProvenance,
    reserveOrderOutputVersion,
  };
