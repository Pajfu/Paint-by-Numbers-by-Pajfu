const PALETTE_LIBRARY_KEY = "pbn-palette-library";
let paletteLibrary,
  paletteStorageIssue = "",
  paletteDraft,
  paletteDraftId,
  paletteDialogRevision = 0,
  paletteImportRevision = 0;
let orderPaletteFingerprints = new Map();
function orderPaletteState(paletteId) {
  try {
    const selected = paletteLibrary.palettes.find(
      (p) => p.id === (paletteId ?? paletteLibrary.defaultId),
    );
    if (!selected || !selected.p.some((p) => p.on))
      return {
        issue:
          "Wybrana paleta nie jest dostępna lub nie ma włączonych kolorów.",
        fingerprint: null,
      };
    if (!orderPaletteFingerprints.has(selected.id))
      orderPaletteFingerprints.set(
        selected.id,
        PaletteLibrary.fingerprint(selected.p),
      );
    return {
      issue: "",
      fingerprint: orderPaletteFingerprints.get(selected.id),
    };
  } catch (e) {
    return { issue: e.message, fingerprint: null };
  }
}
const paletteDialog = $("palette-settings"),
  pq = (selector) => paletteDialog.querySelector(selector);
function paletteLabs(library) {
  for (const l of library.palettes) for (const p of l.p) p.l = lab(...p.c);
  return library;
}
function ld0() {
  orderPaletteFingerprints.clear();
  paletteLibrary = PaletteLibrary.factory(DEFAULT_PALETTE.colors);
  try {
    const raw = localStorage.getItem(PALETTE_LIBRARY_KEY);
    if (raw)
      paletteLibrary = PaletteLibrary.withFactory(
        JSON.parse(raw),
        DEFAULT_PALETTE.colors,
      );
    else {
      // One-time import of existing local user lists; no project migration.
      const old = JSON.parse(localStorage.getItem("pbn-lists") || "[]");
      if (Array.isArray(old) && old.length) {
        const next = structuredClone(paletteLibrary);
        old.forEach((l) =>
          next.palettes.push({
            id: crypto.randomUUID(),
            n: l.n,
            p: l.p.map((p) => (Array.isArray(p) ? { c: p[0], on: !!p[1] } : p)),
          }),
        );
        next.defaultId =
          next.palettes.find(
            (p) => p.n === localStorage.getItem("pbn-default-list"),
          )?.id || "factory-150";
        paletteLibrary = PaletteLibrary.validate(next);
      }
    }
  } catch (_) {
    paletteStorageIssue =
      "Nie udało się odczytać zapisanych palet. Użyto palety podstawowej; zapisane dane nie zostały nadpisane.";
  }
  paletteLabs(paletteLibrary);
  lists = paletteLibrary.palettes;
  li = Math.max(
    0,
    lists.findIndex((p) => p.id === paletteLibrary.defaultId),
  );
  pal = lists[li].p;
  try {
    excl = new Set(
      JSON.parse(sessionStorage.getItem("pbn-excl") || "[]")
        .filter((v) => /^#[0-9a-f]{6}$/i.test(v))
        .map((v) => v.toLowerCase()),
    );
  } catch (_) {}
}
function save() {
  // Opening a .pbn must never overwrite the operator's library or default.
  if (lists !== paletteLibrary.palettes || paletteStorageIssue) return;
  orderPaletteFingerprints.clear();
  try {
    for (const l of lists) l.id ||= crypto.randomUUID();
    localStorage.setItem(
      PALETTE_LIBRARY_KEY,
      JSON.stringify(PaletteLibrary.validate(paletteLibrary)),
    );
  } catch (_) {
    paletteStorageIssue =
      "Nie udało się zapisać palet. Sprawdź wolne miejsce i ustawienia przeglądarki.";
    msg(paletteStorageIssue);
  }
}
function rls() {
  const o = $("ls");
  o.replaceChildren();
  lists.forEach((l, i) =>
    o.add(
      new Option(
        l.n + (l.id === paletteLibrary.defaultId ? " ★ (domyślna)" : ""),
        i,
      ),
    ),
  );
  o.value = li;
}
function sel(i) {
  if (!lists[i]) return;
  li = i;
  pal = lists[li].p;
  rls();
  rp();
}
function defaultOrderPalette(paletteId = null) {
  const l = paletteLibrary.palettes.find(
    (p) => p.id === (paletteId ?? paletteLibrary.defaultId),
  );
  if (!l)
    throw Error(
      "Wybrana paleta nie jest dostępna. Wybierz inną paletę dla zdjęcia.",
    );
  if (!l.p.some((p) => p.on))
    throw Error("Wybrana paleta nie ma włączonych kolorów.");
  return { id: l.id, n: l.n, p: PaletteLibrary.colors(l.p) };
}
function commitPaletteLibrary(next, selectId) {
  const normalized = PaletteLibrary.validate(next),
    usingLibrary = lists === paletteLibrary.palettes,
    activeId = usingLibrary ? lists[li]?.id : null;
  // Persist before changing memory: a failed write does not claim success.
  try {
    localStorage.setItem(PALETTE_LIBRARY_KEY, JSON.stringify(normalized));
  } catch (_) {
    throw Error(
      "Nie udało się zapisać palet. Sprawdź wolne miejsce i ustawienia przeglądarki.",
    );
  }
  paletteLibrary = paletteLabs(normalized);
  orderPaletteFingerprints.clear();
  paletteStorageIssue = "";
  if (usingLibrary || selectId) {
    lists = paletteLibrary.palettes;
    sel(
      Math.max(
        0,
        lists.findIndex((p) => p.id === (selectId || activeId)),
      ),
    );
  } else rls();
  syncOrderPreparationView();
}
function paletteNotice(text, error = false) {
  pq("[data-palette-notice]").textContent = text;
  pq("[data-palette-notice]").classList.toggle("palette-error", error);
}
function paletteAction(work) {
  if (operationBusy || orderPreparation.busy) return;
  try {
    work();
  } catch (e) {
    paletteNotice(e.message, true);
  }
}
function loadPaletteDraft(id) {
  paletteDraftId = id;
  paletteDraft = structuredClone(
    paletteLibrary.palettes.find((p) => p.id === id),
  );
  const select = pq("[data-palette-list]"),
    def = pq("[data-palette-default]");
  select.replaceChildren();
  def.replaceChildren();
  for (const p of paletteLibrary.palettes) {
    select.add(new Option(p.n, p.id));
    def.add(new Option(p.n, p.id));
  }
  select.value = id;
  def.value = paletteLibrary.defaultId;
  pq("[data-palette-name]").value = paletteDraft.n;
  pq("[data-palette-paste]").value = "";
  pq("[data-palette-delete]").disabled =
    id === "factory-150" || id === paletteLibrary.defaultId;
  pq("[data-palette-reset]").hidden = id !== "factory-150";
  renderPaletteDraft();
}
function renderPaletteDraft() {
  const rows = pq("[data-palette-rows]");
  rows.replaceChildren();
  paletteDraft.p.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "palette-color-row";
    const field = (type, label, value) => {
      const input = document.createElement("input");
      input.type = type;
      input.setAttribute("aria-label", `${label}, kolor ${i + 1}`);
      if (type === "checkbox") input.checked = value;
      else input.value = value;
      row.append(input);
      return input;
    };
    const on = field("checkbox", "Włączony", p.on),
      picker = field("color", "Próbnik", hex(p.c)),
      rgb = field("text", "HEX", hex(p.c)),
      code = field("text", "Kod farby", p.code || ""),
      name = field("text", "Nazwa koloru", p.name || "");
    rgb.maxLength = 7;
    code.maxLength = 50;
    name.maxLength = 100;
    code.placeholder = "Kod";
    name.placeholder = "Nazwa koloru";
    on.onchange = () => {
      p.on = on.checked;
    };
    const setRGB = (value) => {
      if (!/^#[0-9a-f]{6}$/i.test(value)) {
        rgb.setCustomValidity("Podaj HEX, np. #AABBCC.");
        return false;
      }
      rgb.setCustomValidity("");
      p.c = [1, 3, 5].map((n) => parseInt(value.slice(n, n + 2), 16));
      picker.value = value;
      rgb.value = value.toUpperCase();
      return true;
    };
    rgb.oninput = () => setRGB(rgb.value.trim());
    picker.oninput = () => setRGB(picker.value);
    code.oninput = () => {
      p.code = code.value;
    };
    name.oninput = () => {
      p.name = name.value;
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Usuń kolor ${i + 1}`);
    remove.onclick = () => {
      paletteDraft.p.splice(i, 1);
      renderPaletteDraft();
    };
    row.append(remove);
    rows.append(row);
  });
  pq("[data-palette-count]").textContent =
    `${paletteDraft.p.length} / 250 kolorów`;
}
function draftDirty() {
  const values = (p) =>
    p.map(({ id, c, on, name, code }) => ({ id, c, on, name, code }));
  return (
    pq("[data-palette-paste]").value.trim() ||
    pq("[data-palette-name]").value !== paletteDraft.n ||
    pq("[data-palette-rows] input:invalid") ||
    JSON.stringify(values(paletteDraft.p)) !==
      JSON.stringify(
        values(paletteLibrary.palettes.find((p) => p.id === paletteDraftId).p),
      )
  );
}
function mayDiscardPaletteDraft() {
  return !draftDirty() || confirm("Odrzucić niezapisane zmiany tej palety?");
}
function initPaletteManager() {
  document.querySelectorAll("[data-open-palettes]").forEach((b) => {
    b.onclick = () => {
      if (operationBusy || orderPreparation.busy) return;
      paletteDialogRevision++;
      loadPaletteDraft(paletteLibrary.defaultId);
      paletteNotice(
        paletteStorageIssue ||
          "Zmiany dotyczą kolejnych generacji. Gotowy obraz zachowuje swoje kolory.",
        !!paletteStorageIssue,
      );
      paletteDialog.showModal();
    };
  });
  const close = () => {
    if (mayDiscardPaletteDraft()) {
      paletteDialogRevision++;
      paletteDialog.close();
    }
  };
  pq("[data-palette-close]").onclick = close;
  paletteDialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  pq("[data-palette-list]").onchange = (e) =>
    paletteAction(() => {
      if (!mayDiscardPaletteDraft()) {
        e.target.value = paletteDraftId;
        return;
      }
      loadPaletteDraft(e.target.value);
      paletteNotice("");
    });
  pq("[data-palette-default]").onchange = (e) =>
    paletteAction(() => {
      const value = e.target.value;
      try {
        commitPaletteLibrary(
          { ...paletteLibrary, defaultId: value },
          lists === paletteLibrary.palettes ? value : undefined,
        );
        paletteNotice(
          "Zapisano domyślną paletę dla zwykłego generowania i automatyzacji.",
        );
      } finally {
        e.target.value = paletteLibrary.defaultId;
        pq("[data-palette-delete]").disabled =
          paletteDraftId === "factory-150" ||
          paletteDraftId === paletteLibrary.defaultId;
      }
    });
  pq("[data-palette-save]").onclick = () =>
    paletteAction(() => {
      if (!pq("[data-palette-form]").reportValidity()) return;
      const next = structuredClone(paletteLibrary);
      next.palettes[next.palettes.findIndex((p) => p.id === paletteDraftId)] = {
        ...paletteDraft,
        n: pq("[data-palette-name]").value,
      };
      commitPaletteLibrary(next);
      loadPaletteDraft(paletteDraftId);
      paletteNotice("Zapisano nazwę i kolory palety.");
    });
  const copy = (source, suffix) => {
    const next = structuredClone(paletteLibrary),
      id = crypto.randomUUID();
    let n = (source.n.slice(0, 80) || "Nowa paleta") + suffix,
      count = 2;
    while (
      next.palettes.some(
        (p) => p.n.toLocaleLowerCase("pl") === n.toLocaleLowerCase("pl"),
      )
    )
      n = source.n.slice(0, 75) + suffix + " " + count++;
    next.palettes.push({ id, n, p: source.p });
    commitPaletteLibrary(next);
    loadPaletteDraft(id);
    paletteNotice("Utworzono paletę. Możesz zmienić jej nazwę i kolory.");
  };
  pq("[data-palette-new]").onclick = () =>
    paletteAction(() => {
      if (mayDiscardPaletteDraft()) copy({ n: "Nowa paleta", p: [] }, "");
    });
  pq("[data-palette-copy]").onclick = () =>
    paletteAction(() => {
      if (mayDiscardPaletteDraft())
        copy(
          paletteLibrary.palettes.find((p) => p.id === paletteDraftId),
          " (kopia)",
        );
    });
  pq("[data-palette-current]").onclick = () =>
    paletteAction(() => {
      if (mayDiscardPaletteDraft())
        copy({ n: lists[li].n, p: pal }, " (z generatora)");
    });
  pq("[data-palette-import]").onclick = () => pq("[data-palette-file]").click();
  pq("[data-palette-file]").onchange = async (event) => {
    const file = event.target.files[0],
      draftId = paletteDraftId,
      session = paletteDialogRevision,
      request = ++paletteImportRevision;
    event.target.value = "";
    if (!file || operationBusy || orderPreparation.busy) return;
    try {
      if (file.size > 1e6) throw Error("Paleta przekracza 1 MB.");
      const value = JSON.parse(await file.text());
      if (
        !paletteDialog.open ||
        paletteDraftId !== draftId ||
        session !== paletteDialogRevision ||
        request !== paletteImportRevision ||
        operationBusy ||
        orderPreparation.busy
      )
        return;
      if (value.format !== "pbn-palette" || value.version !== 1)
        throw Error("Nieprawidłowy format palety JSON.");
      const p = PaletteLibrary.colors(value.colors),
        n = PaletteLibrary.name(
          value.name || file.name.replace(/\.json$/i, ""),
        );
      if (!p.length) throw Error("Importowana paleta jest pusta.");
      if (mayDiscardPaletteDraft()) copy({ n, p }, "");
    } catch (e) {
      if (
        paletteDialog.open &&
        session === paletteDialogRevision &&
        request === paletteImportRevision
      )
        paletteNotice(
          e instanceof SyntaxError
            ? "Nieprawidłowy plik JSON palety."
            : e.message,
          true,
        );
    }
  };
  pq("[data-palette-delete]").onclick = () =>
    paletteAction(() => {
      if (
        paletteDraftId === "factory-150" ||
        paletteDraftId === paletteLibrary.defaultId
      )
        throw Error(
          "Najpierw wybierz inną domyślną paletę. Paletę podstawową można przywrócić, ale nie usunąć.",
        );
      if (!confirm("Usunąć paletę „" + paletteDraft.n + "”?")) return;
      commitPaletteLibrary({
        ...paletteLibrary,
        palettes: paletteLibrary.palettes.filter(
          (p) => p.id !== paletteDraftId,
        ),
      });
      loadPaletteDraft(paletteLibrary.defaultId);
      paletteNotice("Usunięto paletę.");
    });
  pq("[data-palette-reset]").onclick = () =>
    paletteAction(() => {
      if (
        !confirm("Przywrócić fabryczną nazwę i 150 kolorów palety podstawowej?")
      )
        return;
      const next = structuredClone(paletteLibrary);
      next.palettes[next.palettes.findIndex((p) => p.id === "factory-150")] =
        PaletteLibrary.factory(DEFAULT_PALETTE.colors).palettes[0];
      commitPaletteLibrary(next);
      loadPaletteDraft("factory-150");
      paletteNotice("Przywrócono paletę podstawową.");
    });
  pq("[data-palette-use]").onclick = () =>
    paletteAction(() => {
      if (!mayDiscardPaletteDraft()) return;
      lists = paletteLibrary.palettes;
      sel(lists.findIndex((p) => p.id === paletteDraftId));
      loadPaletteDraft(paletteDraftId);
      paletteNotice(
        "Wybrano paletę do następnej zwykłej generacji. Domyślna paleta automatyzacji pozostaje wskazana powyżej.",
      );
    });
  pq("[data-palette-add]").onclick = () =>
    paletteAction(() => {
      const text = pq("[data-palette-paste]"),
        parsed = [];
      for (const line of text.value
        .split(/[\r\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)) {
        const h = line.match(/^#?([0-9a-f]{6})$/i),
          rgb = line.match(
            /^(\d{1,3})\s*[,; ]\s*(\d{1,3})\s*[,; ]\s*(\d{1,3})$/,
          );
        if (!h && !rgb)
          throw Error("Wpisz po jednym HEX lub RGB w każdym wierszu.");
        parsed.push({
          c: h
            ? [0, 2, 4].map((n) => parseInt(h[1].slice(n, n + 2), 16))
            : rgb.slice(1).map(Number),
          on: true,
        });
      }
      if (!parsed.length) throw Error("Najpierw wklej kolory do dodania.");
      paletteDraft.p = PaletteLibrary.colors([...paletteDraft.p, ...parsed]);
      text.value = "";
      renderPaletteDraft();
      paletteNotice("Dodano kolory do edycji. Kliknij Zapisz paletę.");
    });
}
