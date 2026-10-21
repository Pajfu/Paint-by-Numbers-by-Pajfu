// Read-only evidence inspection followed by a transactional appearance approval.
// A hash establishes file identity, never geometric/production QA authority.
function createOrderReview(model) {
  const fail = (text) => {
      throw Error(text);
    },
    hash = /^[a-f0-9]{64}$/,
    basename = /^[a-z0-9-]+\.[a-z0-9]+$/;
  function identity(row) {
    const r = row.result;
    return JSON.stringify([
      row.source,
      model.settingsKey(row.settings),
      model.cropKey(row.crop),
      model.paletteState(row),
      row.variant || "source",
      row.variant === "ai"
        ? [row.aiPreparation?.recipeHash, row.aiPreparation?.sha256]
        : null,
      r && [
        r.status,
        r.sourceSha256,
        r.settingsKey,
        r.cropKey,
        r.generatedAt,
        r.manifestSha256,
        r.files,
      ],
    ]);
  }
  async function metadata(order) {
    const f = await (
      await order.handle.getFileHandle(model.metadataName)
    ).getFile();
    if (f.size > 4 * 1024 * 1024 || (await f.text()) !== order.text)
      fail("Dane zamówienia zmieniły się. Odczytaj folder ponownie.");
  }
  async function json(file, limit) {
    if (file.size > limit) fail("Plik raportu lub manifestu jest zbyt duży.");
    try {
      return JSON.parse(await file.text());
    } catch (_) {
      fail("Nie można odczytać raportu lub manifestu wyniku.");
    }
  }
  async function inspect(
    order,
    row,
    { check = () => {}, progress = () => {} } = {},
    archived = null,
  ) {
    check();
    if (
      order.error ||
      (!archived && row.error) ||
      !(model.contains
        ? model.contains(order, row)
        : order.items.includes(row)) ||
      !row.result
    )
      fail("Brak czytelnego wyniku dla tej pozycji.");
    const key = identity(row),
      r = structuredClone(archived || row.result);
    let settings = structuredClone(row.settings),
      crop = structuredClone(row.crop),
      source = row.source;
    if (!archived) {
      model.validateSettings(settings);
      model.validateCrop(crop);
    }
    if (
      !archived &&
      (!model.cropCurrent(row) ||
        r.sourceSha256 !== row.source.sha256 ||
        r.settingsKey !== model.settingsKey(settings) ||
        r.cropKey !== model.cropKey(crop))
    )
      fail(
        "Wynik nieaktualny: zmieniono zdjęcie, ustawienia lub kadr. Wygeneruj nową wersję.",
      );
    const assertCurrent = async () => {
      check();
      if (
        identity(row) !== key ||
        (!archived &&
          (await model.digest(await row.fileHandle.getFile())) !==
            row.source.sha256)
      )
        fail(
          "Zdjęcie lub wynik zmieniły się podczas sprawdzania. Odczytaj folder ponownie.",
        );
      await metadata(order);
      check();
      if (identity(row) !== key)
        fail("Ustawienia lub wynik zmieniły się podczas sprawdzania.");
    };
    await assertCurrent();
    if (
      !Array.isArray(r.files) ||
      !r.files.length ||
      r.files.length > 100 ||
      new Set(r.files).size !== r.files.length
    )
      fail("Nieprawidłowa lista plików wyniku.");
    const paths = r.files.map((p) =>
        typeof p === "string" ? p.split("/") : [],
      ),
      version = paths[0][1];
    if (
      !/^[a-zA-Z0-9-]+$/.test(version || "") ||
      paths.some(
        (p) =>
          p.length !== 3 ||
          p[0] !== "wyniki" ||
          p[1] !== version ||
          !basename.test(p[2]),
      )
    )
      fail("Pliki nie należą do jednej wersji wyniku.");
    const names = new Set(paths.map((p) => p[2]));
    if (!names.has("wynik.json"))
      fail("Brak manifestu wyniku. Wygeneruj nową wersję.");
    const dir = await (
        await order.handle.getDirectoryHandle("wyniki")
      ).getDirectoryHandle(version),
      manifestFile = await (await dir.getFileHandle("wynik.json")).getFile();
    if (manifestFile.size > 4 * 1024 * 1024)
      fail("Plik manifestu jest zbyt duży.");
    const manifestHash = await model.digest(manifestFile);
    if (
      r.manifestSha256 != null &&
      (!hash.test(r.manifestSha256) || r.manifestSha256 !== manifestHash)
    )
      fail(
        "Manifest zmienił się od wygenerowania wyniku. Zachowano dotychczasowy stan.",
      );
    const m = await json(manifestFile, 4 * 1024 * 1024);
    if (archived) {
      if (!r.manifestSha256)
        fail("Historyczna wersja nie ma przypiętego manifestu.");
      settings = m?.settings;
      crop = m?.crop;
      source = m?.source;
    }
    if (
      !m ||
      m.format !== "pbn-order-result" ||
      m.version !== 1 ||
      m.orderId !== order.name ||
      m.photo !== row.name ||
      (m.variant || "source") !== (row.variant || "source") ||
      (row.variant === "ai" &&
        (m.aiPreparation?.sha256 !== r.aiImageSha256 ||
          (!archived && row.aiPreparation?.sha256 !== r.aiImageSha256))) ||
      !hash.test(source?.sha256) ||
      !Number.isSafeInteger(source?.size) ||
      source.size < 1 ||
      m.source?.sha256 !== source.sha256 ||
      m.source?.size !== source.size ||
      m.source?.sha256 !== r.sourceSha256 ||
      m.generatedAt !== r.generatedAt ||
      !["generated", "review"].includes(m.status) ||
      m.status !== (r.status || "generated") ||
      (m.paletteFingerprint ?? null) !== (r.paletteFingerprint ?? null)
    )
      fail("Manifest nie pasuje do zapisanej pozycji.");
    model.validateSettings(m.settings);
    model.validateCrop(m.crop);
    if (
      model.settingsKey(m.settings) !== model.settingsKey(settings) ||
      model.cropKey(m.crop) !== model.cropKey(crop) ||
      model.settingsKey(m.settings) !== r.settingsKey ||
      model.cropKey(m.crop) !== r.cropKey
    )
      fail("Manifest dotyczy innego kadru lub ustawień.");
    if (!Array.isArray(m.artifacts) || m.artifacts.length !== names.size - 1)
      fail("Niekompletny manifest wyniku.");
    if (
      m.provenance &&
      (m.provenance.kind !== "manual-edit" ||
        !/^[a-zA-Z0-9-]{1,160}$/.test(m.provenance.parentVersion) ||
        !hash.test(m.provenance.parentManifestSha256) ||
        !hash.test(m.provenance.parentProjectSha256))
    )
      fail("Nieprawidłowy zapis pochodzenia wyniku.");
    const files = new Map([["wynik.json", manifestFile]]),
      seen = new Set();
    for (const a of m.artifacts) {
      check();
      if (
        !a ||
        !basename.test(a.name) ||
        !names.has(a.name) ||
        a.name === "wynik.json" ||
        seen.has(a.name) ||
        !Number.isSafeInteger(a.bytes) ||
        a.bytes < 1 ||
        !hash.test(a.sha256)
      )
        fail("Nieprawidłowy wpis w manifeście wyniku.");
      seen.add(a.name);
      progress("Sprawdzanie: " + a.name);
      const f = await (await dir.getFileHandle(a.name)).getFile();
      if (f.size !== a.bytes || (await model.digest(f)) !== a.sha256)
        fail("Plik wyniku zmienił się lub jest niekompletny: " + a.name);
      files.set(a.name, f);
    }
    const original = "oryginal." + row.name.split(".").at(-1).toLowerCase(),
      required = [
        original,
        "projekt.pbn",
        "podglad.png",
        "paleta.json",
        "raport.json",
      ];
    if (m.status === "generated")
      required.push(
        "ukonczony.png",
        "ponumerowany.png",
        "szablon.png",
        "paleta.png",
        "ukonczony.svg",
        "ponumerowany.svg",
        "szablon.svg",
      );
    if (required.some((n) => !files.has(n)))
      fail("Brak wymaganego pliku wyniku.");
    if (row.variant === "ai") {
      model.validateAIPreparation(m.aiPreparation);
      const a = m.artifacts.find((a) => a.name === "zrodlo-ai.png"),
        b = m.artifacts.find((a) => a.name === "wejscie-ai.png");
      if (
        a?.sha256 !== m.aiPreparation.sha256 ||
        b?.sha256 !== m.aiPreparation.inputSha256
      )
        fail("Źródło AI nie odpowiada manifestowi.");
    }
    const sourceArtifact = m.artifacts.find((a) => a.name === original);
    if (
      sourceArtifact.sha256 !== source.sha256 ||
      sourceArtifact.bytes !== source.size
    )
      fail("Zapisany oryginał nie odpowiada zdjęciu zamówienia.");
    const report = await json(files.get("raport.json"), 32 * 1024 * 1024);
    if (
      !report ||
      report.format !== "pbn-order-report" ||
      report.version !== 1 ||
      report.status !== m.status ||
      !report.requested ||
      !report.effective
    )
      fail("Nieprawidłowy raport wyniku.");
    if (
      JSON.stringify(report.provenance ?? null) !==
      JSON.stringify(m.provenance ?? null)
    )
      fail("Raport nie odpowiada pochodzeniu wersji wyniku.");
    model.validateSettings(report.requested);
    if (
      model.settingsKey(report.requested) !== model.settingsKey(settings) ||
      report.effective.size !== settings.size ||
      report.effective.landscape !== crop.landscape
    )
      fail("Raport dotyczy innych ustawień lub płótna.");
    const png = new Uint8Array(
      await files.get("podglad.png").slice(0, 24).arrayBuffer(),
    );
    if (
      png.length !== 24 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => png[i] === v) ||
      String.fromCharCode(...png.slice(12, 16)) !== "IHDR"
    )
      fail("Nieprawidłowy podgląd PNG.");
    const dimensions = new DataView(png.buffer),
      w = dimensions.getUint32(16),
      h = dimensions.getUint32(20);
    if (!w || !h || w > 1400 || h > 1400)
      fail("Nieprawidłowe wymiary podglądu.");
    await assertCurrent();
    return {
      key,
      manifestHash,
      manifest: m,
      report,
      files,
      result: r,
      version,
      historical: !!archived,
      anchored: !archived && r.manifestSha256 === manifestHash,
      paletteVerified: !!r.paletteFingerprint,
      paletteChanged: !archived && !!model.paletteChanged(row),
      canApprove:
        !archived &&
        !model.paletteChanged(row) &&
        m.status === "generated" &&
        r.manifestSha256 === manifestHash,
    };
  }
  async function approve(order, row, viewed, options = {}) {
    const verify = async () => {
      const current = await inspect(order, row, options);
      if (
        !viewed?.canApprove ||
        !current.canApprove ||
        current.key !== viewed.key ||
        current.manifestHash !== viewed.manifestHash
      )
        fail(
          "Wynik zmienił się lub nie może zostać zatwierdzony. Otwórz podgląd ponownie.",
        );
    };
    await verify();
    const previous = row.result;
    row.result = {
      ...structuredClone(previous),
      approvedAt: new Date().toISOString(),
    };
    try {
      await model.save(order, {
        check: options.check,
        onlyRow: row,
        beforeCommit: verify,
      });
    } catch (e) {
      row.result = previous;
      throw e;
    }
    row.resultIssue = "";
    return row.result;
  }
  // Walk only the published, hash-pinned chain. Never scan output directories:
  // a fully written directory can still belong to a canceled metadata commit.
  async function history(order, row, { check = () => {} } = {}) {
    check();
    if (
      order.error ||
      !(model.contains
        ? model.contains(order, row)
        : order.items.includes(row)) ||
      !row.result
    )
      fail("Brak czytelnego wyniku dla tej pozycji.");
    const key = identity(row),
      root = JSON.stringify(row.result),
      entries = [],
      seen = new Set();
    let marker = structuredClone(row.result),
      issue = "";
    const current = async () => {
      check();
      await metadata(order);
      check();
      if (identity(row) !== key || JSON.stringify(row.result) !== root)
        fail("Wynik zmienił się. Otwórz historię ponownie.");
    };
    await current();
    while (marker) {
      check();
      try {
        if (entries.length >= 128)
          fail("Dalsza historia wymaga osobnego odczytu (limit 128 wersji).");
        const paths = marker.files?.map((p) =>
            typeof p === "string" ? p.split("/") : [],
          ),
          version = paths?.[0]?.[1];
        if (
          !Array.isArray(paths) ||
          !paths.length ||
          paths.length > 100 ||
          !/^[a-zA-Z0-9-]{1,160}$/.test(version || "") ||
          seen.has(version) ||
          new Set(marker.files).size !== paths.length ||
          paths.some(
            (p) =>
              p.length !== 3 ||
              p[0] !== "wyniki" ||
              p[1] !== version ||
              !basename.test(p[2]),
          ) ||
          !paths.some((p) => p[2] === "wynik.json") ||
          !hash.test(marker.manifestSha256)
        )
          fail("Brak poprawnego, przypiętego łącza do wcześniejszej wersji.");
        seen.add(version);
        const dir = await (
            await order.handle.getDirectoryHandle("wyniki")
          ).getDirectoryHandle(version),
          file = await (await dir.getFileHandle("wynik.json")).getFile();
        if (file.size > 4 * 1024 * 1024)
          fail("Plik manifestu historii jest zbyt duży.");
        if ((await model.digest(file)) !== marker.manifestSha256)
          fail("Manifest historii zmienił się lub jest niekompletny.");
        const m = await json(file, 4 * 1024 * 1024);
        if (
          m?.format !== "pbn-order-result" ||
          m.version !== 1 ||
          m.orderId !== order.name ||
          m.photo !== row.name ||
          (m.variant || "source") !== (row.variant || "source") ||
          !["generated", "review"].includes(m.status) ||
          m.status !== (marker.status || "generated") ||
          m.generatedAt !== marker.generatedAt ||
          !Number.isFinite(Date.parse(m.generatedAt)) ||
          m.source?.sha256 !== marker.sourceSha256 ||
          !hash.test(marker.sourceSha256) ||
          (marker.approvedAt != null &&
            (!Number.isFinite(Date.parse(marker.approvedAt)) ||
              m.status !== "generated"))
        )
          fail("Manifest historii nie pasuje do zamówienia lub znacznika.");
        model.validateSettings(m.settings);
        model.validateCrop(m.crop);
        if (
          model.settingsKey(m.settings) !== marker.settingsKey ||
          model.cropKey(m.crop) !== marker.cropKey
        )
          fail("Nieprawidłowe ustawienia historycznej wersji.");
        entries.push({
          version,
          result: structuredClone(marker),
          current: entries.length === 0,
        });
        marker = m.previousResult ?? null;
      } catch (e) {
        check();
        issue = "Nie odczytano dalszej historii: " + e.message;
        break;
      }
    }
    await current();
    return { key, entries, issue };
  }
  async function inspectHistorical(order, row, version, options = {}) {
    const chain = await history(order, row, options),
      entry = chain.entries.find((e) => e.version === version && !e.current);
    if (!entry)
      fail("Ta wersja nie należy do potwierdzonej historii zamówienia.");
    if (chain.key !== identity(row))
      fail("Wynik zmienił się podczas odczytu historii.");
    return inspect(order, row, options, entry.result);
  }
  return {
    inspect: (order, row, options) => inspect(order, row, options),
    history,
    inspectHistorical,
    approve,
    key: identity,
  };
}
if (typeof module !== "undefined" && module.exports)
  module.exports = { createOrderReview };
