function dl(b, n) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = n;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
}
const msg = (t) => ($("st").textContent = t),
  pn = (m, n) => exportPNG(m, n);
function rpv() {
  updateQuality();
  const c = paint(
    R,
    Math.min(3, 1600 / Math.max(R.W, R.H)),
    "pv",
    $("fr").checked,
  );
  c.id = "pv";
  const o = $("ov");
  o.width = R.W;
  o.height = R.H;
  $("stk").replaceChildren(c, o);
  hd = null;
  hv = -1;
  ruc();
  const g = R.dbg;
  $("dbgw").hidden = !g;
  if (g) {
    $("dbgp").replaceChildren(g.canvas);
    $("dbgt").textContent = g.text;
  }
}
function tabTo(t) {
  tab = t;
  TB.forEach(([k], i) => {
    $("p-" + k).classList.toggle("on", k === t);
    $("tb").children[i].classList.toggle("on", k === t);
  });
  $("bar").hidden = !R || t === "crop";
  if (t === "crop") dc();
  else if (R) {
    if (t === "pv") rpv();
    else if (t === "pal") $("p-pal").firstChild.replaceChildren(sheet(R));
    else if (t !== "var")
      $("p-" + t).firstChild.replaceChildren(
        paint(R, Math.min(3, 1600 / Math.max(R.W, R.H)), t),
      );
  }
}
async function gen() {
  if (!img) return alert("Najpierw wgraj obraz.");
  if (!$("free").checked && !pal.some((p) => p.on && !excl.has(hex(p.c))))
    return alert(
      "Brak dostępnych kolorów: włącz kolor w palecie lub przywróć wykluczone.",
    );
  $("go").disabled = $("go2").disabled = true;
  const generationStart = performance.now();
  msg("Generowanie…");
  await tick();
  try {
    const buildStart = performance.now();
    const built = await build(+$("seed").value || 0, outputPx());
    const buildMs = performance.now() - buildStart,
      preparationStart = performance.now();
    await prepareProduction(built);
    const preparationMs = performance.now() - preparationStart,
      finalStart = performance.now();
    R = built;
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
    tabTo("pv");
    R.generationTiming.previewMs = performance.now() - previewStart;
    R.generationTiming.totalMs = performance.now() - generationStart;
    updateQuality();
  } catch (e) {
    msg("Błąd: " + e.message);
  }
  $("go").disabled = $("go2").disabled = false;
}
function at(e) {
  const b = $("pv").getBoundingClientRect(),
    x = (((e.clientX - b.left) / b.width) * R.W) | 0,
    y = (((e.clientY - b.top) / b.height) * R.H) | 0;
  return x < 0 || y < 0 || x >= R.W || y >= R.H ? -1 : R.a.id[y * R.W + x];
}
const stk = $("stk");
stk.onpointermove = (e) => {
  if (!R || tab !== "pv") return;
  const r = at(e);
  if (r === hv) return;
  const a = R.a;
  if (!hd) hd = new ImageData(R.W, R.H);
  const d = new Uint32Array(hd.data.buffer);
  if (hv >= 0) for (let q = a.off[hv]; q < a.off[hv + 1]; q++) d[a.od[q]] = 0;
  hv = r;
  if (r >= 0)
    for (let q = a.off[r]; q < a.off[r + 1]; q++) d[a.od[q]] = 0xa047c5e8;
  $("ov").getContext("2d").putImageData(hd, 0, 0);
};
stk.onclick = (e) => {
  if (!R) return;
  const r = at(e);
  if (r >= 0) {
    selCol = hex(R.pal[R.cm[R.a.od[R.a.off[r]]]].c);
    ruc();
    pop(e, r);
  }
};
function apply(r, c) {
  rememberEdit();
  const a = R.a;
  for (let q = a.off[r]; q < a.off[r + 1]; q++) R.cm[a.od[q]] = c;
  rf(R);
  rpv();
}
function undo() {
  if (!hist.length) return;
  redoStack.push(editSnapshot());
  restoreEdit(hist.pop());
}
function pop(e, r) {
  const p = $("pop");
  p.innerHTML =
    '<b>Zmień kolor pola</b><div class="sw"></div><button id="pxb">Wyklucz kolor tego pola z kolejnej generacji</button><label>Próbnik (wybierze najbliższy kolor palety) <input type="color" id="pk"></label>';
  p.querySelector("b").textContent =
    "Pole " + r + " · farba " + R.num[R.a.fields[r].color];
  const sw = p.querySelector(".sw");
  $("pxb").onclick = () => {
    exclude(selCol);
    p.hidden = true;
  };
  R.pal.forEach((q, i) => {
    if (!q.on) return;
    const b = document.createElement("i");
    b.style.background = hex(q.c);
    b.title = R.num[i] ? "nr " + R.num[i] : "nowy kolor";
    b.onclick = () => {
      apply(r, i);
      p.hidden = true;
    };
    sw.append(b);
  });
  for (const q of R.availablePalette || []) {
    if (R.pal.some((p) => hex(p.c) === hex(q.c))) continue;
    const b = document.createElement("i");
    b.style.background = hex(q.c);
    b.title = q.code || q.name || "Dodaj kolor z dostępnej palety";
    b.onclick = () => {
      if (R.pal.length >= 250) return msg("Limit indeksów kolorów.");
      rememberEdit();
      R.pal.push(structuredClone(q));
      const i = R.pal.length - 1;
      for (let j = R.a.off[r]; j < R.a.off[r + 1]; j++) R.cm[R.a.od[j]] = i;
      rf(R);
      rpv();
      p.hidden = true;
    };
    sw.append(b);
  }
  $("pk").onchange = (ev) => {
    const c = ev.target.value,
      l = lab(...[1, 3, 5].map((j) => parseInt(c.substr(j, 2), 16)));
    let b = -1,
      bd = 1e9;
    R.pal.forEach((q, i) => {
      if (!q.on) return;
      const d = dist(l, q.l);
      if (d < bd) {
        bd = d;
        b = i;
      }
    });
    apply(r, b);
    p.hidden = true;
  };
  p.style.left = Math.min(e.clientX, innerWidth - 270) + "px";
  p.style.top = Math.min(e.clientY, innerHeight - 230) + "px";
  p.hidden = false;
}
document.addEventListener("pointerdown", (e) => {
  if (!$("pop").contains(e.target)) $("pop").hidden = true;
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
  const c = paint(r, 1, "done"),
    k = Math.min(1, 900 / Math.max(c.width, c.height)),
    t = document.createElement("canvas");
  t.width = Math.round(c.width * k);
  t.height = Math.round(c.height * k);
  const x = t.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.drawImage(c, 0, 0, t.width, t.height);
  return t;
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
    for (let i = 0; i < n; i++) {
      msg(`Wariant ${i + 1}/${n} (pełna dokładność)…`);
      await tick();
      const r = await build(s + i, px, {
        nc: Math.min(38, bn + Math.floor(i / ic) * sc),
        dt: Math.min(5, Math.round(bd + Math.floor(i / id) * sd)),
      });
      await prepareProduction(r);
      const c = thumb(r),
        u = new Set(r.cm).size,
        runs = encodeRuns(r.cm),
        priorityRuns = encodeRuns(r.pri),
        originalRuns = encodeRuns(r.originalCM || r.cm),
        repairRuns = r.repairReferenceCM
          ? encodeRuns(r.repairReferenceCM)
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
      d.append(c, `seed ${r.seed} · ${u} kolorów · szcz. ${r.dt}`);
      d.onclick = () => {
        if (operationBusy) return;
        $("seed").value = r.seed;
        $("nc").value = r.nc;
        $("dt").value = r.dt;
        upd();
        R = {
          ...r,
          cm: decodeRuns(runs, r.W * r.H),
          pri: decodeRuns(priorityRuns, r.W * r.H),
          originalCM: decodeRuns(originalRuns, r.W * r.H),
          repairReferenceCM: repairRuns
            ? decodeRuns(repairRuns, r.W * r.H)
            : null,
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
    excl = new Set(JSON.parse(sessionStorage.getItem("pbn-excl") || "[]"));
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
  $("dtv").textContent = $("dt").value;
  [...$("sg").children].forEach((b, i) => b.classList.toggle("on", i === lv));
}
$("nc").oninput = $("dt").oninput = upd;
TB.forEach(([k, n]) => {
  const b = document.createElement("button");
  b.textContent = n;
  b.onclick = () => tabTo(k);
  $("tb").append(b);
});
LV.forEach(([n, c], i) => {
  const b = document.createElement("button");
  b.textContent = `${n} (${c})`;
  b.onclick = () => {
    lv = i;
    $("nc").value = c;
    $("dt").value = i + 1;
    upd();
  };
  $("sg").append(b);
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
    () => sheet(R).toBlob((b) => dl(b, `${R.size}-wzornik-kolorow.png`)),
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
  b.onclick = () => {
    if (productionReady(R)) return f();
  };
  $("bar").append(b);
});
ld0();
rls();
rp();
rex();
ruc();
scHint();
upd();
tabTo("crop");
