const editorSnapshotViews = new WeakMap();
const editorViewByteBudget = 64 * 1024 * 1024;
function trimEditorViews(snapshots = [...hist, ...redoStack]) {
  // Only evict derived acceleration data. Compressed Undo/Redo is retained and
  // restores through the ordinary full validation path after eviction.
  const buffers = new Set(),
    seen = new Set();
  let bytes = 0;
  function count(value) {
    if (typeof value === "string") {
      bytes += value.length * 2;
      return;
    }
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (ArrayBuffer.isView(value)) {
      if (!buffers.has(value.buffer)) {
        buffers.add(value.buffer);
        bytes += value.buffer.byteLength;
      }
    } else if (value instanceof ArrayBuffer) {
      if (!buffers.has(value)) {
        buffers.add(value);
        bytes += value.byteLength;
      }
    } else {
      bytes += Array.isArray(value)
        ? value.length * 8
        : Object.keys(value).length * 24;
      for (const child of Object.values(value)) count(child);
    }
  }
  for (const snapshot of [...snapshots].reverse()) {
    const view = editorSnapshotViews.get(snapshot);
    if (!view) continue;
    count(view);
    if (bytes > editorViewByteBudget) editorSnapshotViews.delete(snapshot);
  }
}
// File payloads are only candidates. They never become an in-memory QA cache.
const importedContourCaches = new WeakMap();
const orderProjectOrigins = new WeakMap();
let projectOpeningTiming = null;
const editedPaintings = new WeakSet();
let paintingRevision = 0,
  savedPainting = null;
function paintingUnsaved() {
  return (
    !!R &&
    (editedPaintings.has(R) ||
      hist.length > 0 ||
      redoStack.length > 0 ||
      R.editorPending) &&
    (savedPainting?.result !== R || savedPainting.revision !== paintingRevision)
  );
}
function paintingSaved() {
  savedPainting = { result: R, revision: paintingRevision };
}
function confirmPaintingReplacement() {
  return (
    !paintingUnsaved() ||
    confirm(
      "Bieżący wzór ma niezapisane zmiany. Zastąpić go? Wybierz Anuluj, aby najpierw zapisać projekt .pbn.",
    )
  );
}
async function projectDigest(value) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
function projectPreview() {
  if (!R?.geometry || !R.a || !R.labels) return null;
  const image = paint(R, Math.min(1, 1400 / Math.max(R.W, R.H)), "pnt");
  return {
    version: 1,
    width: image.width,
    height: image.height,
    data: image.toDataURL("image/png"),
  };
}
function validProjectPreview(preview) {
  if (
    preview?.version !== 1 ||
    typeof preview.data !== "string" ||
    preview.data.length > 8e6 ||
    !preview.data.startsWith("data:image/png;base64,") ||
    ![preview.width, preview.height].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 1400,
    )
  )
    return false;
  try {
    const bytes = Uint8Array.from(atob(preview.data.slice(22, 66)), (c) =>
      c.charCodeAt(0),
    );
    const header = new DataView(bytes.buffer);
    return (
      [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v) &&
      header.getUint32(12) === 0x49484452 &&
      header.getUint32(16) === preview.width &&
      header.getUint32(20) === preview.height
    );
  } catch (_) {
    return false;
  }
}
async function showProjectOpeningPreview(preview, token) {
  if (!validProjectPreview(preview)) return false;
  try {
    const image = await cancellable(loadDataImage(preview.data));
    checkOperation(token);
    image.alt = "Podgląd zapisanego wzoru — trwa przygotowanie edycji";
    $("project-opening-image").replaceChildren(image);
    $("project-opening-preview").hidden = false;
    $("workspace").classList.add("opening-project");
    await tick();
    checkOperation(token);
    if (projectOpeningTiming)
      projectOpeningTiming.previewMs =
        performance.now() - projectOpeningTiming.started;
    return true;
  } catch (error) {
    checkOperation(token);
    return false;
  }
}
function hideProjectOpeningPreview() {
  $("project-opening-preview").hidden = true;
  $("project-opening-image").replaceChildren();
  $("workspace").classList.remove("opening-project");
}
const editorViewKeys = [
  "a",
  "geometry",
  "labels",
  "extraLabels",
  "num",
  "cnt",
  "used",
  "quality",
  "adaptiveState",
  "_adaptiveBaselineKey",
  "smoothingStatus",
];
function editSnapshot() {
  const snapshot = {
    cm: packByteMap(R.cm),
    protect: packByteMap(R.protect),
    pal: structuredClone(R.pal),
    numberById: { ...R.numberById },
    labelOverrides: structuredClone(R.labelOverrides || {}),
    minFontPt: R.minFontPt,
    brushMm: R.brushMm,
    smoothing: R.smoothing,
    toleranceMm: R.toleranceMm,
    productionRepair: structuredClone(R.productionRepair || null),
    repairState: structuredClone(R.repairState || null),
    repairReferenceCM: packByteMap(R.repairReferenceCM),
    repairBlocked: structuredClone(R.repairBlocked || {}),
    settings: structuredClone(R.settings || {}),
    editorPending: !!R.editorPending,
    editorShapePending: !!R.editorShapePending,
    editorPartition: packByteMap(R.editorPartition),
  };
  editorSnapshotViews.set(
    snapshot,
    Object.fromEntries(editorViewKeys.map((k) => [k, R[k]])),
  );
  trimEditorViews([...hist, ...redoStack, snapshot]);
  return snapshot;
}
function rememberEdit() {
  editedPaintings.add(R);
  paintingRevision++;
  hist.push(editSnapshot());
  if (hist.length > 20) hist.shift();
  redoStack = [];
}
// Keep the last validated picture live while the edited raster receives fresh
// adaptive curves. Editing must not run automatic region/paintability repair.
function publishEditorResult(candidate, commit, preview = false) {
  if (!R || operationBusy) return;
  const previous = R,
    publish = () => {
      if (R !== previous) throw Error("Obraz zmienił się podczas edycji.");
      commit();
      Object.assign(R, candidate);
      editedPaintings.add(R);
      paintingRevision++;
      for (const [id, key] of [
        ["smoothing", "smoothing"],
        ["tolerance-mm", "toleranceMm"],
        ["min-font-pt", "minFontPt"],
        ["brush-mm", "brushMm"],
      ])
        if (R[key] !== undefined) $(id).value = R[key];
      rpv();
    };
  if (preview) {
    publish();
    return;
  }
  if (!candidate.editorPending && candidate.smoothing !== "adaptive") {
    rf(candidate);
    publish();
    return;
  }
  return exclusive(async (token) => {
    try {
      await prepareEditorState(candidate, token);
      checkOperation(token);
      if (candidate.adaptiveError && candidate.toleranceMm > 0)
        throw Error(
          "Nie udało się wygładzić edycji: " + candidate.adaptiveError,
        );
      publish();
      msg("Edycja gotowa; kontury i numery przeliczone.");
    } finally {
      // A cancelled/failed picker must display the paint still in the picture.
      if (R === previous) refreshColorPanel();
    }
  }, "Aktualizacja konturów po edycji");
}
function editorColorPreview(candidate, base) {
  candidate.pal.forEach((p) => {
    p.id ||= "paint-" + hex(p.c).slice(1);
    p.l ||= lab(...p.c);
  });
  candidate.numberById = PBN.stableNumbers(candidate.pal, candidate.numberById);
  candidate.num = Object.fromEntries(
    candidate.pal.map((p, i) => [i, candidate.numberById[p.id]]),
  );
  candidate.cnt = new Array(candidate.pal.length).fill(0);
  for (const c of candidate.cm) candidate.cnt[c]++;
  const firstById = new Map();
  candidate.pal.forEach((paint, i) => {
    if (!candidate.cnt[i]) return;
    if (firstById.has(paint.id)) {
      candidate.cnt[firstById.get(paint.id)] += candidate.cnt[i];
      candidate.cnt[i] = 0;
    } else firstById.set(paint.id, i);
  });
  candidate.used = candidate.cnt
    .map((n, i) => (n ? i : -1))
    .filter((i) => i >= 0)
    .sort((a, b) => candidate.num[a] - candidate.num[b]);
  candidate.a = {
    ...base.a,
    fields: base.a.fields.map((f) => ({
      ...f,
      color: candidate.cm[base.a.pos[f.id]],
    })),
  };
  candidate.geometry = base.geometry;
  candidate.labels = base.labels.map((l) => ({
    ...l,
    text: String(candidate.num[candidate.a.fields[l.r].color]),
  }));
  candidate.extraLabels = (base.extraLabels || []).map((l) => ({
    ...l,
    text: String(candidate.num[candidate.a.fields[l.r].color]),
  }));
  candidate.editorPending = true;
  candidate.editorPartition = base.editorPartition || base.cm;
}
async function prepareEditorState(candidate, token) {
  if (candidate.editorPending && candidate.editorPartition) {
    const base = {
      ...candidate,
      cm: candidate.editorPartition,
      editorPending: false,
    };
    delete base.editorPartition;
    rf(base);
    for (const field of base.a.fields) {
      const color = candidate.cm[base.a.pos[field.id]];
      for (let q = base.a.off[field.id]; q < base.a.off[field.id + 1]; q++)
        if (candidate.cm[base.a.od[q]] !== color)
          throw Error(
            "Nieprawidłowa mapa robocza edycji: niezgodny podział pól.",
          );
    }
    await prepareAdaptiveContours(base, token);
    checkOperation(token);
    editorColorPreview(candidate, base);
  } else {
    rf(candidate);
    await prepareAdaptiveContours(candidate, token);
  }
}
async function finishEditorEdits() {
  if (!resultMatchesFrame()) return false;
  if (!R.editorPending) return true;
  if (operationBusy) return false;
  const previous = R;
  let completed = false;
  await exclusive(async (token) => {
    const started = performance.now(),
      candidate = {
        ...previous,
        editorPending: false,
        editorShapePending: false,
        labelOverrides: {},
      };
    delete candidate.editorPartition;
    const next = PBN.facets(
      candidate.cm,
      candidate.W,
      candidate.H,
      candidate.pri,
    );
    for (const [id, label] of Object.entries(previous.labelOverrides || {})) {
      const pixel = previous.a.pos[+id];
      if (pixel !== undefined)
        candidate.labelOverrides[next.id[pixel]] ||= { ...label };
    }
    rf(candidate);
    await prepareAdaptiveContours(candidate, token);
    checkOperation(token);
    if (
      candidate.smoothing === "adaptive" &&
      candidate.adaptiveError &&
      candidate.toleranceMm > 0
    )
      throw Error("Nie udało się wygładzić edycji: " + candidate.adaptiveError);
    productionReady(candidate, true);
    if (R !== previous)
      throw Error("Obraz zmienił się podczas kontroli edycji.");
    candidate.editorTiming = {
      totalMs: performance.now() - started,
      contours: candidate.adaptiveState?.report.timings,
    };
    Object.assign(R, candidate);
    delete R.editorPartition;
    rpv();
    completed = true;
    msg("Edycja przeliczona; sprawdź końcowy podgląd i ocenę wzoru.");
  }, "Zakończenie edycji");
  return completed;
}
$("finish-edit").onclick = () => finishEditorEdits();
function editResult(mutate, deferColor = false) {
  if (!resultMatchesFrame() || operationBusy) return;
  const candidate = {
    ...R,
    cm: R.cm.slice(),
    pal: structuredClone(R.pal),
    protect: R.protect?.slice(),
    numberById: R.numberById ? { ...R.numberById } : undefined,
    labelOverrides: structuredClone(R.labelOverrides || {}),
  };
  mutate(candidate);
  if (deferColor) editorColorPreview(candidate, R);
  return publishEditorResult(candidate, rememberEdit, deferColor);
}
function restoreEdit(s, commit = () => {}) {
  if (!resultMatchesFrame()) return;
  const candidate = {
    ...R,
    ...s,
    cm: unpackByteMap(s.cm),
    protect: unpackByteMap(s.protect),
    repairReferenceCM: unpackByteMap(s.repairReferenceCM),
    pal: structuredClone(s.pal),
    numberById: s.numberById ? { ...s.numberById } : undefined,
    labelOverrides: structuredClone(s.labelOverrides || {}),
    editorPartition: unpackByteMap(s.editorPartition),
  };
  const view = editorSnapshotViews.get(s);
  if (view) Object.assign(candidate, view);
  return publishEditorResult(candidate, commit, !!view);
}
const projectImageURLs = new WeakMap();
function imageURL(source) {
  if (!source) return null;
  // Native decoded files are immutable in our workflow. Never cache mutable
  // canvases (AI/crop/fixtures may redraw those without replacing the object).
  const key =
    source instanceof HTMLImageElement ? source.currentSrc || source.src : null;
  const cached = key && projectImageURLs.get(source);
  if (cached?.key === key) return cached.data;
  const c = document.createElement("canvas");
  c.width = source.naturalWidth || source.width;
  c.height = source.naturalHeight || source.height;
  try {
    c.getContext("2d").drawImage(source, 0, 0);
    const data = c.toDataURL("image/png");
    if (key) projectImageURLs.set(source, { key, data });
    return data;
  } finally {
    c.width = c.height = 1;
  }
}
function projectBlob(project = projectData()) {
  const blob = new Blob([JSON.stringify(project)], {
    type: "application/json",
  });
  if (blob.size > 250 * 1024 * 1024)
    throw Error(
      "Projekt przekracza limit odczytu 250 MB. Zmniejsz zdjęcie źródłowe przed zapisaniem; bieżąca praca pozostaje otwarta.",
    );
  return blob;
}
function loadDataImage(url) {
  return new Promise((resolve, reject) => {
    if (!url) return resolve(null);
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(url))
      return reject(Error("Nieprawidłowy obraz projektu"));
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(Error("Nie można odczytać obrazu projektu"));
    i.src = url;
  });
}
function resultData(r, packed = false) {
  if (!r) return null;
  ExportProvenance.ensure(r);
  if (!r.editorPending) refreshSemanticWarnings(r);
  const keys = [
    "exportOrigin",
    "W",
    "H",
    "px",
    "seed",
    "size",
    "land",
    "nc",
    "dt",
    "nf",
    "feat",
    "mode",
    "brushMm",
    "toleranceMm",
    "smoothing",
    "repeatLobeNumbers",
    "fieldBudget",
    "minFontPt",
    "productionRepair",
    "neckRepair",
    "tailRepair",
    "repairState",
    "stats",
    "generationTiming",
    "settings",
    "editorPending",
    "editorShapePending",
    "editorTiming",
    "pal",
    "availablePalette",
    "semanticWarnings",
    "semanticEvidence",
    "numberById",
    "labelOverrides",
    "frameKey",
  ];
  const o = Object.fromEntries(keys.map((k) => [k, r[k]]));
  o.exportOrigin = ExportProvenance.copyIdentity(r.exportOrigin);
  if (
    !r.editorPending &&
    r.smoothing === "adaptive" &&
    r.adaptiveState?.key === r._adaptiveBaselineKey &&
    r.adaptiveState?.projectCache
  )
    o.contourCache = structuredClone(r.adaptiveState.projectCache);
  if (r.sourceRGB) {
    let binary = "";
    for (let i = 0; i < r.sourceRGB.length; i += 32768)
      binary += String.fromCharCode(...r.sourceRGB.subarray(i, i + 32768));
    o.sourceRGB64 = btoa(binary);
  }
  for (const k of [
    "cm",
    "pri",
    "protect",
    "originalCM",
    "repairReferenceCM",
    "editorPartition",
  ])
    if (r[k]) o[k] = packed ? byteMapJSON(r[k]) : Array.from(r[k]);
  return o;
}
function projectData() {
  const current = resultMatchesFrame() ? R : null,
    source = imageURL(orig),
    original = orig === orig0 ? source : imageURL(orig0),
    snapshotJSON = (s) => ({
      ...s,
      cm: byteMapJSON(s.cm),
      protect: byteMapJSON(s.protect),
      repairReferenceCM: byteMapJSON(s.repairReferenceCM),
      editorPartition: byteMapJSON(s.editorPartition),
    });
  return {
    format: "pbn-project",
    version: 3,
    engine: APP_VERSION,
    attribution: exportAttribution(current),
    ...(current && orderProjectOrigins.has(current)
      ? { orderOrigin: copyOrderProjectOrigin(orderProjectOrigins.get(R)) }
      : {}),
    preview: current ? projectPreview() : null,
    controls: captureInput().controls,
    source,
    original: original === source ? null : original,
    background: imageURL(bgimg),
    crop: { ...crop },
    rot,
    fx,
    fy,
    palettes: lists,
    activePalette: li,
    excluded: [...excl],
    result: resultData(current, true),
    history: current ? hist.map(snapshotJSON) : [],
    redo: current ? redoStack.map(snapshotJSON) : [],
  };
}
function validatePalette(p) {
  if (!Array.isArray(p) || p.length > 250)
    throw Error("Paleta musi zawierać maksymalnie 250 kolorów.");
  for (const c of p)
    if (
      !c ||
      !Array.isArray(c.c) ||
      c.c.length !== 3 ||
      c.c.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
    )
      throw Error("Nieprawidłowy RGB palety.");
  const paintIds = new Map();
  for (const color of p) {
    if (
      color.id != null &&
      (typeof color.id !== "string" || color.id.length > 200)
    )
      throw Error("Nieprawidłowy identyfikator farby.");
    const id = color.id || "paint-" + hex(color.c).slice(1),
      rgb = hex(color.c);
    if (paintIds.has(id) && paintIds.get(id) !== rgb)
      throw Error(
        "Ten sam identyfikator farby ma różne kolory RGB. Popraw paletę.",
      );
    paintIds.set(id, rgb);
  }
  return p.map((c) => ({
    ...c,
    l: lab(...c.c),
    on: c.on !== false,
    name: String(c.name || "").slice(0, 100),
    code: String(c.code || "").slice(0, 50),
  }));
}
function decodeResult(r) {
  if (!r) return null;
  if (r.exportOrigin != null)
    r.exportOrigin = ExportProvenance.copyIdentity(r.exportOrigin);
  // A file cannot provide a trusted worker result or its validation cache.
  // Rebuild geometry and revalidate the selected mode after deserialization.
  delete r.adaptiveState;
  delete r._adaptiveBaselineKey;
  delete r.adaptiveError;
  const savedCurves = r.contourCache;
  delete r.contourCache;
  if (r.generationTiming) {
    const keys = [
      "buildMs",
      "preparationMs",
      "finalizeMs",
      "previewMs",
      "totalMs",
    ];
    if (
      keys.some(
        (k) =>
          !Number.isFinite(r.generationTiming[k]) || r.generationTiming[k] < 0,
      )
    )
      delete r.generationTiming;
    else {
      const contours = r.generationTiming.contours;
      r.generationTiming = Object.fromEntries(
        keys.map((k) => [k, r.generationTiming[k]]),
      );
      if (
        contours &&
        typeof contours === "object" &&
        Object.values(contours).every((v) => Number.isFinite(v) && v >= 0)
      )
        r.generationTiming.contours = { ...contours };
    }
  }
  if (
    !Number.isInteger(r.W) ||
    !Number.isInteger(r.H) ||
    r.W < 1 ||
    r.H < 1 ||
    r.W * r.H > 10000000 ||
    !SZ[r.size] ||
    !Number.isFinite(r.px) ||
    r.px <= 0
  )
    throw Error("Nieprawidłowe wymiary projektu.");
  if (r.land !== undefined && typeof r.land !== "boolean")
    throw Error("Nieprawidłowa orientacja projektu.");
  for (const [key, min, max] of [
    ["minFontPt", 4, 12],
    ["brushMm", 0.2, 10],
    ["toleranceMm", 0, 1.2],
  ])
    if (
      r[key] !== undefined &&
      (!Number.isFinite(r[key]) || r[key] < min || r[key] > max)
    )
      throw Error("Nieprawidłowy parametr fizyczny projektu: " + key);
  r.pal = validatePalette(r.pal);
  if (r.numberById !== undefined) {
    if (
      !r.numberById ||
      typeof r.numberById !== "object" ||
      Array.isArray(r.numberById)
    )
      throw Error("Nieprawidłowe numery farb.");
    if (
      Object.values(r.numberById).some(
        (n) => !Number.isInteger(n) || n < 1 || n >= 100000,
      )
    )
      throw Error("Nieprawidłowy zapis numerów farb.");
    const seen = new Set();
    for (const id of new Set(
      r.pal.map((p) => p.id || "paint-" + hex(p.c).slice(1)),
    )) {
      const number = r.numberById[id];
      if (number === undefined) continue;
      if (
        !Number.isInteger(number) ||
        number < 1 ||
        number >= 100000 ||
        seen.has(number)
      )
        throw Error("Różne farby muszą mieć różne poprawne numery.");
      seen.add(number);
    }
  }
  if (r.availablePalette)
    r.availablePalette = validatePalette(r.availablePalette);
  const n = r.W * r.H;
  r.semanticEvidence = decodeSemanticEvidence(r.semanticEvidence, r.W, r.H);
  delete r.semanticQA;
  delete r.semanticWarnings;
  if (r.sourceRGB64 !== undefined) {
    if (
      typeof r.sourceRGB64 !== "string" ||
      r.sourceRGB64.length !== 4 * Math.ceil((n * 3) / 3) ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(r.sourceRGB64)
    )
      throw Error("Nieprawidłowy obraz źródłowy projektu.");
    const binary = atob(r.sourceRGB64);
    if (binary.length !== n * 3)
      throw Error("Nieprawidłowe wymiary obrazu źródłowego.");
    r.sourceRGB = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    delete r.sourceRGB64;
  }
  if (
    r.sourceRGB !== undefined &&
    (!(r.sourceRGB instanceof Uint8Array) || r.sourceRGB.length !== n * 3)
  )
    throw Error("Nieprawidłowy obraz źródłowy projektu.");
  if (
    !(Array.isArray(r.cm) || r.cm instanceof Uint8Array) ||
    r.cm.length !== n ||
    r.cm.some((v) => !Number.isInteger(v) || v < 0 || v >= r.pal.length)
  )
    throw Error("Nieprawidłowa mapa pól.");
  for (const k of [
    "cm",
    "pri",
    "protect",
    "originalCM",
    "repairReferenceCM",
    "editorPartition",
  ])
    if (r[k]) {
      if (
        r[k].length !== n ||
        r[k].some(
          (v) =>
            !Number.isInteger(v) ||
            v < 0 ||
            v > 255 ||
            ((k === "originalCM" ||
              k === "repairReferenceCM" ||
              k === "editorPartition") &&
              v >= r.pal.length),
        )
      )
        throw Error("Nieprawidłowa mapa " + k);
      r[k] = Uint8Array.from(r[k]);
    }
  if (r.editorPending && !r.editorPartition)
    throw Error("Brak mapy roboczej edycji.");
  if (
    r.editorShapePending !== undefined &&
    (typeof r.editorShapePending !== "boolean" ||
      (r.editorShapePending && !r.editorPending))
  )
    throw Error("Nieprawidłowy stan ręcznej edycji krawędzi.");
  r.originalCM ||= r.cm.slice();
  if (r.repairState) {
    for (const k of ["pixels", "cost", "semanticCost"])
      if (!Number.isFinite(r.repairState[k]) || r.repairState[k] < 0)
        throw Error("Nieprawidłowy budżet lokalnej naprawy.");
  }
  if (savedCurves && !r.editorPending)
    importedContourCaches.set(r, savedCurves);
  return r;
}
async function openProject(file, token = operation) {
  const began = performance.now();
  const timing = { started: began, previewMs: null };
  projectOpeningTiming = timing;
  try {
    const opened = await openProjectData(file, token);
    if (R)
      R.projectOpenTiming = {
        totalMs: performance.now() - began,
        previewMs: timing.previewMs,
      };
    return opened;
  } finally {
    if (projectOpeningTiming === timing) projectOpeningTiming = null;
    hideProjectOpeningPreview();
  }
}
async function openProjectData(file, token) {
  if (!file) return;
  imageLoadRevision++;
  backgroundLoadRevision++;
  checkOperation(token);
  if (file.size > 250 * 1024 * 1024)
    throw Error("Projekt przekracza limit 250 MB.");
  const text = await cancellable(file.text());
  checkOperation(token);
  const p = JSON.parse(text);
  if (p.format !== "pbn-project" || p.version !== 3)
    throw Error("Nieobsługiwana wersja projektu.");
  // Validate the whole envelope before publishing any source, controls or lists.
  const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  if (
    !plain(p.controls || {}) ||
    !Array.isArray(p.palettes) ||
    !p.palettes.length ||
    p.palettes.length > 100 ||
    !Array.isArray(p.excluded ?? []) ||
    (p.excluded ?? []).some(
      (v) => typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v),
    ) ||
    !Number.isInteger(p.activePalette ?? 0) ||
    (p.activePalette ?? 0) < 0 ||
    (p.activePalette ?? 0) >= p.palettes.length ||
    !Number.isInteger(p.rot ?? 0) ||
    (p.rot ?? 0) < 0 ||
    (p.rot ?? 0) > 3 ||
    ![undefined, false, true, 0, 1].includes(p.fx) ||
    ![undefined, false, true, 0, 1].includes(p.fy) ||
    (p.crop != null &&
      (!plain(p.crop) ||
        !["x", "y", "z"].every((k) => Number.isFinite(p.crop[k])) ||
        p.crop.x < 0 ||
        p.crop.x > 1 ||
        p.crop.y < 0 ||
        p.crop.y > 1 ||
        p.crop.z < 0.3 ||
        p.crop.z > 4))
  )
    throw Error("Nieprawidłowe ustawienia lub palety projektu.");
  for (const [id, v] of Object.entries(p.controls || {})) {
    if (
      !plain(v) ||
      typeof v.value !== "string" ||
      (v.checked !== undefined && typeof v.checked !== "boolean")
    )
      throw Error("Nieprawidłowy zapis ustawień projektu.");
    const e = $(id);
    if (!e?.matches("input,select") || e.type === "file") continue;
    if (
      e.tagName === "SELECT" &&
      !["ls", "problem-field"].includes(id) &&
      ![...e.options].some((o) => o.value === v.value)
    )
      throw Error("Nieobsługiwana wartość ustawienia projektu: " + id);
    if (
      ["number", "range"].includes(e.type) &&
      (!Number.isFinite(+v.value) ||
        v.value === "" ||
        (e.min !== "" && +v.value < +e.min) ||
        (e.max !== "" && +v.value > +e.max))
    )
      throw Error("Nieprawidłowa wartość liczbowa projektu: " + id);
    if (e.type === "color" && !/^#[0-9a-f]{6}$/i.test(v.value))
      throw Error("Nieprawidłowy kolor ustawienia projektu.");
  }
  let orderOrigin =
    p.orderOrigin == null ? null : copyOrderProjectOrigin(p.orderOrigin);
  if (orderOrigin?.kind === "published") {
    orderOrigin = {
      version: 1,
      kind: "draft",
      orderId: orderOrigin.orderId,
      photo: orderOrigin.photo,
      ...(orderOrigin.variant === "ai" ? { variant: "ai" } : {}),
      baseProjectSha256: await OrderFolders.digest(file),
    };
    checkOperation(token);
  }
  const expandMaps = (entry, W, H) => {
    if (!entry) return;
    const length = W * H;
    if (!Number.isSafeInteger(length) || length < 1 || length > 10000000)
      throw Error("Nieprawidłowe wymiary projektu.");
    for (const key of [
      "cm",
      "pri",
      "protect",
      "originalCM",
      "repairReferenceCM",
      "editorPartition",
    ])
      if (entry[key]) entry[key] = projectByteMap(entry[key], length);
  };
  if (p.result) expandMaps(p.result, p.result.W, p.result.H);
  const result = decodeResult(p.result),
    newLists = p.palettes.map((l) => {
      if (!plain(l)) throw Error("Nieprawidłowa lista kolorów projektu.");
      return {
        n: String(l.n).slice(0, 100),
        p: validatePalette(l.p),
      };
    });
  if (result) {
    const [w, h] = dm(result.size, !!result.land);
    if (
      result.W !== Math.round(w * result.px) ||
      result.H !== Math.round(h * result.px)
    )
      throw Error("Mapa pól, skala i rozmiar płótna projektu nie są zgodne.");
  }
  if (
    result &&
    ((p.controls?.size && p.controls.size.value !== result.size) ||
      (p.controls?.land && !!p.controls.land.checked !== !!result.land))
  )
    throw Error("Płótno projektu nie odpowiada zapisanej mapie pól.");
  if (result && orderOrigin) orderProjectOrigins.set(result, orderOrigin);
  if (!newLists.length) throw Error("Brak list kolorów.");
  await showProjectOpeningPreview(p.preview, token);
  const [source, original, background] = await cancellable(
    Promise.all([
      loadDataImage(p.source),
      loadDataImage(p.original),
      loadDataImage(p.background),
    ]),
  );
  checkOperation(token);
  if (!source) throw Error("Brak obrazu źródłowego.");
  const transformed = transformCropImage(source, {
    rot: p.rot || 0,
    flipX: !!p.fx,
    flipY: !!p.fy,
    angle: +(p.controls?.ang?.value ?? 0),
  });
  const restoreHistory = (items = []) => {
    if (!Array.isArray(items)) throw Error("Nieprawidłowa historia projektu.");
    return items.slice(-20).map((s) => {
      if (!s || typeof s !== "object" || !s.cm)
        throw Error("Nieprawidłowa historia projektu.");
      // Decode one entry at a time, then compact it before decoding the next.
      // Expanding all snapshots into JSON number arrays would defeat compression.
      const owned = { ...s };
      expandMaps(owned, result.W, result.H);
      const h = decodeResult({ ...result, ...owned, pri: null });
      return {
        cm: packByteMap(h.cm),
        protect: packByteMap(h.protect),
        pal: h.pal,
        numberById: h.numberById,
        labelOverrides: h.labelOverrides || {},
        minFontPt: h.minFontPt,
        brushMm: h.brushMm,
        smoothing: h.smoothing,
        toleranceMm: h.toleranceMm,
        productionRepair: h.productionRepair,
        repairReferenceCM: packByteMap(h.repairReferenceCM),
        repairState: h.repairState,
        repairBlocked: {},
        settings: h.settings,
        editorPending: !!h.editorPending,
        editorShapePending: !!h.editorShapePending,
        editorPartition: packByteMap(h.editorPartition),
      };
    });
  };
  const newHistory = result ? restoreHistory(p.history) : [];
  const newRedo = result ? restoreHistory(p.redo) : [];
  // Prepare owned data before publishing any project/global/control changes.
  // Cancellation (including during adaptive fitting) leaves the old project live.
  if (result) {
    await prepareEditorState(result, token);
  }
  checkOperation(token);
  if (!confirmPaintingReplacement()) return false;
  hideProjectOpeningPreview();
  // Projects saved before production profiles retain their original processing.
  if (!p.controls?.["production-profile"])
    $("production-profile").value = "physical";
  $("paintability-mode").value = "physical";
  $("smoothing").value = "off";
  $("repeat-lobe-numbers").checked = false;
  $("field-budget-mode").value = "auto";
  for (const [id, v] of Object.entries(p.controls || {})) {
    if (["paintability-mode", "ls", "problem-field"].includes(id)) continue;
    const e = $(id);
    if (!e || e.type === "file") continue;
    if (e.type === "checkbox") e.checked = !!v.checked;
    else e.value = v.value;
  }
  // Refresh visibility without overwriting imported profile values.
  $("manual-resolution").hidden = $("production-profile").value !== "physical";
  orig = source;
  orig0 = original || source;
  rot = Number(p.rot) || 0;
  fx = !!p.fx;
  fy = !!p.fy;
  lists = newLists;
  li = Math.max(0, Math.min(lists.length - 1, p.activePalette || 0));
  pal = lists[li].p;
  excl = new Set(
    (p.excluded || [])
      .filter((v) => /^#[0-9a-f]{6}$/i.test(v))
      .map((v) => v.toLowerCase()),
  );
  exSave();
  img = transformed;
  imgSeq++;
  preparedFrame = null;
  recommendationOrientationManual = true;
  $("sgo").hidden = true;
  sugCache = { k: null, v: null };
  crop =
    p.crop && ["x", "y", "z"].every((k) => Number.isFinite(p.crop[k]))
      ? p.crop
      : { x: 0.5, y: 0.5, z: 1 };
  crop.z = Math.max(0.3, Math.min(4, crop.z));
  bgimg = background;
  backgroundRevision++;
  R = result;
  workflowView.cropKey = workflowFrameKey();
  workflowView.settingsMode = "project";
  selCol = "";
  hist = newHistory;
  redoStack = newRedo;
  rls();
  rp();
  rex();
  upd();
  dc();
  if (R) {
    R.frameKey = imgSeq + "|" + crKey();
    tabTo("pv");
  } else tabTo("crop");
  aiReset();
  paintingSaved();
  msg("Projekt odtworzony wraz z paletą i poprawkami.");
  return true;
}
$("save-project").onclick = () => {
  try {
    const project = projectData();
    dl(projectBlob(project), "malowanie.pbn");
    if (!R || project.result) paintingSaved();
    else if (paintingUnsaved())
      msg(
        "Zapisano bieżący kadr bez nieaktualnego wzoru. Wróć do jego płótna i kadru, aby zapisać wcześniejsze poprawki; nadal są niezapisane.",
      );
  } catch (e) {
    msg(e.message);
  }
};
$("load-project").onclick = () => $("project-file").click();
$("project-file").onchange = (e) =>
  exclusive(() => openProject(e.target.files[0]));
$("cancel-job").onclick = cancelOperation;
document.addEventListener(
  "pointerdown",
  (e) => {
    if (operationBusy && e.target !== $("cancel-job")) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },
  true,
);
$("redo").onclick = () => {
  if (operationBusy || !resultMatchesFrame() || !redoStack.length) return;
  return restoreEdit(redoStack.at(-1), () => {
    hist.push(editSnapshot());
    redoStack.pop();
  });
};
let editorFirst = null;
$("edit-tool").onchange = () => {
  editorFirst = null;
};
const originalFieldClick = stk.onclick;
stk.onclick = async (e) => {
  if (
    operationBusy ||
    !R ||
    editorView.finished ||
    editorView.suppressClick ||
    editorView.mode === "pan"
  )
    return;
  const tool = $("edit-tool").value;
  if (tool === "boundary") return;
  if (tool !== "color" && R.editorPending && !(await finishEditorEdits()))
    return;
  const r = at(e);
  if (r < 0) return;
  if (tool === "color") return originalFieldClick(e);
  const b = $("pv").getBoundingClientRect(),
    x = ((e.clientX - b.left) / b.width) * R.W,
    y = ((e.clientY - b.top) / b.height) * R.H;
  if (tool === "protect") {
    rememberEdit();
    R.protect = R.protect || new Uint8Array(R.cm.length);
    const radius = (+$("protect-radius").value * R.px) / 10;
    for (
      let Y = Math.max(0, Math.floor(y - radius));
      Y < Math.min(R.H, y + radius);
      Y++
    )
      for (
        let X = Math.max(0, Math.floor(x - radius));
        X < Math.min(R.W, x + radius);
        X++
      )
        if (Math.hypot(X - x, Y - y) <= radius) R.protect[Y * R.W + X] = 1;
    msg("Detal chroniony przy następnym generowaniu tego kadru.");
    return;
  }
  if (tool === "unprotect") {
    if (
      !R.protect ||
      !R.a.od.subarray(R.a.off[r], R.a.off[r + 1]).some((i) => R.protect[i])
    )
      return msg("To pole nie ma ręcznej ochrony.");
    return editResult((candidate) => {
      for (let q = R.a.off[r]; q < R.a.off[r + 1]; q++)
        if (candidate.protect) candidate.protect[R.a.od[q]] = 0;
    });
  }
  if (!editorFirst) {
    editorFirst = { r, x, y };
    msg(
      tool === "label"
        ? "Kliknij nowe miejsce numeru."
        : tool === "merge"
          ? "Kliknij sąsiednie pole."
          : "Kliknij drugi koniec linii podziału.",
    );
    return;
  }
  const first = editorFirst;
  editorFirst = null;
  if (tool === "merge") {
    if (!R.a.fields[first.r].neighbors.has(r)) {
      msg("Pola muszą ze sobą sąsiadować.");
      return;
    }
    const c = R.a.fields[first.r].color;
    return editResult((candidate) => {
      for (let q = R.a.off[r]; q < R.a.off[r + 1]; q++)
        candidate.cm[R.a.od[q]] = c;
      candidate.labelOverrides = {};
    });
  }
  if (tool === "label") {
    return editResult((candidate) => {
      candidate.labelOverrides[first.r] = { x, y };
    });
  }
  if (tool === "split") {
    if (R.pal.length >= 250) {
      msg("Osiągnięto limit 250 indeksów pól.");
      return;
    }
    const dx = x - first.x,
      dy = y - first.y;
    if (Math.hypot(dx, dy) < 1) return;
    const ids = [];
    for (let q = R.a.off[first.r]; q < R.a.off[first.r + 1]; q++) {
      const i = R.a.od[q];
      if (((i % R.W) - first.x) * dy - (Math.floor(i / R.W) - first.y) * dx > 0)
        ids.push(i);
    }
    if (!ids.length || ids.length === R.a.fields[first.r].area) {
      msg("Linia musi przeciąć wnętrze pola.");
      return;
    }
    return editResult((candidate) => {
      candidate.pal.push(structuredClone(R.pal[R.a.fields[first.r].color]));
      ids.forEach((i) => (candidate.cm[i] = candidate.pal.length - 1));
      candidate.labelOverrides = {};
    });
  }
};
$("global-color").onclick = () => {
  if (!R || !selCol) return msg("Najpierw wybierz pole w podglądzie.");
  const target = prompt("Nowy kolor RGB w formacie #RRGGBB", selCol);
  if (!/^#[0-9a-f]{6}$/i.test(target || "")) return;
  const c = [1, 3, 5].map((i) => parseInt(target.slice(i, i + 2), 16));
  if (hex(c) === selCol) return;
  const inventory = R.availablePalette || [],
    paint = inventory.find((p) => hex(p.c) === hex(c));
  if (inventory.length && !paint) {
    msg(
      "Ten kolor nie należy do palety farb projektu. Wybierz RGB z jej wzornika.",
    );
    return;
  }
  return editResult((candidate) => {
    for (const p of candidate.pal)
      if (hex(p.c) === selCol) {
        p.c = c;
        p.l = lab(...c);
        if (paint) {
          p.id = paint.id || "paint-" + hex(c).slice(1);
          p.name = paint.name || "";
          p.code = paint.code || "";
        }
      }
  }, true);
};
$("export-palette").onclick = () => {
  const values = R ? R.pal : pal;
  dl(
    new Blob(
      [
        JSON.stringify(
          {
            format: "pbn-palette",
            version: 1,
            attribution: exportAttribution(R),
            colors: values.map((p) => ({
              id: p.id,
              c: p.c,
              name: p.name || "",
              code: p.code || "",
              on: p.on,
            })),
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
    "paleta.json",
  );
};
$("import-palette").onclick = () => $("palette-file").click();
let paletteReadRevision = 0;
$("palette-file").onchange = async (e) => {
  const file = e.target.files[0],
    source = lists,
    image = imgSeq,
    request = ++paletteReadRevision;
  e.target.value = "";
  if (!file || operationBusy) return;
  try {
    if (file.size > 1e6) throw Error("Paleta przekracza 1 MB.");
    const p = JSON.parse(await file.text());
    if (
      request !== paletteReadRevision ||
      operationBusy ||
      lists !== source ||
      imgSeq !== image
    )
      return;
    if (p.format !== "pbn-palette" || p.version !== 1)
      throw Error("Nieprawidłowy format palety.");
    const colors = PaletteLibrary.colors(p.colors);
    if (!colors.length) throw Error("Importowana paleta jest pusta.");
    const n = PaletteLibrary.name(p.name || file.name.replace(/\.json$/i, ""));
    if (lists === paletteLibrary.palettes) {
      const next = structuredClone(paletteLibrary),
        id = crypto.randomUUID();
      next.palettes.push({ id, n, p: colors });
      commitPaletteLibrary(next, id);
    } else {
      if (
        lists.length >= 100 ||
        lists.some(
          (l) => l.n.toLocaleLowerCase("pl") === n.toLocaleLowerCase("pl"),
        )
      )
        throw Error(
          "Paleta o tej nazwie już istnieje lub osiągnięto limit 100 palet.",
        );
      lists = [
        ...lists,
        { id: crypto.randomUUID(), n, p: validatePalette(colors) },
      ];
      sel(lists.length - 1);
    }
    msg("Zaimportowano paletę.");
  } catch (err) {
    if (request !== paletteReadRevision || imgSeq !== image || operationBusy)
      return;
    msg(err.message);
  }
};
function printTiles(format) {
  if (R?.editorPending)
    return finishEditorEdits().then((ok) => ok && printTiles(format));
  if (!productionReady(R)) return false;
  const r = R,
    [w, h] = format === "A3" ? [297, 420] : [210, 297],
    pw = w - 20,
    ph = h - 25,
    mm = 10 / r.px,
    cols = Math.ceil((r.W * mm) / pw),
    rows = Math.ceil((r.H * mm) / ph),
    base = svg(false),
    body = base
      .slice(base.indexOf(">") + 1, base.lastIndexOf("</svg>"))
      .replace(
        '<rect width="100%" height="100%"',
        `<rect width="${r.W}" height="${r.H}"`,
      );
  // One shared drawing; each physical page clips a different viewBox.
  let pages = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute"><defs><g id="pbn-print-pattern">${body}</g></defs></svg>`;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}mm" height="${ph}mm" viewBox="${(x * pw) / mm} ${(y * ph) / mm} ${pw / mm} ${ph / mm}"><use href="#pbn-print-pattern"/></svg>`;
      pages += `<section>${svg}<footer>${x + 1}/${cols}, ${y + 1}/${rows} · ${format} · skala 100%, wyłącz dopasowanie</footer></section>`;
    }
  pages += `<article><h1>Legenda i kontrola wydruku</h1><p>Drukuj w skali 100%. Odcinek poniżej ma 50 mm. Każde pole ma numer wewnątrz konturu.</p><div style="width:50mm;border-top:1px solid black">50 mm</div>`;
  for (const i of r.used) {
    const p = r.pal[i];
    pages += `<p><span style="display:inline-block;width:10mm;height:5mm;background:${hex(p.c)}"></span> ${r.num[i]} · ${xmlEscape(p.code || p.name || hex(p.c))} · ${((r.cnt[i] / r.cm.length) * 100).toFixed(1)}%</p>`;
  }
  pages += "</article>";
  const content = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>Druk ${format}</title><style>@page{size:${format};margin:10mm}body{margin:0;font:11px sans-serif}section{width:${pw}mm;height:${ph + 5}mm;position:relative;break-after:page;overflow:hidden}section svg{display:block}footer{position:absolute;bottom:1mm;background:white}article{break-before:page}td,th{padding:2mm}button{margin:10px}@media print{button{display:none}}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style><button onclick="print()">Drukuj / zapisz PDF</button>${pages}</html>`;
  dl(new Blob([content], { type: "text/html" }), `druk-${format}.html`);
  msg(
    "Otwórz pobrany plik druku. Ustaw skalę 100% i wyłącz nagłówki przeglądarki.",
  );
}
$("print-a4").onclick = () => printTiles("A4");
$("print-a3").onclick = () => printTiles("A3");
const repairButton = document.createElement("button");
const issueInspector = document.createElement("details");
const problemLists = new WeakMap();
let problemSelection = null;
issueInspector.id = "production-issues";
issueInspector.hidden = true;
issueInspector.innerHTML =
  '<summary>Pola wymagające poprawy — podgląd roboczy</summary><p>Te powiększenia służą wyłącznie do sprawdzenia i edycji. Nie trafiają do wydruku.</p><select id="problem-field" aria-label="Pole wymagające poprawy"></select><p id="problem-description"></p><canvas id="problem-zoom" width="320" height="320" style="max-width:100%;border:1px solid #888"></canvas><div id="problem-edit"><p>Zmień kolor tego pola na kolor sąsiada:</p><div id="problem-neighbors" class="sw" aria-label="Kolory sąsiadujących pól"></div><p id="problem-edit-note"></p><button id="problem-check" type="button" hidden>Sprawdź poprawki</button></div>';
$("quality").after(issueInspector);
function showProblemField() {
  if (!R || issueInspector.hidden || !issueInspector.open) return;
  const id = +$("problem-field").value,
    f = R.a.fields[id];
  if (!f) return;
  problemSelection = { source: R, pixel: R.a.pos[id] };
  const l = R.labels[id],
    span = Math.max(
      R.px * 1.6,
      f.bbox[2] - f.bbox[0] + 8,
      f.bbox[3] - f.bbox[1] + 8,
    ),
    x = (f.bbox[0] + f.bbox[2]) / 2,
    y = (f.bbox[1] + f.bbox[3]) / 2;
  const ctx = $("problem-zoom").getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, 320, 320);
  ctx.save();
  ctx.scale(320 / span, 320 / span);
  ctx.translate(-x + span / 2, -y + span / 2);
  drawResult(ctx, R, "pv");
  ctx.strokeStyle = "#d90036";
  ctx.lineWidth = span / 160;
  ctx.stroke(
    new Path2D(R.geometry.faceData?.[id] || PBN.pathData(R.geometry.paths[id])),
  );
  ctx.restore();
  const d = R.paintabilityDiagnostic?.fields[id];
  const names = {
    unresolvedLabel: "BRAK NUMERU",
    hardMicrofield: "mikropole",
    wholeFieldUnpaintable: "całe pole niemalowalne",
    brushMeasurementUncertain:
      "niepewny pomiar pędzla — bez automatycznego przemalowania",
    belowMinArea: "mała powierzchnia",
    brushTooNarrow: "mała szerokość",
    brushInaccessible: "częściowa niedostępność",
    thinTail: "cienki ogon",
    narrowNeck: "przewężenie między dużymi częściami pola",
    terminalTail: "długa cienka wypustka (ocena pędzla)",
    longThinStrip: "długie cienkie pole (ocena pędzla)",
    semanticConflict: "utrata całej cechy",
    mixedSemanticField: "różne klasy automatyczne",
    manualProtectionConflict: "ręczna ochrona",
    changeBudgetExceeded: "limit zmiany wyglądu",
    noSafeMerge: "brak bezpiecznego scalenia",
    fidelityExceeded: "zbyt duża zmiana koloru",
  };
  $("problem-description").textContent =
    (R.editorPending ? "Ostatnia kontrola · pole " : "Pole ") +
    id +
    ", farba " +
    l.text +
    ". BLOCKERY: " +
    (d?.blocking || []).map((k) => names[k] || k).join(", ") +
    ". Ostrzeżenia / przyczyny odrzucenia: " +
    (d?.warnings || []).map((k) => names[k] || k).join(", ") +
    ". Auto: " +
    semanticName(f.priority) +
    ".";
  const source = R,
    partition = R.a,
    contact = new Map();
  for (const [neighbor, length] of f.neighbors) {
    const color = R.a.fields[neighbor].color;
    if (color !== f.color)
      contact.set(color, (contact.get(color) || 0) + length);
  }
  const colors = [...contact.keys()].sort(
      (a, b) => contact.get(b) - contact.get(a) || R.num[a] - R.num[b] || a - b,
    ),
    seen = new Set();
  $("problem-neighbors").replaceChildren();
  for (const color of colors) {
    const paint = R.pal[color],
      value = hex(paint.c);
    if (seen.has(value)) continue;
    seen.add(value);
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.colorIndex = color;
    button.textContent = "Farba " + R.num[color];
    button.style.background = value;
    button.style.color = lum(paint.c) > 160 ? "#151515" : "#ffffff";
    button.title =
      "Zmień kolor pola " +
      id +
      " na farbę " +
      R.num[color] +
      " · " +
      (paint.code || paint.name || value.toUpperCase());
    button.setAttribute("aria-label", button.title);
    button.onclick = () => {
      if (operationBusy || R !== source || R.a !== partition) return;
      apply(id, color);
    };
    $("problem-neighbors").append(button);
  }
  $("problem-edit-note").textContent = R.editorPending
    ? "Podgląd i lista są robocze, z ostatniej kontroli. Możesz poprawić kolejne pola. Wybierz „Sprawdź poprawki”, aby przeliczyć kontury, numery i blokady eksportu. Zmianę możesz cofnąć."
    : colors.length
      ? "Zmienisz tylko wybrane pole. Po zmianach sprawdź poprawki; sama zmiana koloru nie usuwa blokady eksportu."
      : "Brak sąsiedniego pola o innym kolorze. To pole wymaga innego rodzaju poprawki w edytorze.";
  $("problem-check").hidden = !R.editorPending;
}
function semanticName(priority) {
  return (
    {
      3: "wzór",
      4: "nos",
      5: "usta",
      6: "ucho",
      7: "oko / białko",
      8: "brwi",
      9: "nozdrze",
      10: "wargi",
      11: "okulary",
      12: "tęczówka",
      13: "nos zwierzęcia",
      14: "oko zwierzęcia",
      15: "źrenica",
    }[priority] || "brak"
  );
}
function updateProblemInspector() {
  // Batch edits retain the old partition and issue list, explicitly marked as
  // provisional. Do not run QA on the draft or hide the remaining corrections.
  const same = problemSelection?.source === R,
    selected = same ? R.a.id[problemSelection.pixel] : null,
    ids = !R
      ? []
      : R.editorPending
        ? problemLists.get(R.geometry) || []
        : productionProblems(R);
  if (R && !R.editorPending) problemLists.set(R.geometry, ids);
  issueInspector.hidden = !ids.length;
  $("problem-field").replaceChildren(
    ...ids.map((id) => {
      const o = document.createElement("option");
      o.value = id;
      o.textContent = `Pole ${id} · farba ${R.labels[id].text} · ${R.labels[id].unresolved ? "BRAK NUMERU" : "GEOMETRIA"} · auto: ${semanticName(R.a.fields[id].priority)}`;
      return o;
    }),
  );
  if (ids.includes(selected)) $("problem-field").value = selected;
  if (!ids.length) {
    problemSelection = null;
    $("problem-neighbors").replaceChildren();
  }
  showProblemField();
}
$("problem-check").onclick = () => finishEditorEdits();
$("problem-field").onchange = showProblemField;
issueInspector.ontoggle = showProblemField;
repairButton.id = "repair-production";
repairButton.textContent = "Dopasuj pola do numerów";
repairButton.onclick = async () => {
  if (!(await finishEditorEdits())) return;
  return exclusive(async () => {
    if (!R) return;
    const candidate = {
      ...R,
      cm: R.cm.slice(),
      labelOverrides: structuredClone(R.labelOverrides || {}),
      minFontPt: +$("min-font-pt").value,
      brushMm: +$("brush-mm").value,
      settings: structuredClone(captureInput().controls),
      repairState: structuredClone(R.repairState || {}),
    };
    await prepareProduction(candidate);
    rememberEdit();
    R = candidate;
    rpv();
    msg(
      productionReady(R, true)
        ? "Wszystkie pola mieszczą numer i pędzel."
        : R.quality.paintabilityBudget && !R.quality.widthMetricReliable
          ? "Eksport zablokowany: zwiększ rozdzielczość do oceny wybranego pędzla."
          : `Pozostało ${productionProblems(R).length} pól. Chronione detale i silne kontrasty nie zostały usunięte.`,
    );
  });
};
$("bar").append(repairButton);

// Supplement the palette legend with a machine-readable quality report.
const reportButton = document.createElement("button");
reportButton.textContent = "Raport pól";
reportButton.onclick = async () => {
  if (R && (await finishEditorEdits()))
    dl(
      new Blob(
        [
          JSON.stringify(
            {
              attribution: exportAttribution(R),
              quality: R.quality,
              semanticQA: R.semanticQA,
              semanticWarnings: R.semanticWarnings,
              generationTiming: R.generationTiming,
              editorTiming: R.editorTiming,
              coreStageTimings: R.stats?.stageTimings,
              sourceChangeBudget: PBN.sourceLedger(R, {
                reportOnly: true,
              }).report(),
              tailRepair: R.tailRepair,
              contourTimings: R.geometry?.adaptive
                ? R.adaptiveState?.report.timings
                : undefined,
              vectorBrushCores: R.geometry?.adaptive
                ? R.adaptiveState?.report.brushCores
                : undefined,
              vectorBrushOpening: R.geometry?.adaptive
                ? R.adaptiveState?.report.brushOpening
                : undefined,
              paintability: R.paintabilityDiagnostic,
              repair: R.productionRepair,
              microfieldResolution: R.microfieldResolution,
              finalMicrofields: Paintability.microfieldMetrics(R),
              fields: R.a.fields.map((f) => ({
                id: f.id,
                number: R.num[f.color],
                areaMm2: (f.area * 100) / (R.px * R.px),
                inscribedDiameterMm: (R.a.best[f.id] * 20) / R.px,
                priority: f.priority,
              })),
              unresolved: R.labels.filter((l) => l.unresolved),
              palette: R.pal,
              numbers: R.num,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      "raport-pol.json",
    );
};
$("bar").append(reportButton);
finishWorkflowLayout();
