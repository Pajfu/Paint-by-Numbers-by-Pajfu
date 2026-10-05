const fs = require("node:fs"),
  path = require("node:path"),
  sharp = require("sharp");
const manifest = require("./local-pairs.json");
const report = require("./local-production-standard.json");
(async () => {
  const dir = path.join(__dirname, "outputs/production/gallery");
  fs.mkdirSync(dir, { recursive: true });
  let body = "";
  for (const item of manifest.records) {
    const sources = [
      ["Wejście", item.input.file],
      ["Wynik narzeczonej", item.output?.file],
      [
        "Nasz rdzeń · 1024/16 · bez detekcji",
        `outputs/production/standard/${item.id}-v2.png`,
      ],
      [
        "Referencja · RGB / 30 · 1024/16",
        `outputs/production/standard/${item.id}-reference.png`,
      ],
      ["Nasz program · z detekcją", `outputs/production/ui/${item.id}.png`],
    ];
    let cards = "";
    for (const [index, [label, file]] of sources.entries()) {
      if (
        index === 3 &&
        report.records.some(
          (r) => r.id === item.id && r.engine === "reference" && r.error,
        )
      ) {
        cards += `<figure><figcaption>${label}</figcaption><p>Próba nie została ukończona w limicie czasu. Brak wyniku do porównania.</p></figure>`;
        continue;
      }
      if (!file || !fs.existsSync(path.resolve(__dirname, file))) continue;
      const name = `${item.id}-${index}.jpg`;
      await sharp(path.resolve(__dirname, file))
        .rotate()
        .resize(560, 560, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toFile(path.join(dir, name));
      cards += `<figure><figcaption>${label}</figcaption><a href="${encodeURI(file)}"><img loading="lazy" src="outputs/production/gallery/${name}" alt="${label}"></a></figure>`;
    }
    body += `<section><h2>${item.id}${item.alignment === "different-aspect-review-required" ? " — różne proporcje wejścia i wyniku" : ""}${!item.output ? " — brak wyniku referencyjnego" : ""}</h2><div class="grid">${cards}</div></section>`;
  }
  const html = `<!doctype html><html lang="pl"><meta charset="utf-8"><title>Picarta — porównanie referencji</title><style>body{font:16px system-ui;background:#f4f1eb;color:#242220;margin:30px}h1{font-size:30px}p{max-width:1050px;line-height:1.6}.grid{display:flex;gap:12px;overflow:auto}figure{margin:0;flex:1;min-width:230px;background:white;padding:12px;border-radius:10px}img{width:100%;height:360px;object-fit:contain}figcaption{min-height:42px;font-weight:600}section{margin:32px 0}a{color:inherit}</style><h1>Picarta — nowe referencje</h1><p>18 wejść, 17 dostarczonych wyników. Kliknij obraz, aby otworzyć pełny plik. Zdjęcia pozostają lokalnie. Wyniki narzeczonej są wzorcem wizualnym; nie znamy indywidualnych ustawień każdego z nich i nie traktujemy ich jako wyrównanej pikselowo prawdy wzorcowej. Nowe porównanie rdzeni używa 30 kolorów z palety Picarta, progu 16 pikseli i najmniejszych pól jako pierwszych; referencja działa w RGB, nasz dobór w LAB. Pełny program z detekcją pokazano dla czterech portretów; kadr może różnić się przez proporcje płótna.</p>${body}</html>`;
  fs.writeFileSync(path.join(__dirname, "local-production-gallery.html"), html);
  console.log("Created local-production-gallery.html");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
