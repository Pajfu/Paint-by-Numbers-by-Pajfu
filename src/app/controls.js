function dl(b, n) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = n;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
}
function msg(t) {
  $("st").textContent = t;
  updateTaskProgress(t);
}
const pn = (m, n) => exportPNG(m, n);
function rpv() {
  return withPreviewReview(R, renderPreview);
}
function renderPreview() {
  updateQuality();
  renderEditorCanvas();
  refreshColorPanel();
  ruc();
  const g = R.dbg;
  $("dbgw").hidden = !g;
  if (g) {
    $("dbgp").replaceChildren(g.canvas);
    $("dbgt").textContent = g.text;
  }
}
// A display switch only: reuse the current smooth partition, including drafts.
// Do not finalize edits or rerun production QA to hide the lines and numbers.
function renderEditorCanvas() {
  const viewport = $("editor-viewport"),
    retainedScroll =
      editorView.source === R
        ? { left: viewport.scrollLeft, top: viewport.scrollTop }
        : null;
  const c = paint(
    R,
    editorRenderScale(R),
    editorPaintMode(),
    !editorView.finished && $("fr").checked,
  );
  c.id = "pv";
  const o = $("ov");
  o.width = c.width;
  o.height = c.height;
  $("stk").replaceChildren(c, o);
  syncEditorView();
  if (retainedScroll) {
    viewport.scrollLeft = retainedScroll.left;
    viewport.scrollTop = retainedScroll.top;
  }
  hv = -1;
}
function tabTo(t) {
  if (
    !["crop", "settings", "orders", "var"].includes(t) &&
    !resultMatchesFrame()
  )
    t = "crop";
  const changed = tab !== t;
  if (tab === "pv" && t !== "pv" && R)
    workflowView.editorScroll = {
      source: R,
      left: $("editor-viewport").scrollLeft,
      top: $("editor-viewport").scrollTop,
    };
  tab = t;
  if (t !== "pv") $("pop").hidden = true;
  TB.forEach(([k], i) => {
    $("p-" + k).classList.toggle("on", k === t);
    $("tb").children[i].classList.toggle("on", k === t);
  });
  syncWorkflowLayout(t);
  if (t === "crop") dc();
  else if (R) {
    if (t === "pv") {
      rpv();
      if (workflowView.editorScroll?.source === R) {
        $("editor-viewport").scrollLeft = workflowView.editorScroll.left;
        $("editor-viewport").scrollTop = workflowView.editorScroll.top;
      }
    } else if (t === "pal") $("p-pal").firstChild.replaceChildren(sheet(R));
    else if (!["var", "settings", "orders"].includes(t))
      $("p-" + t).firstChild.replaceChildren(
        paint(R, Math.min(3, 1600 / Math.max(R.W, R.H)), t),
      );
  }
  if (changed) window.scrollTo(0, 0);
}
async function gen() {
  if (!img) return msg("Najpierw wgraj obraz.");
  if (!$("dt").value) {
    msg("Najpierw wybierz poziom trudności, aby dobrać ustawienia.");
    $("dt").focus();
    return;
  }
  if (!$("free").checked && !pal.some((p) => p.on && !excl.has(hex(p.c))))
    return alert(
      "Brak dostępnych kolorów: włącz kolor w palecie lub przywróć wykluczone.",
    );
  $("go").disabled = $("go2").disabled = true;
  const token = operation,
    frameKey = imgSeq + "|" + crKey();
  const generationStart = performance.now();
  msg("Generowanie…");
  await tick();
  try {
    const buildStart = performance.now();
    const built = await build(+$("seed").value || 0, outputPx());
    const buildMs = performance.now() - buildStart,
      preparationStart = performance.now();
    await prepareProduction(built);
    checkOperation(token);
    if (imgSeq + "|" + crKey() !== frameKey || built.frameKey !== frameKey)
      throw Error(
        "Zdjęcie lub kadr zmieniły się podczas generowania. Wygeneruj wzór ponownie.",
      );
    const preparationMs = performance.now() - preparationStart,
      finalStart = performance.now();
    R = built;
    if (R.fieldBudget?.adjustment) {
      $("dt").value = String(R.dt);
      upd();
    }
    selCol = "";
    hist = [];
    redoStack = [];
    // prepareProduction already refreshed every raster mutation and validated
    // the final adaptive graph. Publishing it needs no second baseline rebuild.
    R.generationTiming = {
      buildMs,
      preparationMs,
      finalizeMs: performance.now() - finalStart,
      previewMs: 0,
      totalMs: 0,
      contours: R.adaptiveState?.report.timings
        ? { ...R.adaptiveState.report.timings }
        : undefined,
    };
    msg(
      (R.nf > 0
        ? `Wykryto twarzy: ${R.nf}`
        : R.nf < 0
          ? "Detektor twarzy niedostępny – użyto wykrywania odcieni skóry"
          : `Gotowe · kolorów: ${R.used.length}`) +
        (R.feat ? ` · precyzja: ${R.feat}` : "") +
        (R.mode ? ` · ${R.mode}` : ""),
    );
    const previewStart = performance.now();
    withPreviewReview(R, () => {
      tabTo("pv");
      R.generationTiming.previewMs = performance.now() - previewStart;
      R.generationTiming.totalMs = performance.now() - generationStart;
      updateQuality();
    });
  } catch (e) {
    msg("Błąd: " + e.message);
  }
  $("go").disabled = $("go2").disabled = false;
}
// View-only cache, owned by the immutable geometry object. It never enters a
// project or the engine's QA. rf/adaptive replacement produces a new geometry.
const fieldSelectionCache = new WeakMap();
function fieldSelection(r) {
  const geometry = r.geometry;
  let cached = fieldSelectionCache.get(geometry);
  if (cached?.W === r.W && cached.H === r.H && cached.px === r.px)
    return cached;
  const paths = new Array(geometry.paths.length),
    context = document.createElement("canvas").getContext("2d"),
    // Adaptive paths are bounded by their flattened polygons plus this error.
    // pathData also rounds polygon coordinates to three decimal places.
    pad = ((geometry.flattenErrorMm || 0) * r.px) / 10 + 0.001;
  const entries = geometry.paths.map((loops, id) => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of loops)
      for (const [x, y] of ring) {
        box[0] = Math.min(box[0], x - pad);
        box[1] = Math.min(box[1], y - pad);
        box[2] = Math.max(box[2], x + pad);
        box[3] = Math.max(box[3], y + pad);
      }
    return { id, box };
  });
  function tree(items) {
    if (!items.length) return null;
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    let maxId = -1;
    for (const entry of items) {
      maxId = Math.max(maxId, entry.id);
      box[0] = Math.min(box[0], entry.box[0]);
      box[1] = Math.min(box[1], entry.box[1]);
      box[2] = Math.max(box[2], entry.box[2]);
      box[3] = Math.max(box[3], entry.box[3]);
    }
    if (items.length <= 8) return { box, maxId, items };
    const axis = box[2] - box[0] >= box[3] - box[1] ? 0 : 1;
    items.sort(
      (a, b) =>
        a.box[axis] + a.box[axis + 2] - (b.box[axis] + b.box[axis + 2]) ||
        a.id - b.id,
    );
    const middle = items.length >> 1;
    return {
      box,
      maxId,
      left: tree(items.slice(0, middle)),
      right: tree(items.slice(middle)),
    };
  }
  const root = tree(entries.slice()),
    contains = (box, x, y) =>
      x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3],
    path = (id) =>
      (paths[id] ||= new Path2D(
        geometry.faceData?.[id] || PBN.pathData(geometry.paths[id]),
      ));
  cached = {
    W: r.W,
    H: r.H,
    px: r.px,
    path,
    hit(x, y) {
      if (!(x >= 0 && y >= 0 && x < r.W && y < r.H)) return -1;
      let found = -1;
      function visit(node) {
        if (!node || node.maxId <= found || !contains(node.box, x, y)) return;
        if (node.items) {
          for (const entry of node.items)
            if (
              entry.id > found &&
              contains(entry.box, x, y) &&
              context.isPointInPath(path(entry.id), x, y, "evenodd")
            )
              found = entry.id;
        } else {
          visit(node.right);
          visit(node.left);
        }
      }
      // On an exact shared boundary the last painted (highest ID) face wins.
      visit(root);
      return found;
    },
  };
  fieldSelectionCache.set(geometry, cached);
  return cached;
}
function at(e) {
  const b = $("pv").getBoundingClientRect(),
    x = ((e.clientX - b.left) / b.width) * R.W,
    y = ((e.clientY - b.top) / b.height) * R.H;
  return fieldSelection(R).hit(x, y);
}
function drawFieldHover(id) {
  const overlay = $("ov"),
    context = overlay.getContext("2d");
  context.setTransform(overlay.width / R.W, 0, 0, overlay.height / R.H, 0, 0);
  context.clearRect(0, 0, R.W, R.H);
  hv = id;
  if (id >= 0) {
    context.fillStyle = "rgba(232,197,71,0.627)";
    context.fill(fieldSelection(R).path(id), "evenodd");
  }
}
const stk = $("stk");
stk.onpointermove = (e) => {
  if (!R || tab !== "pv" || editorView.finished) return;
  const r = at(e);
  if (r === hv) return;
  drawFieldHover(r);
};
stk.onpointerleave = () => {
  if (R && hv >= 0) drawFieldHover(-1);
};
stk.onclick = (e) => {
  if (!R || editorView.finished) return;
  const r = at(e);
  if (r >= 0) {
    selCol = hex(R.pal[R.cm[R.a.od[R.a.off[r]]]].c);
    ruc();
    pop(e, r);
  }
};
function apply(r, c) {
  if (!R || operationBusy || R.a.fields[r].color === c) return;
  return editResult((candidate) => {
    const a = R.a;
    for (let q = a.off[r]; q < a.off[r + 1]; q++) candidate.cm[a.od[q]] = c;
  }, true);
}
function undo() {
  if (operationBusy || !resultMatchesFrame() || !hist.length) return;
  return restoreEdit(hist.at(-1), () => {
    redoStack.push(editSnapshot());
    hist.pop();
  });
}
function refreshColorPanel() {
  if ($("pop").hidden) return;
  if (colorPanel.source !== R || tab !== "pv" || editorView.finished) {
    $("pop").hidden = true;
    return;
  }
  const r = R.a.id[colorPanel.pixel];
  if (r == null || r < 0) $("pop").hidden = true;
  else pop(null, r, colorPanel.pixel);
}
function pop(e, r, pixel = R.a.od[R.a.off[r]]) {
  const p = $("pop"),
    opening = p.hidden,
    sourceColor = hex(R.pal[R.a.fields[r].color].c);
  colorPanel.source = R;
  colorPanel.pixel = pixel;
  selCol = sourceColor;
  $("color-panel-body").innerHTML =
    '<label class="picker-row">Próbnik <input type="color" id="pk"><span id="picker-color"></span></label><small>Próbnik wybiera najbliższą dostępną farbę.</small><div id="paint-groups"></div><button id="pxb">Wyklucz ten kolor z kolejnej generacji</button>';
  p.querySelector("b").textContent =
    "Pole " + r + " · farba " + R.num[R.a.fields[r].color];
  $("pk").value = sourceColor;
  $("picker-color").textContent = sourceColor.toUpperCase();
  $("pxb").onclick = () => {
    exclude(sourceColor);
    refreshColorPanel();
  };
  const contact = new Map();
  for (const [id, length] of R.a.fields[r].neighbors) {
    const i = R.a.fields[id].color;
    contact.set(i, (contact.get(i) || 0) + length);
  }
  const neighbors = [...contact.keys()].sort(
    (a, b) => contact.get(b) - contact.get(a) || R.num[a] - R.num[b],
  );
  const seen = new Set(),
    entries = [];
  function choose(q, index) {
    if (operationBusy) return;
    if (index != null) return apply(r, index);
    else {
      if (R.pal.length >= 250) return msg("Limit indeksów kolorów.");
      return editResult((candidate) => {
        candidate.pal.push(structuredClone(q));
        const i = candidate.pal.length - 1;
        for (let j = R.a.off[r]; j < R.a.off[r + 1]; j++)
          candidate.cm[R.a.od[j]] = i;
      }, true);
    }
  }
  function group(title, colors, neighbor = false) {
    const h = document.createElement("h5"),
      sw = document.createElement("div");
    h.textContent = title;
    sw.className = "sw";
    sw.dataset.group = neighbor ? "neighbors" : title;
    for (const { q, index } of colors) {
      const value = hex(q.c);
      if (seen.has(value) || q.on === false) continue;
      seen.add(value);
      entries.push({ q, index });
      const button = document.createElement("button");
      button.type = "button";
      button.className = "paint-choice" + (neighbor ? " neighbor" : "");
      button.dataset.color = value;
      button.style.background = value;
      button.textContent = index != null && R.num[index] ? R.num[index] : "+";
      button.style.color = lum(q.c) > 160 ? "#151515" : "#ffffff";
      button.style.textShadow = "none";
      button.title =
        (index != null ? "Farba " + R.num[index] : "Dodaj farbę") +
        " · " +
        (q.code || q.name || value.toUpperCase()) +
        (neighbor ? " · sąsiadujące pole" : "") +
        (excl.has(value) ? " · wykluczony z kolejnej generacji" : "");
      button.setAttribute("aria-label", button.title);
      button.onclick = () => choose(q, index);
      sw.append(button);
    }
    if (sw.children.length) $("paint-groups").append(h, sw);
  }
  group(
    "Z sąsiadujących pól",
    neighbors.map((index) => ({ q: R.pal[index], index })),
    true,
  );
  group(
    "Pozostałe kolory obrazu",
    R.used.map((index) => ({ q: R.pal[index], index })),
  );
  group("Pozostałe dostępne farby", [
    ...R.pal.map((q, index) => ({ q, index })),
    ...(R.availablePalette || []).map((q) => ({ q, index: null })),
  ]);
  $("pk").onchange = (event) => {
    const color = event.target.value,
      target = lab(
        ...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)),
      );
    let best = null,
      score = Infinity;
    for (const entry of entries) {
      const distance = dist(target, entry.q.l || lab(...entry.q.c));
      if (distance < score) {
        score = distance;
        best = entry;
      }
    }
    if (best) return choose(best.q, best.index);
  };
  p.hidden = false;
  if (!colorPanel.positioned) {
    p.style.left = (e?.clientX ?? 12) + "px";
    p.style.top = (e?.clientY ?? 12) + "px";
    colorPanel.positioned = true;
  }
  clampColorPanel();
  if (opening) $("close-color").focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("pop").hidden = true;
});
const ln = document.createElement("canvas");
ln.id = "lens";
ln.width = ln.height = 150;
document.body.append(ln);
function lens(c) {
  c.onpointermove = (e) => {
    const b = c.getBoundingClientRect(),
      z = 4,
      sw = (150 / z) * (c.width / b.width),
      x = ln.getContext("2d");
    x.clearRect(0, 0, 150, 150);
    x.imageSmoothingQuality = "high";
    x.drawImage(
      c,
      ((e.clientX - b.left) / b.width) * c.width - sw / 2,
      ((e.clientY - b.top) / b.height) * c.height - sw / 2,
      sw,
      sw,
      0,
      0,
      150,
      150,
    );
    ln.style.left = Math.min(e.clientX + 18, innerWidth - 170) + "px";
    ln.style.top = Math.min(e.clientY + 18, innerHeight - 170) + "px";
    ln.style.display = "block";
  };
  c.onpointerleave = () => (ln.style.display = "none");
}
function thumb(r) {
  if (!r.a) rf(r);
  return paint(r, Math.min(1, 900 / Math.max(r.W, r.H)), "done");
}
$("vb").onclick = () =>
  exclusive(async () => {
    if (!img) return;
    const s = +$("seed").value || 0,
      t = $("th"),
      n = Math.max(1, Math.min(30, +$("vn").value || 5)),
      px = outputPx(),
      bn = +$("nc").value,
      bd = +$("dt").value,
      sc = +$("vc").value || 0,
      ic = Math.max(1, +$("vci").value || 1),
      sd = +$("vd").value || 0,
      id = Math.max(1, +$("vdi").value || 1);
    t.innerHTML = "";
    let sharedSource = null;
    for (let i = 0; i < n; i++) {
      msg(`Wariant ${i + 1}/${n} (pełna dokładność)…`);
      await tick();
      const r = await build(s + i, px, {
        nc: Math.min(38, bn + Math.floor(i / ic) * sc),
        dt: Math.min(5, Math.round(bd + Math.floor(i / id) * sd)),
      });
      await prepareProduction(r);
      if (
        sharedSource &&
        r.sourceRGB?.length === sharedSource.length &&
        r.sourceRGB.every((v, p) => v === sharedSource[p])
      )
        r.sourceRGB = sharedSource;
      else sharedSource = r.sourceRGB;
      const c = thumb(r),
        u = new Set(r.cm).size,
        runs = packByteMap(r.cm),
        priorityRuns = packByteMap(r.pri),
        originalRuns = packByteMap(r.originalCM || r.cm),
        repairRuns = r.repairReferenceCM
          ? packByteMap(r.repairReferenceCM)
          : null;
      r.fm = null;
      r.cm = null;
      r.pri = null;
      r.originalCM = null;
      r.repairReferenceCM = null;
      r.a = null;
      r.geometry = null;
      r.labels = null;
      lens(c);
      const d = document.createElement("div");
      d.append(
        c,
        `seed ${r.seed} · ${u} kolorów · ${PBN.difficultyPreset(r.dt).label}`,
      );
      d.onclick = () => {
        if (operationBusy) return;
        $("seed").value = r.seed;
        $("nc").value = r.nc;
        $("dt").value = r.dt;
        upd();
        R = {
          ...r,
          cm: unpackByteMap(runs),
          pri: unpackByteMap(priorityRuns),
          originalCM: unpackByteMap(originalRuns),
          repairReferenceCM: repairRuns ? unpackByteMap(repairRuns) : null,
        };
        hist = [];
        redoStack = [];
        rf(R);
        msg(`Wariant: seed ${r.seed} · kolorów: ${R.used.length}`);
        tabTo("pv");
      };
      t.append(d);
    }
    msg("Gotowe");
  });
$("ap").onclick = () => {
  for (const m of $("pp").value.matchAll(
    /(\d{1,3})\s*[,;\s]\s*(\d{1,3})\s*[,;\s]\s*(\d{1,3})|#?([0-9a-f]{6})\b/gi,
  )) {
    const c = m[4]
      ? [0, 2, 4].map((j) => parseInt(m[4].substr(j, 2), 16))
      : [+m[1], +m[2], +m[3]];
    if (
      c.some((v) => v > 255) ||
      pal.length >= 250 ||
      pal.some((p) => hex(p.c) === hex(c))
    )
      continue;
    pal.push(mk(c));
  }
  $("pp").value = "";
  rp();
};
const DEF = "Picarta — paleta główna";
function save() {
  try {
    localStorage.setItem(
      "pbn-lists",
      JSON.stringify(
        lists.slice(1).map((l) => ({
          n: l.n,
          p: l.p.map((x) => ({ ...x, l: undefined })),
        })),
      ),
    );
  } catch (e) {}
}
function ld0() {
  lists = [
    {
      n: DEF,
      p: PICARTA.colors.map((p) => ({ ...structuredClone(p), l: lab(...p.c) })),
    },
  ];
  try {
    JSON.parse(localStorage.getItem("pbn-lists") || "[]").forEach((l) =>
      lists.push({
        n: l.n,
        p: l.p.map((p) =>
          Array.isArray(p)
            ? { c: p[0], on: !!p[1], l: lab(...p[0]) }
            : { ...p, l: lab(...p.c) },
        ),
      }),
    );
  } catch (e) {}
  {
    const dn = defName();
    li = Math.max(
      0,
      lists.findIndex((l) => l.n === dn),
    );
  }
  pal = lists[li].p;
  try {
    excl = new Set(
      JSON.parse(sessionStorage.getItem("pbn-excl") || "[]")
        .filter((v) => /^#[0-9a-f]{6}$/i.test(v))
        .map((v) => v.toLowerCase()),
    );
  } catch (e) {}
}
function rls() {
  const o = $("ls");
  o.innerHTML = "";
  lists.forEach((l, i) =>
    o.add(new Option(l.n + (l.n === defName() ? " ★ (startowa)" : ""), i)),
  );
  o.value = li;
  $("ld").disabled = $("cp").disabled = !li;
}
function sel(i) {
  li = i;
  pal = lists[li].p;
  rls();
  rp();
}
$("lds").onclick = () => {
  try {
    localStorage.setItem("pbn-default-list", lists[li].n);
    rls();
    msg("Domyślna lista startowa: " + lists[li].n);
  } catch (e) {
    msg("Nie udało się zapisać (localStorage niedostępny).");
  }
};
$("ldf").onclick = () => {
  try {
    localStorage.removeItem("pbn-default-list");
  } catch (e) {}
  sel(0);
  msg("Przywrócono fabryczną listę startową.");
};
$("exb").onclick = () => exclude(selCol);
$("exa").onclick = () => {
  excl.clear();
  exSave();
  rex();
  rp();
  ruc();
};
$("sc").onchange = scHint;
try {
  const savedDebug = localStorage.getItem("pbn-detection-debug");
  if (savedDebug !== null) $("detdbg").checked = savedDebug === "true";
} catch (e) {}
$("detdbg").addEventListener("change", () => {
  try {
    localStorage.setItem("pbn-detection-debug", String($("detdbg").checked));
  } catch (e) {}
});
$("ls").onchange = (e) => sel(+e.target.value);
$("ln").onclick = () => {
  const n = prompt("Nazwa nowej listy kolorów:");
  if (n && n.trim()) {
    lists.push({ n: n.trim(), p: [] });
    sel(lists.length - 1);
  }
};
$("lc").onclick = () => {
  const n = prompt("Nazwa kopii listy:", lists[li].n + " (kopia)");
  if (n && n.trim()) {
    lists.push({ n: n.trim(), p: pal.map((x) => ({ ...x })) });
    sel(lists.length - 1);
  }
};
$("ld").onclick = () => {
  if (li && confirm("Usunąć listę „" + lists[li].n + "”?")) {
    lists.splice(li, 1);
    sel(0);
  }
};
$("cp").onclick = () => {
  if (li) {
    pal.length = 0;
    rp();
  }
};
$("free").onchange = (e) => {
  $("pl").style.opacity = $("pp").style.opacity = e.target.checked ? 0.35 : 1;
};
$("rn").onclick = () => ($("seed").value = (Math.random() * 1e6) | 0);
$("go").onclick = $("go2").onclick = () => exclusive(gen);
function upd() {
  $("ncv").textContent = $("nc").value;
  syncSettingsSummary();
  if (!$("dt").value) {
    $("difficulty-hint").textContent =
      "Wybierz trudność. Program automatycznie przeanalizuje kadr i zastosuje rekomendowane ustawienia. Potem możesz je zmienić ręcznie lub kliknąć Generuj.";
    return;
  }
  const difficulty = PBN.difficultyPreset($("dt").value);
  $("difficulty-hint").textContent =
    ($("field-budget-mode").value === "custom"
      ? "Obowiązuje własny limit pól."
      : `Limit pól: ${Math.round(difficulty.factor * 100)}% limitu dla tego płótna i kadru; dokładną liczbę wyliczamy podczas generowania.`) +
    " Niższy poziom mocniej upraszcza słabą teksturę; Ekspercki zachowuje więcej podziałów. Kolory dobieramy osobno. Zmiana działa przy ponownym generowaniu; czytelność numerów i ochrona detali pozostają wymagane.";
}
$("nc").oninput = $("dt").oninput = upd;
$("dt").onchange = $("field-budget-mode").onchange = upd;
TB.forEach(([k, n]) => {
  const b = document.createElement("button");
  b.textContent = n;
  b.onclick = () => tabTo(k);
  $("tb").append(b);
});
Object.keys(SZ).forEach((k) =>
  $("size").add(new Option(k.replace("x", " × ") + " cm", k)),
);
[
  ["Cofnij zmianę", () => undo()],
  ["PNG: ukończony", () => pn("done", "ukonczony")],
  ["PNG: pomalowany z numerami", () => pn("pnt", "pomalowany-numery")],
  ["PNG: wzornik", () => pn("tpl", "wzornik")],
  [
    "PNG: wzornik kolorów",
    async () => {
      const canvas = sheet(R),
        name = `${R.size}-wzornik-kolorow.png`;
      try {
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        if (!blob)
          throw Error(
            "Nie udało się zapisać wzornika kolorów PNG. Spróbuj ponownie.",
          );
        dl(blob, name);
      } finally {
        canvas.width = canvas.height = 1;
      }
    },
  ],
  [
    "SVG: z kolorami",
    () =>
      dl(new Blob([svg(1)], { type: "image/svg+xml" }), `${R.size}-kolory.svg`),
  ],
  [
    "SVG: wzornik",
    () =>
      dl(
        new Blob([svg(0)], { type: "image/svg+xml" }),
        `${R.size}-wzornik.svg`,
      ),
  ],
].forEach(([n, f]) => {
  const b = document.createElement("button");
  b.textContent = n;
  b.onclick = async () => {
    try {
      if (n === "Cofnij zmianę") return await f();
      if ((await finishEditorEdits()) && productionReady(R)) return await f();
    } catch (error) {
      msg(error.message);
    }
  };
  (n === "Cofnij zmianę" ? $("bar") : $("export-options")).append(b);
});
ld0();
rls();
rp();
rex();
ruc();
scHint();
upd();
tabTo("crop");
