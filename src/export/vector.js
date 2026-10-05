const xmlEscape = (s) =>
  String(s).replace(
    /[<>&"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c],
  );
function rf(r) {
  r.pal.forEach((p) => {
    p.id = p.id || "paint-" + hex(p.c).slice(1);
    p.l = p.l || lab(...p.c);
  });
  r.numberById = PBN.stableNumbers(r.pal, r.numberById);
  r.num = {};
  r.pal.forEach((p, i) => (r.num[i] = r.numberById[p.id]));
  r.a = PBN.facets(r.cm, r.W, r.H, r.pri);
  r.a.W = r.W;
  r.cnt = new Array(r.pal.length).fill(0);
  for (const c of r.cm) r.cnt[c]++;
  // Split fields can share a paint ID. Their legend entry and coverage stay one.
  const firstById = new Map();
  r.pal.forEach((p, i) => {
    if (!r.cnt[i]) return;
    if (firstById.has(p.id)) {
      r.cnt[firstById.get(p.id)] += r.cnt[i];
      r.cnt[i] = 0;
    } else firstById.set(p.id, i);
  });
  r.used = r.cnt
    .map((_, i) => i)
    .filter((i) => r.cnt[i])
    .sort((a, b) => r.num[a] - r.num[b]);
  r.geometry = PBN.geometry(r.a, r.W, r.H, ((r.toleranceMm || 0) * r.px) / 10);
  const context = document.createElement("canvas").getContext("2d");
  r.labels = PBN.labels(
    r.a,
    r.geometry,
    r.cm,
    r.num,
    r.px,
    (text, font) => {
      context.font = font + "px sans-serif";
      const m = context.measureText(text);
      return {
        width: m.width,
        height: Math.max(
          font,
          m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        ),
      };
    },
    r.labelOverrides || {},
  );
  r.quality = PBN.quality(r.a, r.labels, r.px, r.brushMm || 1);
}
function drawResult(ctx, r, mode) {
  const fill = mode !== "tpl",
    labels = mode !== "done";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, r.W, r.H);
  if (fill)
    r.geometry.paths.forEach((loops, i) => {
      ctx.fillStyle = hex(r.pal[r.a.fields[i].color].c);
      ctx.fill(new Path2D(PBN.pathData(loops)), "evenodd");
    });
  if (labels) {
    ctx.strokeStyle = "#444";
    ctx.lineWidth = 0.022 * r.px;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const c of r.geometry.chains) {
      c.points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    }
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of r.labels) {
      if (l.unresolved) {
        ctx.strokeStyle = "#a64b00";
        ctx.lineWidth = 0.02 * r.px;
        const s = 0.06 * r.px;
        ctx.beginPath();
        ctx.moveTo(l.x - s, l.y - s);
        ctx.lineTo(l.x + s, l.y + s);
        ctx.moveTo(l.x - s, l.y + s);
        ctx.lineTo(l.x + s, l.y - s);
        ctx.stroke();
        continue;
      }
      ctx.font = l.font + "px sans-serif";
      ctx.fillStyle =
        fill && lum(r.pal[r.a.fields[l.r].color].c) < 140 ? "#fff" : "#222";
      ctx.fillText(l.text, l.x, l.y);
    }
  }
}
function paint(r, S, mode, fr) {
  if (!r.geometry) rf(r);
  const cv = document.createElement("canvas");
  cv.width = Math.round(r.W * S);
  cv.height = Math.round(r.H * S);
  const x = cv.getContext("2d");
  x.scale(cv.width / r.W, cv.height / r.H);
  drawResult(x, r, mode);
  if (fr) {
    const [w, h, fw, fh] = dm(r.size, r.land);
    frame(x, r.W, r.H, w, h, fw, fh, 1);
  }
  return cv;
}
function svgDocument(r, fill = true, showLabels = true) {
  if (!r.geometry) rf(r);
  const [w, h] = dm(r.size, r.land),
    unresolved = r.labels.filter((l) => l.unresolved);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}cm" height="${h}cm" viewBox="0 0 ${r.W} ${r.H}"><title>Malowanie po numerach · Engine V2</title><desc>${xmlEscape(unresolved.length + " pól wymaga korekty numeru. Krzyżyki wskazują te pola; szczegóły w raporcie jakości projektu.")}</desc><metadata>${xmlEscape(JSON.stringify({ engine: "2", seed: r.seed, quality: r.quality, unresolved: unresolved.map((l) => ({ field: l.r, paint: l.text, xMm: (l.x / r.px) * 10, yMm: (l.y / r.px) * 10 })) }))}</metadata><rect width="100%" height="100%" fill="white"/>`;
  if (fill)
    s +=
      '<g id="kolory">' +
      r.geometry.paths
        .map(
          (p, i) =>
            `<path data-field="${i}" fill="${hex(r.pal[r.a.fields[i].color].c)}" fill-rule="evenodd" d="${PBN.pathData(p)}"/>`,
        )
        .join("") +
      "</g>";
  if (showLabels) {
    s +=
      `<g id="kontury" fill="none" stroke="#444" stroke-width="${0.022 * r.px}" stroke-linejoin="round" stroke-linecap="round">` +
      r.geometry.chains
        .map(
          (c) => `<path d="M${c.points.map((p) => p.join(" ")).join("L")}"/>`,
        )
        .join("") +
      '</g><g id="numery" font-family="sans-serif" text-anchor="middle" dominant-baseline="central">';
    for (const l of r.labels) {
      if (l.unresolved) {
        const z = 0.06 * r.px;
        s += `<path data-unresolved-field="${l.r}" d="M${l.x - z} ${l.y - z}l${2 * z} ${2 * z}m0 ${-2 * z}l${-2 * z} ${2 * z}" stroke="#a64b00" stroke-width="${0.02 * r.px}"><title>Pole ${l.r}, farba ${l.text}: numer nie mieści się</title></path>`;
      } else
        s += `<text x="${l.x}" y="${l.y}" font-size="${l.font}" fill="${fill && lum(r.pal[r.a.fields[l.r].color].c) < 140 ? "white" : "#222"}">${l.text}</text>`;
    }
    s += "</g>";
  }
  return s + "</svg>";
}
function svg(fill) {
  return svgDocument(R, !!fill);
}
function detailGuide(r) {
  const missing = r.labels.filter((l) => l.unresolved);
  if (!missing.length) return "";
  // A large background field can occur in thousands of insets. Store each
  // contour once; copying full path data into every inset made huge documents.
  const definitions = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute"><defs>${r.a.fields.map((f) => `<path id="guide-field-${f.id}" d="${PBN.pathData(r.geometry.paths[f.id])}"/>`).join("")}</defs></svg>`;
  return (
    definitions +
    missing
      .map((l) => {
        const half = Math.max(r.px * 1.4, l.font * 3),
          x0 = Math.max(0, l.x - half),
          y0 = Math.max(0, l.y - half),
          span = half * 2,
          paths = [];
        for (const f of r.a.fields) {
          if (
            f.bbox[2] < x0 ||
            f.bbox[0] > x0 + span ||
            f.bbox[3] < y0 ||
            f.bbox[1] > y0 + span
          )
            continue;
          paths.push(
            `<use href="#guide-field-${f.id}" fill="${f.id === l.r ? "#ffe6a0" : "white"}" fill-rule="evenodd" stroke="#555" stroke-width="${r.px * 0.025}"/>`,
          );
        }
        return `<figure style="display:inline-block;width:43mm;margin:3mm;break-inside:avoid"><svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="44mm" viewBox="0 0 100 110"><svg x="0" y="0" width="100" height="90" viewBox="${x0} ${y0} ${span} ${span}">${paths.join("")}<circle cx="${l.x}" cy="${l.y}" r="${r.px * 0.04}" fill="#a64b00"/></svg><path d="M${((l.x - x0) / span) * 100} ${((l.y - y0) / span) * 90}L50 97" stroke="#a64b00" stroke-width=".5"/><text x="50" y="106" text-anchor="middle" font-family="sans-serif" font-size="8">Farba ${l.text}</text></svg><figcaption>Pole ${l.r} · X ${((l.x / r.px) * 10).toFixed(1)} mm, Y ${((l.y / r.px) * 10).toFixed(1)} mm</figcaption></figure>`;
      })
      .join("")
  );
}
async function pngDensity(blob, dpi) {
  const bytes = new Uint8Array(await blob.arrayBuffer()),
    parts = [bytes.subarray(0, 8)],
    chunk = new Uint8Array(21),
    view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  view.setUint32(8, Math.round(dpi / 0.0254));
  view.setUint32(12, Math.round(dpi / 0.0254));
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte;
    for (let b = 0; b < 8; b++)
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  for (let i = 8; i < bytes.length;) {
    const n = new DataView(bytes.buffer, bytes.byteOffset + i, 4).getUint32(0),
      type = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (type !== "pHYs") parts.push(bytes.subarray(i, i + n + 12));
    if (type === "IHDR") parts.push(chunk);
    i += n + 12;
  }
  return new Blob(parts, { type: "image/png" });
}
async function exportPNG(mode, name) {
  if (!R) return;
  const r = R,
    dpi = +$("dpi").value,
    scale = dpi / 2.54 / r.px,
    width = Math.round(r.W * scale),
    height = Math.round(r.H * scale),
    tile = 4096,
    cols = Math.ceil(width / tile),
    rows = Math.ceil(height / tile);
  msg(
    `Eksport: ${width} × ${height} px, ${dpi} DPI, ${cols * rows} części. Rozmiar druku ustaw według manifestu.`,
  );
  await tick();
  const manifest = {
    dpi,
    width,
    height,
    canvasCm: dm(r.size, r.land).slice(0, 2),
    tiles: [],
  };
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const cv = document.createElement("canvas");
      cv.width = Math.min(tile, width - x * tile);
      cv.height = Math.min(tile, height - y * tile);
      const ctx = cv.getContext("2d");
      ctx.translate(-x * tile, -y * tile);
      ctx.scale(width / r.W, height / r.H);
      drawResult(ctx, r, mode);
      const file = `${r.size}-${name}-${y + 1}-${x + 1}.png`;
      const blob = await new Promise((resolve) => cv.toBlob(resolve));
      if (!blob) throw Error("Nie udało się zakodować PNG.");
      dl(await pngDensity(blob, dpi), file);
      manifest.tiles.push({
        file,
        x: x * tile,
        y: y * tile,
        width: cv.width,
        height: cv.height,
      });
      await tick();
    }
  dl(
    new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }),
    `${r.size}-${name}-manifest.json`,
  );
  msg(
    `Gotowe: ${dpi} DPI, ${cols * rows} części PNG + manifest położenia. Do druku bez składania użyj SVG lub A4/A3.`,
  );
}
function updateQuality() {
  if (!R) return;
  const q = R.quality;
  $("quality").textContent =
    `Pola: ${q.facets} · numery w polach: ${(q.labelCoverage * 100).toFixed(1)}% · ${q.unresolvedLabels ? q.unresolvedLabels + " drobnych pól: numery w powiększeniach „Atlas detali” (krzyżyki na szablonie)" : "wszystkie numery mieszczą się"} · ${R.stats?.totalMs || 0} ms (rdzeń)` +
    (q.widthMetricReliable
      ? ` · szacowana powierzchnia trudno dostępna dla pędzla: ${(q.brushInaccessibleFraction * 100).toFixed(1)}%`
      : " · ocena pędzla wymaga większej dokładności konturów (co najmniej 2 px na szerokość pędzla)") +
    (R.semanticWarnings?.length ? " · " + R.semanticWarnings.join(" ") : "");
  $("editor-tools").hidden = false;
}
