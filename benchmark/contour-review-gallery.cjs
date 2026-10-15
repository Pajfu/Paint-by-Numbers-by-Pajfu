// Explicitly requested, bounded private visual review. Images, frozen maps,
// projects and gallery stay under ignored outputs; only numeric evidence is public.
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright"),
  { names } = require("../scripts/contour-bundle.cjs");
const inputDir = path.resolve(
  process.argv[2] || "../DodatkoweReferencje/ReferencjePicarta",
);
const out = path.resolve(
  process.argv[3] || path.join(__dirname, "outputs/contour-review"),
);
const privateOutputs = path.resolve(__dirname, "outputs");
if (out !== privateOutputs && !out.startsWith(privateOutputs + path.sep))
  throw Error(
    "Private gallery output must stay under ignored benchmark/outputs",
  );
fs.mkdirSync(out, { recursive: true });
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");
const compactSVG = (s) => s.replace(/<metadata>[\s\S]*?<\/metadata>/, "");
const modes = [
  { id: "default", label: "Domyślne: mocne · 0,4 mm" },
  ...[0.4, 0.6, 0.8, 1, 1.2].map((t) => ({
    id: String(t).replace(".", "_"),
    t,
    label: "Adaptacyjne · " + t.toFixed(1).replace(".", ",") + " mm",
  })),
];
const cases = [
  {
    id: "45x65",
    file: "45x65.png",
    size: "45x65",
    land: true,
    crops: [
      ["Oczy i twarz", 0.575, 0.14, 0.15, 0.15],
      ["Fałdy ubrania", 0.605, 0.69, 0.24, 0.17],
      ["Tło i roślinność", 0.075, 0.1, 0.15, 0.18],
    ],
  },
  {
    id: "55x75",
    file: "55x75.jpg",
    size: "55x75",
    land: true,
    crops: [
      ["Oczy i twarz", 0.17, 0.57, 0.19, 0.17],
      ["Fałdy ubrania", 0.025, 0.79, 0.25, 0.18],
      ["Napis i ostre narożniki", 0.595, 0.07, 0.3, 0.2],
    ],
  },
  {
    id: "22",
    file: "22.jpg",
    size: "45x65",
    land: true,
    crops: [
      ["Oczy i pyszczek", 0.265, 0.42, 0.2, 0.23],
      ["Sierść", 0.015, 0.7, 0.24, 0.25],
      ["Koło i karoseria", 0.5, 0.3, 0.19, 0.25],
    ],
  },
];
function html(records) {
  const data = JSON.stringify({ modes, records }).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ocena konturów · trzy referencje</title><style>
 body{margin:0;background:#f3f1eb;color:#232927;font:16px system-ui}main{max-width:1350px;margin:auto;padding:28px}h1{font-size:28px;margin:0 0 12px}p{line-height:1.6}button,select{font:inherit;padding:10px 15px;border:1px solid #bbb;border-radius:8px;background:white;cursor:pointer}button.active{background:#245e51;color:white;border-color:#245e51}.toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}.card{padding:14px;background:white;border:1px solid #ddd;border-radius:12px;min-width:0}img{display:block;width:100%;height:auto;background:white}h2{font-size:20px;margin:28px 0 12px}h3{font-size:16px;margin:0 0 10px}.note{background:#e6ede8;padding:14px;border-radius:10px}.metric{font-size:14px;line-height:1.5;color:#52625b;margin:10px 0}.crops .pair{margin:12px 0 24px}.crops img{aspect-ratio:1.25;object-fit:contain}.downloads{display:flex;gap:14px;font-size:14px}a{color:#245e51}.summary{width:100%;border-collapse:collapse;font-size:14px}.summary td,.summary th{text-align:left;border-bottom:1px solid #ddd;padding:8px}details{margin:18px 0}@media(max-width:700px){main{padding:14px}.pair{gap:8px}.card{padding:7px}h3{font-size:14px}} </style><main>
 <h1>Porównanie konturów</h1><p>Galeria używa zamrożonych map i numerów. Mogą pochodzić z wcześniejszej wersji generatora; podana liczba twarzy nie jest testem aktualnego detektora.</p><p>Trzy zdjęcia, po sześć wariantów. Po lewej obecne ustawienie domyślne, po prawej wybrana tolerancja adaptacyjna. <b>Mapa pól, farby i numery są identyczne we wszystkich wariantach danego zdjęcia.</b> Zmieniamy wyłącznie wspólne kontury.</p>
 <div class="note">Większa tolerancja oznacza większy dopuszczalny błąd granicy, a nie obowiązkowe większe zaokrąglenie. Zabezpieczenia numerów, styków i topologii mogą pozostawić część granic. 0,8–1,2 mm to próby eksperymentalne. Ocena pędzla nadal dotyczy mapy pól; ta galeria służy ocenie wyglądu, nie zastępuje próby wydruku.</div>
 <div class="toolbar" id="photos"></div><div class="toolbar" id="modes"></div><div class="toolbar"><label>Podgląd całego obrazu: <select id="view"><option value="template">Szablon z numerami</option><option value="color">Kolorowy efekt</option></select></label></div>
 <h2 id="title"></h2><p id="settings" class="metric"></p><div class="pair" id="full"></div><h2>Zbliżenia na granice i detale</h2><div class="crops" id="crops"></div><details><summary>Czasy i kontrola jakości</summary><p>Każde zdjęcie segmentowano tylko raz. Czasy adaptacyjnych wariantów obejmują kontury na wspólnym zamrożonym wejściu; nie są sześcioma pomiarami całego generatora. Przebiegi nie były losowane, więc nie są kontrolowanym benchmarkiem wydajności.</p><div id="timings"></div></details>
 <p>Do oceny: wybierz preferowaną tolerancję dla każdego zdjęcia; sprawdź oczy, narożniki, małe pola i fałdy. Zwróć uwagę zarówno na pozostawione schodki, jak i nadmierne spłaszczenie detalu. Kliknięcie obrazu otwiera pełny SVG.</p></main><script>
 const D=${data};let current=0,selected=1;const $=id=>document.getElementById(id);const file=(r,m,v)=>r.id+'-'+m.id+'-'+v+'.svg';
 function image(src,alt){return '<a href="'+src+'" target="_blank"><img loading="lazy" src="'+src+'" alt="'+alt+'"></a>';}
 function card(r,m,v){return '<div class="card"><h3>'+m.label+'</h3>'+image(file(r,m,v),m.label)+'<div class="downloads"><a href="'+file(r,m,'template')+'" download>SVG: szablon</a><a href="'+file(r,m,'color')+'" download>SVG: kolory</a></div></div>';}
 function render(){const r=D.records[current],m=D.modes[selected],v=$('view').value;$('title').textContent=r.id+' · płótno '+r.canvas;$('settings').textContent='Picarta standard · 30 kolorów (użyto '+r.colors+') · seed 42 · '+r.fields+' pól · '+r.labels+' numerów · detekcja: '+r.faces+' twarzy. '+(r.faces===0&&r.id==='45x65'?'Liczba twarzy pochodzi z zamrożonego wejścia; masek nie zmieniano w tym porównaniu.':'');
 $('photos').innerHTML=D.records.map((r,i)=>'<button data-photo="'+i+'" class="'+(i===current?'active':'')+'">'+r.id+'</button>').join('');$('modes').innerHTML=D.modes.map((m,i)=>'<button data-mode="'+i+'" class="'+(i===selected?'active':'')+'">'+m.label+'</button>').join('');$('full').innerHTML=card(r,D.modes[0],v)+card(r,m,v);
 $('crops').innerHTML=r.crops.map((c,i)=>'<h3>'+c[0]+'</h3><div class="pair"><div class="card"><h3>'+D.modes[0].label+'</h3>'+image(r.id+'-default-crop'+i+'.svg',c[0])+'</div><div class="card"><h3>'+m.label+'</h3>'+image(r.id+'-'+m.id+'-crop'+i+'.svg',c[0])+'</div></div>').join('');
 $('timings').innerHTML='<p>Przygotowanie bazowego obrazu: '+(r.baselineMs/1000).toFixed(1)+' s; brakujące numery: '+r.unresolved+'.</p>'+(r.variants.some(x=>x.timings?.applicationMs>600000)?'<p>W tej serii wystąpił odstający czas ponad 10 minut. Zachowano go w danych, ale nie używamy go do porównań szybkości. Nie ustalono przyczyny przerwy.</p>':'')+'<table class="summary"><tr><th>Wariant</th><th>Kontury</th><th>Fit</th><th>QA</th><th>Przyjęte / bazowe granice</th></tr>'+r.variants.map(x=>'<tr><td>'+D.modes.find(m=>m.id===x.id).label+'</td><td>'+((x.timings?.applicationMs||0)/1000).toFixed(1)+' s</td><td>'+((x.timings?.fitMs||0)/1000).toFixed(1)+' s</td><td>'+((x.timings?.guardMs||0)/1000).toFixed(1)+' s</td><td>'+x.accepted+' / '+x.fallback+'</td></tr>').join('')+'</table>';
 document.querySelectorAll('[data-photo]').forEach(b=>b.onclick=()=>{current=+b.dataset.photo;render();});document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{selected=+b.dataset.mode;render();});
 }$('view').onchange=render;render();</script></html>`;
}
(async () => {
  const browser = await chromium.launch({
    channel: process.env.PBN_BROWSER || "msedge",
    headless: true,
  });
  const records = [];
  try {
    const p = await browser.newPage();
    await p.goto(
      "file:///" +
        path
          .resolve(__dirname, "../malowanie-po-numerach.html")
          .replaceAll("\\", "/"),
    );
    await p.evaluate(() => {
      globalThis.reviewOutputs = (r, crops) => {
        const template = svgDocument(r, false),
          color = svgDocument(r, true, false),
          validLabels = [...r.labels, ...(r.extraLabels || [])].filter(
            (l) => !l.unresolved,
          );
        const intersects = (ps, b) => {
          let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
          for (const p of ps) {
            x0 = Math.min(x0, p[0]);
            y0 = Math.min(y0, p[1]);
            x1 = Math.max(x1, p[0]);
            y1 = Math.max(y1, p[1]);
          }
          return (
            x1 >= b[0] - 2 &&
            y1 >= b[1] - 2 &&
            x0 <= b[0] + b[2] + 2 &&
            y0 <= b[1] + b[3] + 2
          );
        };
        const snippets = crops.map((c) => {
          const b = [c[1] * r.W, c[2] * r.H, c[3] * r.W, c[4] * r.H],
            d = new DOMParser().parseFromString(template, "image/svg+xml"),
            root = d.documentElement;
          root.setAttribute("viewBox", b.join(" "));
          root.setAttribute("width", String(b[2]));
          root.setAttribute("height", String(b[3]));
          d.querySelector("metadata")?.remove();
          [...d.querySelectorAll("#kontury path")].forEach((e, i) => {
            if (!intersects(r.geometry.chains[i].points, b)) e.remove();
          });
          [...d.querySelector("#numery").children].forEach((e, i) => {
            const l = validLabels[i],
              pad = l.font * (String(l.text).length + 2);
            if (
              l.x + pad < b[0] ||
              l.x - pad > b[0] + b[2] ||
              l.y + pad < b[1] ||
              l.y - pad > b[1] + b[3]
            )
              e.remove();
          });
          return new XMLSerializer().serializeToString(root);
        });
        return { template, color, snippets };
      };
    });
    for (const item of cases) {
      const packFile = path.join(out, item.id + "-private-frozen.json");
      let pack;
      if (fs.existsSync(packFile)) {
        pack = JSON.parse(fs.readFileSync(packFile));
        assert.equal(
          pack.sourceHash,
          hash(fs.readFileSync(path.join(inputDir, item.file))),
          "Frozen review belongs to a different source; preserve it and use a fresh output directory",
        );
        await p.evaluate((pack) => {
          globalThis.reviewBase = decodeResult(pack.saved);
          rf(reviewBase);
          globalThis.reviewSnapshot = pack.snapshot;
        }, pack);
        console.log(item.id + ": restored frozen baseline");
      } else {
        const previousImage = await p.evaluate(() => imgSeq);
        await p.locator("#fi").setInputFiles(path.join(inputDir, item.file));
        await p.waitForFunction(
          (previous) => !!img && imgSeq > previous,
          previousImage,
        );
        await p.evaluate((item) => {
          $("size").value = item.size;
          $("land").checked = item.land;
          crop = { x: 0.5, y: 0.5, z: 1 };
          $("production-profile").value = "1024";
          $("production-profile").onchange();
          $("nc").value = 30;
          $("dt").value = 3;
          $("smoothing").value = "strong";
          $("tolerance-mm").value = 0.4;
          $("repeat-lobe-numbers").checked = true;
          $("sc").value = "auto";
          $("seed").value = 42;
          dc();
        }, item);
        console.log(item.id + ": generating ONE common map");
        pack = await p.evaluate(async (item) => {
          const t = performance.now(),
            r = await build(42, outputPx()),
            buildMs = performance.now() - t,
            s = performance.now();
          await prepareProduction(r);
          rf(r);
          const productionMs = performance.now() - s;
          if (!productionReady(r, true))
            throw Error(
              "Common baseline has blockers; do not bypass export QA",
            );
          globalThis.reviewBase = r;
          globalThis.reviewSnapshot = adaptiveSnapshot({
            ...r,
            toleranceMm: 1.2,
          });
          return {
            saved: resultData(r),
            snapshot: reviewSnapshot,
            baselineMs: performance.now() - t,
            buildMs,
            productionMs,
            coreTimings: r.stats,
            faces: r.nf,
            fields: r.a.n,
            colors: r.used.length,
            labels: r.labels.length + (r.extraLabels?.length || 0),
            unresolved: r.labels.filter((l) => l.unresolved).length,
            W: r.W,
            H: r.H,
            canvas: dm(r.size, r.land).slice(0, 2).join("×") + " cm poziomo",
            baselineFrozen: JSON.stringify({
              cm: Array.from(r.cm),
              pal: r.pal,
              num: r.numberById,
              labels: r.labels,
              extra: r.extraLabels,
            }),
          };
        }, item);
        pack.sourceHash = hash(fs.readFileSync(path.join(inputDir, item.file)));
        fs.writeFileSync(packFile, JSON.stringify(pack));
      }
      const record = {
        id: item.id,
        canvas: pack.canvas,
        fields: pack.fields,
        faces: pack.faces,
        colors: pack.colors,
        labels: pack.labels,
        unresolved: pack.unresolved,
        crops: item.crops,
        baselineMs: pack.baselineMs,
        buildMs: pack.buildMs,
        productionMs: pack.productionMs,
        coreTimings: pack.coreTimings,
        sourceHash: hash(fs.readFileSync(path.join(inputDir, item.file))),
        frozenHash: hash(pack.baselineFrozen),
        variants: [],
      };
      for (const mode of modes) {
        const dataFile = path.join(
          out,
          item.id + "-" + mode.id + "-private-metrics.json",
        );
        let metrics;
        if (fs.existsSync(dataFile))
          metrics = JSON.parse(fs.readFileSync(dataFile));
        else {
          console.log(item.id + ": " + mode.label);
          const data = await p.evaluate(
            async ({ mode, crops }) => {
              const base = reviewBase,
                r = { ...base };
              let report = {
                accepted: 0,
                fallback: base.geometry.chains.length,
              };
              if (mode.t) {
                const start = performance.now(),
                  result = await runAdaptiveWorker(reviewSnapshot, mode.t);
                r.geometry = result.geometry;
                r.smoothing = "adaptive";
                r.toleranceMm = mode.t;
                report = result.report;
                report.timings.applicationMs = performance.now() - start;
              }
              const same = JSON.stringify({
                cm: Array.from(r.cm),
                pal: r.pal,
                num: r.numberById,
                labels: r.labels,
                extra: r.extraLabels,
              });
              return { ...reviewOutputs(r, crops), same, report };
            },
            { mode, crops: item.crops },
          );
          assert.equal(
            data.same,
            pack.baselineFrozen,
            "Never mutate region map, palette or typography for contour comparison",
          );
          for (const kind of ["template", "color"])
            fs.writeFileSync(
              path.join(out, item.id + "-" + mode.id + "-" + kind + ".svg"),
              compactSVG(data[kind]),
            );
          data.snippets.forEach((svg, i) =>
            fs.writeFileSync(
              path.join(out, item.id + "-" + mode.id + "-crop" + i + ".svg"),
              svg,
            ),
          );
          metrics = {
            id: mode.id,
            unchangedMapPaletteLabels: true,
            ...data.report,
          };
          fs.writeFileSync(dataFile, JSON.stringify(metrics));
        }
        record.variants.push(metrics);
      }
      records.push(record);
      fs.writeFileSync(path.join(out, "gallery.html"), html(records));
      console.log(item.id + ": all six variants ready");
    }
    // Review SVGs keep exact paths, typography and physical dimensions, but not
    // duplicated per-field diagnostic metadata. The numeric report retains QA.
    for (const item of cases)
      for (const mode of modes)
        for (const kind of ["template", "color"]) {
          const file = path.join(
            out,
            item.id + "-" + mode.id + "-" + kind + ".svg",
          );
          const svg = fs.readFileSync(file, "utf8"),
            compact = compactSVG(svg);
          if (compact !== svg) fs.writeFileSync(file, compact);
        }
    const evidence = {
      scope:
        "Three explicitly requested private Picarta images. One accepted current strong/.4 map per image, frozen primary/repeated labels and palette. All five adaptive physical budgets use exactly the same snapshot in the actual portable Blob Worker with mandatory full baseline/final checks. Brush QA remains raster based. Single sequential timings, not controlled speed comparisons. Gallery assets and frozen data are private and ignored.",
      date: "2026-10-12",
      records,
      sourceHashes: Object.fromEntries(
        [
          ...names.map((n) => "src/engine/contours/" + n + ".cjs"),
          "malowanie-po-numerach.html",
        ].map((f) => [f, hash(fs.readFileSync(f))]),
      ),
    };
    fs.writeFileSync(
      path.join(__dirname, "contour-review-results.json"),
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log("READY: " + path.join(out, "gallery.html"));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
