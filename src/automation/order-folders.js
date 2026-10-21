// Folder preparation only. Saved completion markers are never export QA.
function createOrderFolders(
  sizes,
  {
    paletteState: resolvePalette = () => ({ issue: "", fingerprint: null }),
  } = {},
) {
  const aiRecipe =
    typeof AIRecipe !== "undefined" ? AIRecipe : require("./ai-recipe.js");
  const variantParents = new WeakMap(),
    variantRows = new WeakMap();
  const sourceRow = (row) => variantParents.get(row) || row;
  const contains = (order, row) => order.items.includes(sourceRow(row));
  function variantRow(row, kind = "source") {
    row = sourceRow(row);
    if (kind === "source") return row;
    if (kind !== "ai") throw Error("Nieznany wariant zdjęcia.");
    if (!variantRows.has(row)) {
      const view = { variant: "ai", name: row.name };
      for (const key of [
        "fileHandle",
        "file",
        "source",
        "crop",
        "error",
        "aiPreparation",
      ])
        Object.defineProperty(view, key, {
          enumerable: true,
          get: () => row[key],
          set: (v) => (row[key] = v),
        });
      Object.defineProperty(view, "settings", {
        enumerable: true,
        get: () => ({ ...row.settings, _aiVariant: true }),
      });
      for (const [key, parentKey] of [
        ["result", "aiResult"],
        ["outputsExist", "aiOutputsExist"],
        ["resultIssue", "aiResultIssue"],
      ])
        Object.defineProperty(view, key, {
          enumerable: true,
          get: () => row[parentKey],
          set: (v) => (row[parentKey] = v),
        });
      variantParents.set(view, row);
      variantRows.set(row, view);
    }
    return variantRows.get(row);
  }
  const variants = (row) =>
    (row.settings.sourceMode === "ai"
      ? ["ai"]
      : row.settings.sourceMode === "both"
        ? ["source", "ai"]
        : ["source"]
    ).map((kind) => variantRow(row, kind));
  const aiOptions = (s) => ({
    provider: s.aiProvider,
    model: s.aiModel,
    quality: s.aiQuality,
    attempt: s.aiAttempt,
  });
  function aiIdentity(row) {
    const s = sourceRow(row);
    return aiRecipe.identity(
      s.source?.sha256,
      cropKey(s.crop),
      aiOptions(s.settings),
    );
  }
  function validateAIPreparation(p) {
    if (
      !plain(p) ||
      p.version !== 1 ||
      !hashPattern.test(p.recipeHash) ||
      !hashPattern.test(p.sha256) ||
      !hashPattern.test(p.inputSha256) ||
      !date(p.createdAt) ||
      !/^\.pbn-ai\/[a-f0-9]{64}\/prepared\.png$/.test(p.path) ||
      !/^\.pbn-ai\/[a-f0-9]{64}\/input\.png$/.test(p.inputPath) ||
      p.path !== `.pbn-ai/${p.recipeHash}/prepared.png` ||
      p.inputPath !== `.pbn-ai/${p.recipeHash}/input.png`
    )
      fail("Nieprawidłowy zapis przygotowanego obrazu AI.");
    if (JSON.stringify(p).length > 20000) fail("Zbyt duży zapis AI.");
    return p;
  }
  const legacyPaletteObservations = new WeakMap();
  const paletteState = (row) => resolvePalette(row.settings);
  function paletteChanged(row) {
    const current = paletteState(row);
    if (!legacyPaletteObservations.has(row))
      legacyPaletteObservations.set(row, current.fingerprint);
    const previous =
      row.result?.paletteFingerprint ?? legacyPaletteObservations.get(row);
    return !!previous && (!!current.issue || previous !== current.fingerprint);
  }
  const metadataName = ".pbn-zamowienie.json",
    format = "pbn-order-preparation",
    imageName = /\.(jpe?g|png|webp|avif|bmp|gif|svg)$/i,
    hashPattern = /^[a-f0-9]{64}$/;
  const fail = (message) => {
    throw Error(message);
  };
  const plain = (v) => v && typeof v === "object" && !Array.isArray(v);
  const segment = (v) =>
    typeof v === "string" &&
    v.length > 0 &&
    v.length <= 255 &&
    !/[\\/\x00-\x1f]/.test(v) &&
    v !== "." &&
    v !== "..";
  const outputPath = (v) =>
    typeof v === "string" &&
    v.includes("/") &&
    v.split("/").every((p) => segment(p) && !p.includes(":"));
  const defaults = () => ({
    size: null,
    orientation: "auto",
    profile: "1024",
    difficulty: 3,
  });
  function validateSettings(s) {
    if (
      !plain(s) ||
      !(s.size === null || sizes.includes(s.size)) ||
      !["auto", "portrait", "landscape"].includes(s.orientation) ||
      !["1024", "2000"].includes(s.profile) ||
      !Number.isInteger(s.difficulty) ||
      s.difficulty < 1 ||
      s.difficulty > 5 ||
      (s.sourceMode != null &&
        !["source", "ai", "both"].includes(s.sourceMode)) ||
      (s.paletteId != null &&
        (typeof s.paletteId !== "string" ||
          !s.paletteId.length ||
          s.paletteId.length > 200))
    )
      fail("Nieprawidłowe ustawienia zdjęcia.");
    aiRecipe.options(aiOptions(s));
    return s;
  }
  const settingsKey = (s) =>
    JSON.stringify([
      s.size,
      s.orientation,
      s.profile,
      s.difficulty,
      // Preserve keys of existing Final orders with the default palette.
      ...(s.paletteId == null ? [] : [s.paletteId]),
      ...(s._aiVariant
        ? [
            {
              ai: [
                aiRecipe.options(aiOptions(s)).model,
                aiRecipe.options(aiOptions(s)).quality,
                s.aiAttempt || 0,
                ...(s.aiProvider === "cloudflare" ? ["cloudflare"] : []),
              ],
            },
          ]
        : []),
    ]);
  const date = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));
  const bounded = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  function validateCrop(c) {
    if (
      !plain(c) ||
      c.version !== 1 ||
      typeof c.sourceSha256 !== "string" ||
      !hashPattern.test(c.sourceSha256) ||
      !sizes.includes(c.size) ||
      !["auto", "portrait", "landscape"].includes(c.orientation) ||
      typeof c.landscape !== "boolean" ||
      (c.orientation !== "auto" &&
        c.landscape !== (c.orientation === "landscape")) ||
      !Number.isSafeInteger(c.sourceWidth) ||
      c.sourceWidth < 1 ||
      !Number.isSafeInteger(c.sourceHeight) ||
      c.sourceHeight < 1 ||
      !plain(c.view) ||
      !bounded(c.view.x, 0, 1) ||
      !bounded(c.view.y, 0, 1) ||
      !bounded(c.view.z, 0.3, 4) ||
      !plain(c.transform) ||
      !Number.isInteger(c.transform.rot) ||
      !bounded(c.transform.rot, 0, 3) ||
      typeof c.transform.flipX !== "boolean" ||
      typeof c.transform.flipY !== "boolean" ||
      !bounded(c.transform.angle, -45, 45) ||
      typeof c.background !== "string" ||
      !/^#[a-fA-F0-9]{6}$/.test(c.background) ||
      !date(c.approvedAt)
    )
      fail("Nieprawidłowy zapis kadru zdjęcia.");
    return c;
  }
  function cropCurrent(row) {
    const c = row.crop;
    return (
      !!c &&
      c.sourceSha256 === row.source?.sha256 &&
      c.size === row.settings.size &&
      c.orientation === row.settings.orientation
    );
  }
  // Approval date is not geometry. Re-approving an identical crop does not
  // invalidate an existing result; any actual transform/view change does.
  function cropKey(c) {
    return c
      ? JSON.stringify([
          c.sourceSha256,
          c.size,
          c.orientation,
          c.landscape,
          c.sourceWidth,
          c.sourceHeight,
          c.transform.rot,
          c.transform.flipX,
          c.transform.flipY,
          c.transform.angle,
          c.view.x,
          c.view.y,
          c.view.z,
          c.background,
        ])
      : null;
  }
  function updateSettings(row, key, value) {
    if (
      key === "aiProvider" &&
      value !== (row.settings.aiProvider || "openai")
    ) {
      const opts = aiRecipe.options({ provider: value });
      const next = {
        ...row.settings,
        aiProvider: value,
        aiModel: opts.model,
        aiQuality: opts.quality,
      };
      validateSettings(next);
      row.settings = next;
      return;
    }
    validateSettings({ ...row.settings, [key]: value });
    if (row.settings[key] === value) return;
    if (key === "size" || key === "orientation") row.crop = null;
    row.settings[key] = value;
  }
  function validateDocument(d, orderId) {
    if (!plain(d) || d.format !== format || d.version !== 1)
      fail("Nieobsługiwana wersja danych zamówienia.");
    if (
      d.orderId !== orderId ||
      !Array.isArray(d.items) ||
      d.items.length > 10000
    )
      fail("Dane nie pasują do tego zamówienia.");
    const seen = new Set();
    for (const item of d.items) {
      if (
        !plain(item) ||
        !segment(item.file) ||
        !imageName.test(item.file) ||
        seen.has(item.file) ||
        !plain(item.source) ||
        !hashPattern.test(item.source.sha256) ||
        !Number.isSafeInteger(item.source.size) ||
        item.source.size < 0
      )
        fail("Nieprawidłowa lub powtórzona pozycja zamówienia.");
      seen.add(item.file);
      validateSettings(item.settings);
      if (item.crop != null) validateCrop(item.crop);
      if (item.aiPreparation != null) validateAIPreparation(item.aiPreparation);
      for (const r of [item.result, item.aiResult].filter((r) => r != null)) {
        if (
          !plain(r) ||
          (r.status != null && !["generated", "review"].includes(r.status)) ||
          !hashPattern.test(r.sourceSha256) ||
          typeof r.settingsKey !== "string" ||
          (r.cropKey != null && typeof r.cropKey !== "string") ||
          !date(r.generatedAt) ||
          (r.manifestSha256 != null && !hashPattern.test(r.manifestSha256)) ||
          (r.aiImageSha256 != null && !hashPattern.test(r.aiImageSha256)) ||
          (r.paletteFingerprint != null &&
            !hashPattern.test(r.paletteFingerprint)) ||
          (r.approvedAt != null && !date(r.approvedAt)) ||
          !Array.isArray(r.files) ||
          !r.files.length ||
          r.files.length > 100 ||
          !r.files.every(outputPath) ||
          new Set(r.files).size !== r.files.length ||
          !r.files.some((p) => /\.pbn$/i.test(p))
        )
          fail("Nieprawidłowy zapis wyniku zamówienia.");
      }
    }
    return d;
  }
  async function digest(file) {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer(),
    );
    return [...new Uint8Array(bytes)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
  }
  async function readText(handle) {
    try {
      const f = await (await handle.getFileHandle(metadataName)).getFile();
      if (f.size > 4 * 1024 * 1024)
        fail("Plik danych zamówienia jest zbyt duży.");
      return await f.text();
    } catch (e) {
      if (e.name === "NotFoundError") return null;
      throw e;
    }
  }
  async function resultsExist(order, result) {
    if (!result) return false;
    for (const file of result.files) {
      let dir = order.handle;
      const parts = file.split("/");
      try {
        for (const part of parts.slice(0, -1))
          dir = await dir.getDirectoryHandle(part);
        if (!(await (await dir.getFileHandle(parts.at(-1))).getFile()).size)
          return false;
      } catch (_) {
        return false;
      }
    }
    return true;
  }
  function state(row) {
    if (row.error)
      return { key: "error", label: "Do sprawdzenia", reason: row.error };
    if (row.resultIssue)
      return {
        key: "review",
        label: "Sprawdź pliki wyniku",
        reason: row.resultIssue,
      };
    if (row.result) {
      if (
        (row.variant === "ai" &&
          row.result.aiImageSha256 !== row.aiPreparation?.sha256) ||
        row.result.sourceSha256 !== row.source.sha256 ||
        row.result.settingsKey !== settingsKey(row.settings) ||
        paletteChanged(row) ||
        (row.result.cropKey ?? null) !== cropKey(row.crop)
      )
        return {
          key: "stale",
          label: "Wynik nieaktualny",
          reason:
            "Zmieniono zdjęcie, ustawienia lub zawartość palety. Dotychczasowe pliki zachowano.",
        };
      if (!row.outputsExist)
        return {
          key: "review",
          label: "Brak plików wyniku",
          reason:
            "Nie znaleziono wszystkich zapisanych plików. Sprawdź folder wyników.",
        };
      if (row.result.status === "review")
        return {
          key: "review",
          label: "Do poprawy",
          reason:
            "Kontrola jakości zablokowała eksport wzoru. Zapisano projekt i podgląd do edycji.",
        };
      return row.result.approvedAt
        ? {
            key: "approved",
            label: "✓ Zatwierdzone",
            reason:
              "Wynik zaakceptowany. Ponowny eksport będzie wymagał kontroli projektu.",
          }
        : {
            key: "generated",
            label: "✓ Wygenerowane",
            reason: "Zapisany wynik oczekuje oceny wyglądu.",
          };
    }
    return row.settings.size
      ? cropCurrent(row)
        ? {
            key: "cropped",
            label: "✓ Kadr zatwierdzony",
            reason:
              "Kadr przygotowany. Możesz wygenerować zdjęcie lub dodać je do kolejki.",
          }
        : {
            key: "prepared",
            label: "Ustaw kadr",
            reason: "Ustawienia przypisane. Kadr wymaga zatwierdzenia.",
          }
      : {
          key: "pending",
          label: "Wybierz płótno",
          reason: "Przypisz rozmiar dla tego zdjęcia.",
        };
  }
  function displayState(row) {
    if (
      row.variant === "ai" ||
      !["ai", "both"].includes(row.settings.sourceMode)
    )
      return state(row);
    const states = variants(row).map(state);
    if (states.every((s) => s.key === "approved"))
      return {
        key: "approved",
        label: "✓ Warianty zatwierdzone",
        reason: "Każdy wariant ma własną akceptację.",
      };
    if (states.every((s) => ["generated", "approved"].includes(s.key)))
      return {
        key: "generated",
        label: "✓ Warianty wygenerowane",
        reason: "Oceń warianty osobno.",
      };
    return (
      states.find((s) => ["error", "review", "stale"].includes(s.key)) || {
        ...states.at(-1),
        label: `Gotowe warianty: ${states.filter((s) => ["generated", "approved"].includes(s.key)).length}/${states.length}`,
      }
    );
  }
  async function scan(root, { progress = () => {}, check = () => {} } = {}) {
    const directories = [],
      orders = [];
    let rootFiles = 0;
    for await (const [name, handle] of root.entries()) {
      check();
      if (handle.kind === "directory" && !name.startsWith("."))
        directories.push(handle);
      else if (handle.kind === "file" && imageName.test(name)) rootFiles++;
    }
    directories.sort((a, b) =>
      a.name.localeCompare(b.name, "pl", { numeric: true }),
    );
    for (const handle of directories) {
      check();
      const order = {
        handle,
        name: handle.name,
        items: [],
        text: null,
        document: null,
        error: "",
        dirty: false,
      };
      orders.push(order);
      progress(`Odczyt zamówienia ${order.name}…`);
      try {
        order.text = await readText(handle);
        if (order.text !== null) {
          let document;
          try {
            document = JSON.parse(order.text);
          } catch (_) {
            fail("Plik ustawień jest uszkodzony. Zachowano go bez zmian.");
          }
          order.document = validateDocument(document, order.name);
        }
      } catch (e) {
        order.error = `Nie można odczytać ${metadataName}: ${e.message}`;
      }
      const old = new Map(
          (order.document?.items || []).map((v) => [v.file, v]),
        ),
        files = [];
      try {
        for await (const [name, fileHandle] of handle.entries())
          if (fileHandle.kind === "file" && imageName.test(name))
            files.push(fileHandle);
      } catch (e) {
        order.error ||= `Nie można odczytać folderu: ${e.message}`;
      }
      files.sort((a, b) =>
        a.name.localeCompare(b.name, "pl", { numeric: true }),
      );
      for (const fileHandle of files) {
        check();
        const saved = old.get(fileHandle.name),
          row = {
            fileHandle,
            name: fileHandle.name,
            settings: structuredClone(saved?.settings || defaults()),
            result: saved?.result || null,
            aiResult: saved?.aiResult || null,
            aiPreparation: structuredClone(saved?.aiPreparation || null),
            crop: structuredClone(saved?.crop || null),
            source: null,
            file: null,
            outputsExist: false,
            error: order.error,
          };
        order.items.push(row);
        progress(`Odczyt: ${order.name} / ${row.name}`);
        try {
          row.file = await fileHandle.getFile();
          row.source = { sha256: await digest(row.file), size: row.file.size };
          row.outputsExist = await resultsExist(order, row.result);
          row.aiOutputsExist = await resultsExist(order, row.aiResult);
          order.dirty ||=
            !order.error &&
            (!saved || saved.source.sha256 !== row.source.sha256);
        } catch (e) {
          row.error ||= `Nie można odczytać zdjęcia: ${e.message}`;
        }
      }
      order.missing = [...old.keys()].filter(
        (name) => !files.some((f) => f.name === name),
      );
    }
    check();
    return { root, orders, rootFiles };
  }
  function rowNeedsSave(order, row) {
    if (!row.source) return false;
    const saved = order.document?.items.find((r) => r.file === row.name);
    // A newly discovered undecodable file has no usable preparation to save.
    // Preserve real edits/old records, but do not invent an unsaved user draft.
    if (
      row.error &&
      !saved &&
      settingsKey(row.settings) === settingsKey(defaults()) &&
      !row.crop &&
      !row.result
    )
      return false;
    return (
      !saved ||
      saved.source.sha256 !== row.source.sha256 ||
      settingsKey(saved.settings) !== settingsKey(row.settings) ||
      JSON.stringify([
        saved.settings.sourceMode || "source",
        saved.settings.aiProvider || "openai",
        saved.settings.aiModel,
        saved.settings.aiQuality,
        saved.settings.aiAttempt,
      ]) !==
        JSON.stringify([
          row.settings.sourceMode || "source",
          row.settings.aiProvider || "openai",
          row.settings.aiModel,
          row.settings.aiQuality,
          row.settings.aiAttempt,
        ]) ||
      JSON.stringify(saved.aiResult ?? null) !==
        JSON.stringify(row.aiResult ?? null) ||
      JSON.stringify(saved.aiPreparation ?? null) !==
        JSON.stringify(row.aiPreparation ?? null) ||
      JSON.stringify(saved.crop ?? null) !== JSON.stringify(row.crop ?? null) ||
      JSON.stringify(saved.result ?? null) !==
        JSON.stringify(row.result ?? null)
    );
  }
  async function save(
    order,
    { check = () => {}, onlyRow = null, beforeCommit = async () => {} } = {},
  ) {
    check();
    onlyRow = onlyRow ? sourceRow(onlyRow) : null;
    if (order.error) fail("Najpierw wyjaśnij problem danych tego zamówienia.");
    if (onlyRow && !order.items.includes(onlyRow))
      fail("Pozycja nie należy do zamówienia.");
    const rows = onlyRow ? [onlyRow] : order.items;
    if (rows.some((r) => r.error))
      fail("Nie można zapisać zamówienia z nieczytelnym zdjęciem.");
    // Detect replacement/deletion since the scan; never silently overwrite a
    // second session's settings, an unknown format, or changed source bytes.
    if ((await readText(order.handle)) !== order.text)
      fail("Dane zamówienia zmieniły się na dysku. Odczytaj folder ponownie.");
    for (const row of rows)
      if ((await digest(await row.fileHandle.getFile())) !== row.source.sha256)
        fail(
          `Zdjęcie ${row.name} zmieniło się na dysku. Odczytaj folder ponownie.`,
        );
    const entries = new Map(
      (order.document?.items || []).map((r) => [r.file, r]),
    );
    for (const row of rows) {
      validateSettings(row.settings);
      entries.set(row.name, {
        ...entries.get(row.name),
        file: row.name,
        source: structuredClone(row.source),
        settings: structuredClone(row.settings),
        crop: structuredClone(row.crop || null),
        result: structuredClone(row.result ?? null),
        ...(row.aiResult ? { aiResult: structuredClone(row.aiResult) } : {}),
        ...(row.aiPreparation
          ? { aiPreparation: structuredClone(row.aiPreparation) }
          : {}),
      });
    }
    const doc = {
      ...order.document,
      format,
      version: 1,
      orderId: order.name,
      updatedAt: new Date().toISOString(),
      items: [...entries.values()],
    };
    validateDocument(doc, order.name);
    const text = JSON.stringify(doc, null, 2) + "\n",
      file = await order.handle.getFileHandle(metadataName, { create: true });
    let stream;
    try {
      stream = await file.createWritable({ mode: "exclusive" });
      check();
      if ((await readText(order.handle)) !== (order.text ?? ""))
        fail(
          "Dane zamówienia zmieniły się podczas zapisu. Odczytaj folder ponownie.",
        );
      await stream.write(text);
      await beforeCommit();
      check();
      await stream.close();
    } catch (e) {
      try {
        await stream?.abort();
      } catch (_) {}
      throw e;
    }
    order.text = text;
    order.document = doc;
    // A single output publication must not save/discard another photo's draft
    // or be blocked by its decoding failure. Keep its existing disk record.
    order.dirty = onlyRow
      ? order.items.some((r) => rowNeedsSave(order, r))
      : false;
    return doc;
  }
  return {
    variantRow,
    sourceRow,
    contains,
    variants,
    aiOptions,
    aiIdentity,
    validateAIPreparation,
    displayState,
    metadataName,
    format,
    scan,
    save,
    rowNeedsSave,
    state,
    settingsKey,
    paletteState,
    paletteChanged,
    defaults,
    validateDocument,
    validateSettings,
    validateCrop,
    cropCurrent,
    cropKey,
    updateSettings,
    digest,
  };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createOrderFolders };
