function editSnapshot() {
  return {
    cm: R.cm.slice(),
    protect: R.protect?.slice(),
    pal: structuredClone(R.pal),
    numberById: { ...R.numberById },
    labelOverrides: structuredClone(R.labelOverrides || {}),
  };
}
function rememberEdit() {
  hist.push(editSnapshot());
  if (hist.length > 20) hist.shift();
  redoStack = [];
}
function restoreEdit(s) {
  Object.assign(R, s);
  rf(R);
  rpv();
}
function imageURL(source) {
  if (!source) return null;
  const c = document.createElement("canvas");
  c.width = source.naturalWidth || source.width;
  c.height = source.naturalHeight || source.height;
  c.getContext("2d").drawImage(source, 0, 0);
  return c.toDataURL("image/png");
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
function resultData(r) {
  if (!r) return null;
  const keys = [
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
    "stats",
    "settings",
    "pal",
    "availablePalette",
    "semanticWarnings",
    "numberById",
    "labelOverrides",
    "frameKey",
  ];
  const o = Object.fromEntries(keys.map((k) => [k, r[k]]));
  for (const k of ["cm", "pri", "protect"]) if (r[k]) o[k] = Array.from(r[k]);
  return o;
}
function projectData() {
  return {
    format: "pbn-project",
    version: 2,
    engine: "2.0.0-dev",
    controls: captureInput().controls,
    source: imageURL(orig),
    original: imageURL(orig0),
    background: imageURL(bgimg),
    crop: { ...crop },
    rot,
    fx,
    fy,
    palettes: lists,
    activePalette: li,
    excluded: [...excl],
    result: resultData(R),
    history: hist.map((s) => ({
      ...s,
      cm: Array.from(s.cm),
      protect: s.protect ? Array.from(s.protect) : null,
    })),
    redo: redoStack.map((s) => ({
      ...s,
      cm: Array.from(s.cm),
      protect: s.protect ? Array.from(s.protect) : null,
    })),
  };
}
function validatePalette(p) {
  if (!Array.isArray(p) || p.length > 250)
    throw Error("Paleta musi zawierać maksymalnie 250 kolorów.");
  for (const c of p)
    if (
      !Array.isArray(c.c) ||
      c.c.length !== 3 ||
      c.c.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
    )
      throw Error("Nieprawidłowy RGB palety.");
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
  r.pal = validatePalette(r.pal);
  if (r.availablePalette)
    r.availablePalette = validatePalette(r.availablePalette);
  const n = r.W * r.H;
  if (
    !Array.isArray(r.cm) ||
    r.cm.length !== n ||
    r.cm.some((v) => !Number.isInteger(v) || v < 0 || v >= r.pal.length)
  )
    throw Error("Nieprawidłowa mapa pól.");
  for (const k of ["cm", "pri", "protect"])
    if (r[k]) {
      if (
        r[k].length !== n ||
        r[k].some((v) => !Number.isInteger(v) || v < 0 || v > 255)
      )
        throw Error("Nieprawidłowa mapa " + k);
      r[k] = Uint8Array.from(r[k]);
    }
  return r;
}
async function openProject(file) {
  if (!file) return;
  if (file.size > 250e6) throw Error("Projekt przekracza limit 250 MB.");
  const p = JSON.parse(await file.text());
  if (p.format !== "pbn-project" || p.version !== 2)
    throw Error("Nieobsługiwana wersja projektu.");
  const result = decodeResult(p.result),
    newLists = p.palettes.map((l) => ({
      n: String(l.n).slice(0, 100),
      p: validatePalette(l.p),
    }));
  if (!newLists.length) throw Error("Brak list kolorów.");
  const [source, original, background] = await Promise.all([
    loadDataImage(p.source),
    loadDataImage(p.original),
    loadDataImage(p.background),
  ]);
  if (!source) throw Error("Brak obrazu źródłowego.");
  const restoreHistory = (items) =>
    (items || []).slice(-20).map((s) => {
      const h = decodeResult({ ...result, ...s, pri: null });
      return {
        cm: h.cm,
        protect: h.protect,
        pal: h.pal,
        numberById: h.numberById,
        labelOverrides: h.labelOverrides || {},
      };
    });
  const newHistory = result ? restoreHistory(p.history) : [];
  const newRedo = result ? restoreHistory(p.redo) : [];
  // Projects saved before production profiles retain their original processing.
  if (!p.controls?.["production-profile"])
    $("production-profile").value = "physical";
  for (const [id, v] of Object.entries(p.controls || {})) {
    const e = $(id);
    if (!e || e.type === "file") continue;
    if (e.type === "checkbox") e.checked = !!v.checked;
    else e.value = v.value;
  }
  orig = source;
  orig0 = original || source;
  rot = Number(p.rot) || 0;
  fx = !!p.fx;
  fy = !!p.fy;
  lists = newLists;
  li = Math.max(0, Math.min(lists.length - 1, p.activePalette || 0));
  pal = lists[li].p;
  excl = new Set((p.excluded || []).filter((v) => /^#[0-9a-f]{6}$/i.test(v)));
  tf(true);
  crop =
    p.crop && ["x", "y", "z"].every((k) => Number.isFinite(p.crop[k]))
      ? p.crop
      : { x: 0.5, y: 0.5, z: 1 };
  crop.z = Math.max(0.3, Math.min(4, crop.z));
  bgimg = background;
  backgroundRevision++;
  R = result;
  hist = newHistory;
  redoStack = newRedo;
  rls();
  rp();
  rex();
  upd();
  dc();
  if (R) {
    R.frameKey = imgSeq + "|" + crKey();
    rf(R);
    tabTo("pv");
  } else tabTo("crop");
  msg("Projekt odtworzony wraz z paletą i poprawkami.");
}
$("save-project").onclick = () => {
  try {
    dl(
      new Blob([JSON.stringify(projectData())], { type: "application/json" }),
      "malowanie.pbn",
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
  if (redoStack.length) {
    hist.push(editSnapshot());
    restoreEdit(redoStack.pop());
  }
};
let editorFirst = null;
$("edit-tool").onchange = () => {
  editorFirst = null;
};
const originalFieldClick = stk.onclick;
stk.onclick = (e) => {
  if (operationBusy || !R) return;
  const tool = $("edit-tool").value,
    r = at(e);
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
    rememberEdit();
    const c = R.a.fields[first.r].color;
    for (let q = R.a.off[r]; q < R.a.off[r + 1]; q++) R.cm[R.a.od[q]] = c;
    R.labelOverrides = {};
  }
  if (tool === "label") {
    rememberEdit();
    R.labelOverrides = R.labelOverrides || {};
    R.labelOverrides[first.r] = { x, y };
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
    rememberEdit();
    R.pal.push(structuredClone(R.pal[R.a.fields[first.r].color]));
    ids.forEach((i) => (R.cm[i] = R.pal.length - 1));
    R.labelOverrides = {};
  }
  rf(R);
  rpv();
};
$("global-color").onclick = () => {
  if (!R || !selCol) return msg("Najpierw wybierz pole w podglądzie.");
  const target = prompt("Nowy kolor RGB w formacie #RRGGBB", selCol);
  if (!/^#[0-9a-f]{6}$/i.test(target || "")) return;
  const c = [1, 3, 5].map((i) => parseInt(target.slice(i, i + 2), 16));
  const inventory = R.availablePalette || [],
    paint = inventory.find((p) => hex(p.c) === hex(c));
  if (inventory.length && !paint) {
    msg(
      "Ten kolor nie należy do palety farb projektu. Wybierz RGB z jej wzornika.",
    );
    return;
  }
  rememberEdit();
  for (const p of R.pal)
    if (hex(p.c) === selCol) {
      p.c = c;
      p.l = lab(...c);
      if (paint) {
        p.id = paint.id || "paint-" + hex(c).slice(1);
        p.name = paint.name || "";
        p.code = paint.code || "";
      }
    }
  rf(R);
  rpv();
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
$("palette-file").onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f || f.size > 1e6) throw Error("Paleta przekracza 1 MB.");
    const p = JSON.parse(await f.text());
    if (p.format !== "pbn-palette") throw Error("Nieprawidłowy format palety.");
    const colors = validatePalette(p.colors);
    lists.push({ n: f.name, p: colors });
    sel(lists.length - 1);
    msg("Zaimportowano paletę.");
  } catch (err) {
    msg(err.message);
  }
};
function printTiles(format) {
  if (!R) return;
  const r = R,
    [w, h] = format === "A3" ? [297, 420] : [210, 297],
    pw = w - 20,
    ph = h - 25,
    mm = 10 / r.px,
    cols = Math.ceil((r.W * mm) / pw),
    rows = Math.ceil((r.H * mm) / ph),
    base = svg(false);
  let pages = "";
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const svg = base.replace(
        /width="[^"]+" height="[^"]+" viewBox="[^"]+"/,
        `width="${pw}mm" height="${ph}mm" viewBox="${(x * pw) / mm} ${(y * ph) / mm} ${pw / mm} ${ph / mm}"`,
      );
      pages += `<section>${svg}<footer>${x + 1}/${cols}, ${y + 1}/${rows} · ${format} · skala 100%, wyłącz dopasowanie</footer></section>`;
    }
  const problems = r.labels.filter((l) => l.unresolved);
  pages += `<article><h1>Legenda i kontrola wydruku</h1><p>Drukuj w skali 100%. Odcinek poniżej ma 50 mm. Krzyżyki oznaczają numery wymagające korekty; tabela podaje farbę i współrzędne od lewego górnego rogu.</p><div style="width:50mm;border-top:1px solid black">50 mm</div>`;
  for (const i of r.used) {
    const p = r.pal[i];
    pages += `<p><span style="display:inline-block;width:10mm;height:5mm;background:${hex(p.c)}"></span> ${r.num[i]} · ${xmlEscape(p.code || p.name || hex(p.c))} · ${((r.cnt[i] / r.cm.length) * 100).toFixed(1)}%</p>`;
  }
  if (problems.length)
    pages +=
      "<h2>Pola do korekty</h2><table><tr><th>Pole</th><th>Farba</th><th>X mm</th><th>Y mm</th></tr>" +
      problems
        .map(
          (l) =>
            `<tr><td>${l.r}</td><td>${l.text}</td><td>${(l.x * mm).toFixed(1)}</td><td>${(l.y * mm).toFixed(1)}</td></tr>`,
        )
        .join("") +
      "</table>";
  pages +=
    "<h2>Atlas detali — powiększenia z odnośnikami</h2>" +
    detailGuide(r) +
    "</article>";
  const content = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>Druk ${format}</title><style>@page{size:${format};margin:10mm}body{margin:0;font:11px sans-serif}section{width:${pw}mm;height:${ph + 5}mm;position:relative;break-after:page;overflow:hidden}section svg{display:block}footer{position:absolute;bottom:1mm;background:white}article{break-before:page}td,th{padding:2mm}button{margin:10px}@media print{button{display:none}}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style><button onclick="print()">Drukuj / zapisz PDF</button>${pages}</html>`;
  dl(new Blob([content], { type: "text/html" }), `druk-${format}.html`);
  msg(
    "Otwórz pobrany plik druku. Ustaw skalę 100% i wyłącz nagłówki przeglądarki.",
  );
}
$("print-a4").onclick = () => printTiles("A4");
$("print-a3").onclick = () => printTiles("A3");
const guideButton = document.createElement("button");
guideButton.textContent = "Atlas detali";
guideButton.onclick = () => {
  if (!R) return;
  const html =
    '<!doctype html><meta charset="utf-8"><title>Atlas detali</title><style>body{font:11px sans-serif}@page{size:A4;margin:10mm}figure{vertical-align:top}</style><h1>Atlas detali — odnośniki do małych pól</h1><p>Współrzędne od lewego górnego rogu płótna. Pole zaznaczone złotym kolorem; odnośnik podaje numer farby. Powiększenia nie są w skali 1:1.</p>' +
    detailGuide(R);
  dl(new Blob([html], { type: "text/html" }), "atlas-detali.html");
};
$("bar").append(guideButton);
// Supplement the palette legend with a machine-readable quality report.
const reportButton = document.createElement("button");
reportButton.textContent = "Raport pól";
reportButton.onclick = () => {
  if (R)
    dl(
      new Blob(
        [
          JSON.stringify(
            {
              quality: R.quality,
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
