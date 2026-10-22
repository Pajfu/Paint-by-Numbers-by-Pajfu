const $ = (id) => document.getElementById(id),
  PX = 10,
  tick = createTaskYield();
const SZ = {
  "45x45": [45, 45, 40, 40],
  "45x55": [45, 55, 40, 50],
  "45x65": [45, 65, 40, 60],
  "55x75": [55, 75, 50, 70],
  "65x65": [65, 65, 60, 60],
  "65x85": [65, 85, 60, 80],
};
const dm = (k, l) => {
  const [w, h, a, b] = SZ[k];
  return l ? [h, w, b, a] : [w, h, a, b];
};
const TB = [
  ["crop", "Kadr"],
  ["pv", "Podgląd / edycja"],
  ["done", "Ukończony"],
  ["pnt", "Pomalowany z numerami"],
  ["tpl", "Wzornik"],
  ["pal", "Wzornik kolorów"],
  ["var", "Warianty seedów"],
];
let img,
  orig,
  orig0,
  imgSeq = 0,
  excl = new Set(),
  selCol = "",
  aiRes,
  job,
  jobs = [],
  jb = {},
  bgimg,
  rot = 0,
  fx = 0,
  fy = 0,
  pal = [],
  lists = [],
  li = 0,
  R,
  hist = [],
  crop = { x: 0.5, y: 0.5, z: 1 },
  tab = "crop",
  hv = -1;
let imageLoadRevision = 0,
  backgroundLoadRevision = 0;
function resultMatchesFrame(r = R) {
  return (
    !!r && (!r.frameKey || r !== R || r.frameKey === imgSeq + "|" + crKey())
  );
}
const MINF = (px) => (6 / 72) * 2.54 * px,
  hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join(""),
  lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2],
  dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const rnd = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function lab(r, g, b) {
  const f = (v) =>
    (v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  r = f(r);
  g = f(g);
  b = f(b);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505,
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b,
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089,
    h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * h(y) - 16, 500 * (h(x) - h(y)), 200 * (h(y) - h(z))];
}
const mk = (c) => ({ c, on: true, l: lab(...c) });
// ---- Wskazówka sceny: jedno semantyczne sterowanie detekcją (oczy/nos/usta są wewnętrzną częścią „ludzi”) ----
const SCH = {
  auto: "Program sam próbuje wykryć ludzi i zwierzęta; bez pewnej detekcji działa jak zwykła segmentacja.",
  none: "Bez wykrywania ludzi i zwierząt – scena traktowana jak pejzaż.",
  people: "Zakłada ludzi: dokładne oczy, nos, usta i okulary.",
  animals: "Zakłada zwierzęta (priorytet: psy i koty).",
  both: "Zakłada ludzi i zwierzęta.",
};
function scn() {
  const v = $("sc").value,
    hu = v === "auto" || v === "people" || v === "both",
    a = v === "auto" || v === "animals" || v === "both";
  return {
    v,
    hu,
    a,
    sureH: v === "people" || v === "both",
    sureA: v === "animals" || v === "both",
    fd: hu,
    ff: hu && $("ff").checked,
    e: hu,
    n: hu,
    m: hu,
    g: hu && $("gl").checked,
  };
}
const anSure = () => (scn().sureA ? "s" : "a"),
  scHint = () => {
    $("sch").textContent = SCH[$("sc").value] || "";
  };
// ---- domyślna lista startowa i wykluczanie kolorów ----
const exSave = () => {
  try {
    sessionStorage.setItem("pbn-excl", JSON.stringify([...excl]));
  } catch (_) {}
};
function restoreExcludedColor(h) {
  if (operationBusy) return;
  if (h) excl.delete(h);
  else excl.clear();
  exSave();
  rex();
  rp();
  ruc();
}
function syncImageColors() {
  const panel = $("image-colors");
  if (!panel) return;
  panel.hidden =
    !img ||
    !["settings", "edit", "export"].includes(document.body.dataset.stage);
  if (panel.hidden) return;
  const current = !!R?.used && resultMatchesFrame(),
    free = $("free").checked,
    available = pal.filter((p) => p.on && !excl.has(hex(p.c))).length;
  const orderEditor = !$("order-editor").hidden;
  for (const id of ["regenerate-colors", "regenerate-image"]) {
    $(id).hidden = !current || (id === "regenerate-colors" && !excl.size);
    $(id).disabled = operationBusy || !current;
  }
  $("regenerate-image").textContent = excl.size
    ? `Generuj ponownie · wykluczenia: ${excl.size}`
    : "Generuj ponownie";
  const signature = JSON.stringify([
    current ? R.used.length : -1,
    free,
    operationBusy,
    orderEditor,
    [...excl],
    lists[li]?.n,
    pal.map((p) => [p.c, p.on, p.code, p.name]),
  ]);
  if (panel.dataset.signature === signature) return;
  panel.dataset.signature = signature;
  $("image-colors-summary").textContent = [
    ...(current ? [`${R.used.length} użytych w obrazie`] : []),
    free ? "paleta automatyczna" : `${available} dostępnych farb`,
    `${excl.size} wykluczonych`,
  ].join(" · ");
  $("image-colors-used").hidden = !current;
  $("image-colors-note").textContent =
    "Wykluczenia dotyczą następnej generacji — nie zmieniają obecnego obrazu. " +
    (orderEditor
      ? "Generuj ponownie przygotuje nowy podgląd. Następnie zapisz nową wersję zamówienia; stare wyniki pozostaną zachowane. Ręczne poprawki nie są przenoszone do nowej generacji."
      : "Kliknij Generuj ponownie, aby zastosować je bez wychodzenia z edycji. Nowy wzór zastąpi bieżący; ręczne poprawki nie są przenoszone.");
  $("image-colors-available-title").textContent = free
    ? "Dobór kolorów automatyczny"
    : `Paleta do następnej generacji: ${lists[li]?.n || "wybrana"} · ${available}/${pal.length} dostępnych`;
  const grid = $("image-colors-available");
  grid.replaceChildren();
  grid.hidden = free;
  $("image-colors-available-note").textContent = free
    ? "Program dobierze kolory spoza listy, respektując wykluczenia."
    : "Dostępne farby to zbiór do wyboru — generator nie musi użyć ich wszystkich. Wyłączone farby pomija; listę zmienisz w Dostosuj ustawienia → Lista kolorów.";
  if (!free)
    for (const p of pal) {
      const h = hex(p.c),
        excluded = excl.has(h),
        tile = document.createElement("span"),
        swatch = document.createElement("span"),
        name = document.createElement("span");
      tile.className =
        "image-color-chip" +
        (excluded ? " excluded" : !p.on ? " inactive" : "");
      swatch.className = "image-color-swatch";
      swatch.style.background = h;
      name.textContent = `${p.code || h.toUpperCase()} · ${excluded ? "Wykluczony" : p.on ? "Dostępny" : "Wyłączony"}`;
      tile.title = [p.name, p.code, h.toUpperCase()]
        .filter(Boolean)
        .join(" · ");
      tile.append(swatch, name);
      grid.append(tile);
    }
  const exclusions = $("image-colors-excluded");
  exclusions.replaceChildren();
  $("image-colors-excluded-title").textContent =
    `Wykluczone z następnej generacji (${excl.size})`;
  if (!excl.size) exclusions.textContent = "Brak wykluczonych kolorów.";
  for (const h of excl) {
    const button = document.createElement("button"),
      swatch = document.createElement("span"),
      name = document.createElement("span");
    button.type = "button";
    button.className = "image-color-chip excluded";
    button.setAttribute("aria-label", `Przywróć kolor ${h.toUpperCase()}`);
    button.disabled = operationBusy;
    swatch.className = "image-color-swatch";
    swatch.style.background = h;
    name.textContent = `${h.toUpperCase()} · Przywróć`;
    button.append(swatch, name);
    button.onclick = () => restoreExcludedColor(h);
    exclusions.append(button);
  }
  $("image-colors-restore").disabled = operationBusy || !excl.size;
  $("image-colors-restore").onclick = () => restoreExcludedColor();
}
function rex() {
  const o = $("exl");
  o.innerHTML = "";
  excl.forEach((h) => {
    const i = document.createElement("i");
    i.style.background = h;
    i.title = h + " – kliknij, aby przywrócić";
    i.onclick = () => restoreExcludedColor(h);
    o.append(i);
  });
  $("exn").textContent = excl.size ? `(${excl.size})` : "";
  $("exa").disabled = !excl.size;
  syncImageColors();
}
function exclude(h) {
  if (operationBusy) return;
  if (!/^#[0-9a-f]{6}$/i.test(h || "")) return;
  h = h.toLowerCase();
  excl.add(h);
  exSave();
  rex();
  rp();
  ruc();
  msg(`Wykluczono ${h.toUpperCase()} – zadziała przy następnym generowaniu.`);
}
function ruc() {
  syncColorPanelActions();
  syncImageColors();
  const o = $("ucp");
  if (!o) return;
  o.innerHTML = "";
  if (!R || !R.used) {
    $("exb").disabled = true;
    return;
  }
  R.used.forEach((pi) => {
    const p = R.pal[pi],
      h = hex(p.c),
      d = document.createElement("button");
    d.type = "button";
    d.disabled = operationBusy;
    d.className = "used-color-item" + (excl.has(h) ? " excluded" : "");
    d.setAttribute("aria-pressed", String(selCol === h));
    d.setAttribute(
      "aria-label",
      `Kolor ${R.num[pi]} ${h.toUpperCase()}${excl.has(h) ? " — wykluczony z następnej generacji" : ""}`,
    );
    d.style.cssText =
      "cursor:pointer;" +
      (selCol === h ? "border-color:var(--a);background:#3a3520" : "");
    d.innerHTML = `<div class="used-color-num">${R.num[pi]}</div><div class="used-color-swatch" style="background:${h}"></div><div class="used-color-info"><div class="used-color-hex">${h.toUpperCase()}</div><div class="used-color-pct">${((R.cnt[pi] / R.cm.length) * 100).toFixed(1)}%${excl.has(h) ? " · wykluczony" : ""}</div></div>`;
    d.onclick = () => {
      selCol = selCol === h ? "" : h;
      ruc();
    };
    o.append(d);
  });
  $("exb").disabled = operationBusy || !selCol || excl.has(selCol);
  $("exb").textContent = selCol
    ? `Wyklucz ${selCol.toUpperCase()} z kolejnej generacji`
    : "Wyklucz zaznaczony kolor z kolejnej generacji";
}
function rp() {
  const o = $("pl");
  o.innerHTML = "";
  pal.forEach((p) => {
    const i = document.createElement("i");
    i.style.background = hex(p.c);
    i.title = hex(p.c);
    i.className = excl.has(hex(p.c)) ? "ex" : p.on ? "" : "off";
    i.onclick = () => {
      if (
        p.on &&
        lists === paletteLibrary.palettes &&
        lists[li].id === paletteLibrary.defaultId &&
        pal.filter((c) => c.on).length === 1
      )
        return msg(
          "Domyślna paleta musi mieć przynajmniej jeden włączony kolor.",
        );
      p.on = !p.on;
      rp();
    };
    o.append(i);
  });
  $("pc").textContent =
    `(${pal.filter((p) => p.on && !excl.has(hex(p.c))).length}/${pal.length})`;
  save();
  syncImageColors();
}
// ---------- kadr ----------
function cr() {
  const [w, h] = dm($("size").value, $("land").checked);
  return cropRectangle(img.naturalWidth, img.naturalHeight, w, h, crop);
}
function frame(x, W, H, w, h, fw, fh, lw) {
  const mx = ((w - fw) / 2 / w) * W,
    my = ((h - fh) / 2 / h) * H;
  x.fillStyle = "rgba(0,0,0,.35)";
  x.fillRect(0, 0, W, my);
  x.fillRect(0, H - my, W, my);
  x.fillRect(0, my, mx, H - 2 * my);
  x.fillRect(W - mx, my, mx, H - 2 * my);
  x.strokeStyle = "#e8c547";
  x.lineWidth = lw;
  x.setLineDash([lw * 5, lw * 3]);
  x.strokeRect(mx, my, W - 2 * mx, H - 2 * my);
  x.setLineDash([]);
}
function dc() {
  $("crop-empty").hidden = !!img;
  $("crop-content").hidden = !img;
  if (!img) return;
  const [w, h, fw, fh] = dm($("size").value, $("land").checked),
    c = $("cc"),
    x = c.getContext("2d");
  c.width = Math.max(
    220,
    Math.min(
      1100,
      $("workspace").clientWidth - 48,
      Math.round((innerHeight * 0.52 * w) / h),
    ),
  );
  c.height = Math.round((c.width * h) / w);
  bgfill(x, c.width, c.height);
  x.drawImage(img, ...cr(), 0, 0, c.width, c.height);
  frame(x, c.width, c.height, w, h, fw, fh, 2);
}
let dr;
const cc = $("cc");
cc.onpointerdown = (e) => {
  dr = [e.clientX, e.clientY];
  cc.setPointerCapture(e.pointerId);
};
cc.onpointermove = (e) => {
  if (!dr || !img) return;
  const [, , cw, ch] = cr();
  crop.x = Math.max(
    0,
    Math.min(
      1,
      crop.x - (((e.clientX - dr[0]) / cc.clientWidth) * cw) / img.naturalWidth,
    ),
  );
  crop.y = Math.max(
    0,
    Math.min(
      1,
      crop.y -
        (((e.clientY - dr[1]) / cc.clientHeight) * ch) / img.naturalHeight,
    ),
  );
  dr = [e.clientX, e.clientY];
  dc();
};
cc.onpointerup = () => (dr = 0);
$("zm").oninput = (e) => {
  crop.z = +e.target.value;
  dc();
};
$("size").onchange = $("land").onchange = $("bg").oninput = dc;
function tf(keep) {
  if (!orig) return;
  imgSeq++;
  img = transformCropImage(orig, {
    rot,
    flipX: !!fx,
    flipY: !!fy,
    angle: +$("ang").value,
  });
  if (!keep) {
    crop = { x: 0.5, y: 0.5, z: 1 };
    $("zm").value = 1;
  }
  dc();
}
$("rl").onclick = () => {
  rot = (rot + 3) % 4;
  tf();
};
$("rr").onclick = () => {
  rot = (rot + 1) % 4;
  tf();
};
$("fh").onclick = () => {
  fx ^= 1;
  tf();
};
$("fv").onclick = () => {
  fy ^= 1;
  tf();
};
$("rs").onclick = () => {
  rot = fx = fy = 0;
  $("ang").value = 0;
  tf();
};
$("ang").oninput = () => tf(1);
$("bgf").onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f || operationBusy) return;
  const request = ++backgroundLoadRevision,
    sourceRevision = imgSeq,
    url = URL.createObjectURL(f),
    i = new Image();
  i.onload = () => {
    URL.revokeObjectURL(url);
    if (
      request !== backgroundLoadRevision ||
      sourceRevision !== imgSeq ||
      operationBusy
    )
      return;
    bgimg = i;
    backgroundRevision++;
    dc();
  };
  i.onerror = () => {
    URL.revokeObjectURL(url);
    if (request === backgroundLoadRevision) msg("Nie udało się wczytać tła.");
  };
  i.src = url;
};
$("bgx").onclick = () => {
  backgroundLoadRevision++;
  bgimg = null;
  backgroundRevision++;
  $("bgf").value = "";
  dc();
};
$("dk2").onclick = () => aiDl();
$("cpp").onclick = () => aiCopy();
$("dk").onclick = () => {
  if (img) wk(40, 1).toBlob((b) => dl(b, `kadr-${$("size").value}.png`));
};
function lf(f) {
  if (operationBusy) return;
  if (!f) return;
  const request = ++imageLoadRevision,
    sourceRevision = imgSeq;
  if (!/^image\//.test(f.type)) {
    msg("To nie jest plik obrazu.");
    return;
  }
  const u = URL.createObjectURL(f),
    i = new Image();
  i.onerror = () => {
    URL.revokeObjectURL(u);
    if (request === imageLoadRevision) msg("Nie udało się wczytać obrazu.");
  };
  i.onload = () => {
    URL.revokeObjectURL(u);
    // Decoding may finish after a generation was started on the current image.
    if (
      operationBusy ||
      request !== imageLoadRevision ||
      sourceRevision !== imgSeq
    )
      return;
    if (!confirmPaintingReplacement()) return;
    let transformed;
    try {
      transformed = transformCropImage(i, {
        rot: 0,
        flipX: false,
        flipY: false,
        angle: 0,
      });
    } catch (error) {
      msg("Nie udało się wczytać obrazu: " + error.message);
      return;
    }
    orig0 = orig = i;
    rot = 0;
    fx = 0;
    fy = 0;
    $("ang").value = 0;
    bgimg = null;
    backgroundLoadRevision++;
    backgroundRevision++;
    $("bgf").value = "";
    aiReset();
    img = transformed;
    imgSeq++;
    preparedFrame = null;
    R = null;
    hist = [];
    redoStack = [];
    selCol = "";
    crop = { x: 0.5, y: 0.5, z: 1 };
    $("zm").value = 1;
    workflowView.cropKey = null;
    workflowView.editorScroll = null;
    workflowView.settingsMode = "";
    ruc();
    tabTo("crop");
    resetRecommendationChoice();
  };
  i.src = u;
}
$("fi").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  lf(file);
};
document.ondragover = (e) => e.preventDefault();
document.ondrop = (e) => {
  e.preventDefault();
  lf(e.dataTransfer.files[0]);
};
function bgfill(x, w, h) {
  x.fillStyle = $("bg").value;
  x.fillRect(0, 0, w, h);
  if (bgimg) {
    const k = Math.max(w / bgimg.naturalWidth, h / bgimg.naturalHeight),
      dw = bgimg.naturalWidth * k,
      dh = bgimg.naturalHeight * k;
    x.drawImage(bgimg, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
}
function outputPx() {
  const limit = +$("production-profile").value;
  if (!limit || !img) return +$("px").value;
  const [w, h] = dm($("size").value, $("land").checked);
  const [, , cw, ch] = cr();
  return Math.min(limit / Math.max(w, h), cw / w, ch / h);
}
$("production-profile").onchange = () => {
  const profile = $("production-profile").value;
  if (profile !== "physical") {
    $("min-facet-pixels").value = profile === "2000" ? 13 : 16;
    $("nc").value = 30;
    $("ncv").textContent = 30;
  }
};
// Paintability is a post-processing choice, not an input/preset change.
function wk(px, nb, tr) {
  const [w, h] = dm($("size").value, $("land").checked),
    c = document.createElement("canvas");
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const x = c.getContext("2d");
  if (!tr) bgfill(x, c.width, c.height);
  if (!nb && $("production-profile").value === "physical")
    x.filter = `blur(${px >= 8 ? 1 : 0.5}px)`;
  x.drawImage(img, ...cr(), 0, 0, c.width, c.height);
  return c;
}
// ---------- algorytmy ----------
