// Folder preparation only. Saved completion markers are never export QA.
function createOrderFolders(sizes) {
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
      s.difficulty > 5
    )
      fail("Nieprawidłowe ustawienia zdjęcia.");
    return s;
  }
  const settingsKey = (s) =>
    JSON.stringify([s.size, s.orientation, s.profile, s.difficulty]);
  const date = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));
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
      if (item.result != null) {
        const r = item.result;
        if (
          !plain(r) ||
          !hashPattern.test(r.sourceSha256) ||
          typeof r.settingsKey !== "string" ||
          !date(r.generatedAt) ||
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
    if (row.result) {
      if (
        row.result.sourceSha256 !== row.source.sha256 ||
        row.result.settingsKey !== settingsKey(row.settings)
      )
        return {
          key: "stale",
          label: "Wynik nieaktualny",
          reason:
            "Zmieniono zdjęcie lub ustawienia. Dotychczasowe pliki zachowano.",
        };
      if (!row.outputsExist)
        return {
          key: "review",
          label: "Brak plików wyniku",
          reason:
            "Nie znaleziono wszystkich zapisanych plików. Sprawdź folder wyników.",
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
      ? {
          key: "prepared",
          label: "Ustawienia przypisane",
          reason: "Generowanie kolejki będzie kolejnym etapem.",
        }
      : {
          key: "pending",
          label: "Wybierz płótno",
          reason: "Przypisz rozmiar dla tego zdjęcia.",
        };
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
  async function save(order) {
    if (order.error) fail("Najpierw wyjaśnij problem danych tego zamówienia.");
    if (order.items.some((r) => r.error))
      fail("Nie można zapisać zamówienia z nieczytelnym zdjęciem.");
    // Detect replacement/deletion since the scan; never silently overwrite a
    // second session's settings, an unknown format, or changed source bytes.
    if ((await readText(order.handle)) !== order.text)
      fail("Dane zamówienia zmieniły się na dysku. Odczytaj folder ponownie.");
    for (const row of order.items)
      if ((await digest(await row.fileHandle.getFile())) !== row.source.sha256)
        fail(
          `Zdjęcie ${row.name} zmieniło się na dysku. Odczytaj folder ponownie.`,
        );
    const entries = new Map(
      (order.document?.items || []).map((r) => [r.file, r]),
    );
    for (const row of order.items) {
      validateSettings(row.settings);
      entries.set(row.name, {
        ...entries.get(row.name),
        file: row.name,
        source: row.source,
        settings: structuredClone(row.settings),
        result: row.result,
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
      if ((await readText(order.handle)) !== (order.text ?? ""))
        fail(
          "Dane zamówienia zmieniły się podczas zapisu. Odczytaj folder ponownie.",
        );
      await stream.write(text);
      await stream.close();
    } catch (e) {
      try {
        await stream?.abort();
      } catch (_) {}
      throw e;
    }
    order.text = text;
    order.document = doc;
    order.dirty = false;
    return doc;
  }
  return {
    metadataName,
    format,
    scan,
    save,
    state,
    settingsKey,
    defaults,
    validateDocument,
    validateSettings,
  };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createOrderFolders };
