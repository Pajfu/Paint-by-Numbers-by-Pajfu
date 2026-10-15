const fs = require("node:fs"),
  path = require("node:path");
const dir = path.join(__dirname, "outputs/semantic-microfield");
const records = JSON.parse(fs.readFileSync(path.join(dir, "results.json")));
const rows = records.map((r) => ({
  id: r.id,
  W: r.W,
  H: r.H,
  sourceHash: r.sourceHash,
  samples: Object.fromEntries(
    Object.entries(r.samples).map(([key, s]) => [
      key,
      {
        fields: s.fields,
        microfields: s.microfields,
        unresolvedLabels: s.diagnostic.counts.unresolvedLabel,
        labelCoverage: s.labelCoverage,
        thinTails: s.diagnostic.counts.thinTail,
        brushWarnings: s.diagnostic.counts.brushInaccessible,
        blockingFields: s.diagnostic.blockingTotal,
        changedFraction: s.changedFraction,
        deltaE: s.deltaE,
        semanticWeightedDeltaE: s.semanticWeightedDeltaE,
        resolution: s.resolution,
      },
    ]),
  ),
}));
const physicalPath = path.join(
  __dirname,
  "outputs/semantic-microfield-physical/results.json",
);
const physical = fs.existsSync(physicalPath)
  ? JSON.parse(fs.readFileSync(physicalPath))
  : [];
const syntheticEye = JSON.parse(
  fs.readFileSync(path.join(dir, "synthetic-eye.json")),
);
const result = {
  protocol: {
    baseline: "0cf7acf shared cleanup, before label repair",
    canvasCm: [45, 55],
    resolution: 1024,
    requestedColors: 30,
    palette: "Picarta",
    seed: 42,
    brushMm: 1,
    minFontPt: 4.5,
    hardMinAreaMm2: 2.75,
    after: "semantic resolution only",
    final: "full prepareProduction in legacy mode",
    notes: [
      "Physical follow-up is recorded separately for Picarta7.",
      "Merge counters count operations, not one-to-one identities of initial fields; adjoining same-paint components can coalesce.",
      "No real photograph in this set required growth of the dominant semantic component. Growth is validated on synthetic eye fixtures with real browser glyphs.",
      "Benchmark raster/segmentation unchanged by later export invariant and cancellation guards.",
    ],
  },
  rows,
  syntheticEye,
  physical: physical.map((r) => ({
    id: r.id,
    sourceHash: r.sourceHash,
    finalMicrofields: r.samples.final.microfields,
    unresolvedLabels: r.samples.final.diagnostic.counts.unresolvedLabel,
    blockingFields: r.samples.final.diagnostic.blockingTotal,
  })),
};
fs.writeFileSync(
  path.join(__dirname, "semantic-microfield-summary.json"),
  JSON.stringify(result, null, 2) + "\n",
);
const p = (n) => (100 * n).toFixed(3) + "%",
  f = (n) => n.toFixed(4);
let text = `# Semantic microfields — 2026-10-07

## Wynik

Na pięciu zdjęciach: 929 singletonów → 0; hard microfields 1986 → 0, również po pełnym prepareProduction. Nie było ręcznych blokad w zdjęciach benchmarkowych. Nadal pozostają większe pola bez czytelnego numeru — to nie jest deklaracja pełnej gotowości produkcyjnej.

## Implementacja

- Manual protection = HARD. Automatyczna semantyka = SOFT + feature preservation.
- Wspólny resolver w anulowalnym Workerze przed dalszą naprawą, w obu trybach UI; CLI korzysta z tego samego resolvera. Końcowy invariant sprawdzany ponownie po prepareProduction oraz przed eksportem, także starych/edytowanych projektów.
- Connected components maski tworzą minimalne instancje cech. Klasy7/12/15 należą do wspólnej instancji oka; pozostałe klasy grupowane są przestrzennie oddzielnie. Największe reprezentowane pole każdej składowej jest jej głównym reprezentantem. Kot/pies z klasą14 ma instancję oka, ale bez dokładnej anotacji iris/pupil. To heurystyka, nie nowy detektor anatomii.
- Izolowany, zbyt mały fragment maski nie jest automatycznie uznawany za dowód całej cechy. Pozostałe odcienie można scalić przez granice tagów i przy wysokim kontraście. Odbiorca zwykłego singletona jest wybierany według kontaktu, kosztu oryginalnego koloru, zwartości i deterministycznego ID; nie wymaga3 zgodnych sąsiadów.
- growSemanticMicrofield dodaje lokalny prostokątny obszar pod rzeczywisty numer. Chroni reprezentantów sąsiednich części oraz ręcznie chronione komponenty. Kandydat przechodzi pełną geometrię, pomiar glifów, brush QA, kontrolę donorów (brak rozbicia i nowych hard-micro pól), ogonów i dotychczas czytelnych numerów. Limit dodatków12 mm² i kosztu500 ΔE·mm² jest eksperymentalny. Sprawdza maksymalnie15 lokalnych kandydatów. Nie ma jeszcze ogólnego reshape ani dowodu zachowania każdego drobnego refleksu.
- Jeśli nie można bezpiecznie powiększyć rozpoznanego głównego komponentu, generowanie kończy się jawnym błędem i nie akceptuje tego wyniku. Nie zamieniamy automatycznej ochrony w udawaną ręczną blokadę i nie nazywamy pozostawionego singletona poprawnym. Konflikt z rzeczywistą ręczną blokadą pozostaje jawny. Nie ma gwarancji znalezienia rozwiązania dla każdej możliwej maski.
- Merge całych komponentów nie tworzy odłączonych wysp. Grow sprawdza donorów i pełne QA. Terminal-tip ma już dolny próg zachowanej powierzchni; końcowa kontrola nie pozwala zaakceptować ponownie wprowadzonych mikropól. Test pełnego prepareProduction wstrzykuje automatyczny singleton i wymaga0 na końcu.
- Pędzel1 mm, minimum fontu4,5 pt i hard minimum2,75 mm² bez zmian. Nie robiono smoothingu.

## Metryki zdjęć

Before to wynik poprzedniego cleanupu BEZ późniejszej naprawy numerów. After to sam nowy resolver. Final to prepareProduction z domyślną naprawą legacy; wyniki Physical są osobno w JSON.

|Próbka|Singletony przed → po / semantyczne przed|Hard micro przed → po|Semantyczne merge (operacje)|Grow / reshape / manual|Bez numeru przed → po → final|
|---|---:|---:|---:|---:|---:|
`;
for (const r of rows) {
  const a = r.samples.before,
    b = r.samples.after,
    c = r.samples.final;
  const m = b.resolution;
  text += `|${r.id}|${a.microfields.nonManualSingletons} → ${b.microfields.nonManualSingletons} / ${a.microfields.semanticSingletons}|${a.microfields.hardMicrofields} → ${b.microfields.hardMicrofields}|${m.semanticResolvedByMerge}|${m.resolvedByGrow} / ${m.resolvedByReshape} / ${m.manualConflicts}|${a.unresolvedLabels} → ${b.unresolvedLabels} → ${c.unresolvedLabels}|\n`;
}
text +=
  "\n|Próbka|Pola przed → po → final|Pokrycie numerami przed → po|Thin tails przed → po|Brush warnings przed → po|Blokady przed → po|\n|---|---:|---:|---:|---:|---:|\n";
for (const r of rows) {
  const a = r.samples.before,
    b = r.samples.after,
    c = r.samples.final;
  text += `|${r.id}|${a.fields} → ${b.fields} → ${c.fields}|${p(a.labelCoverage)} → ${p(b.labelCoverage)}|${a.thinTails} → ${b.thinTails}|${a.brushWarnings} → ${b.brushWarnings}|${a.blockingFields} → ${b.blockingFields}|\n`;
}
text +=
  "\n|Próbka|ΔE76 przed → po|Semantyczne ΔE76 (waga4) przed → po|Zmienione piksele cleanupu|\n|---|---:|---:|---:|\n";
for (const r of rows) {
  const a = r.samples.before,
    b = r.samples.after;
  text += `|${r.id}|${f(a.deltaE)} → ${f(b.deltaE)}|${f(a.semanticWeightedDeltaE)} → ${f(b.semanticWeightedDeltaE)}|${p(b.changedFraction)}|\n`;
}
text += `\nNa zdjęciach wszystkie konflikty rozwiązano merge; grow=0 i reshape=0 są rzeczywistymi wynikami, nie brakującymi danymi. Grow działa w testach źrenicy i tęczówki, przy skali1×/2× oraz z rzeczywistą czcionką w Workerze: źrenica1px → pole z numerem, iris i sclera pozostają. Ręcznie zablokowany singleton pozostaje i jest liczony jako manualConflict.

## Ocena wizualna

Obejrzano pięć obrazów after, powiększenia oczu portretu/kota/Picarta7/Picarta10 oraz końcowe portrety po naprawie numerów. Nie zauważono zniknięcia całej źrenicy, tęczówki, białka ani brwi względem baseline. UWAGA: w Picarta7 zniknął mały jasny refleks w oku po lewej stronie obrazu; spojrzenie jest nieco mniej błyszczące. Pozostałe małe refleksy i cieniowanie również mogą zostać uproszczone. Nie twierdzimy więc, że wygląd jest identyczny. Zachowanie takich refleksów jako większych, malowalnych kształtów wymaga osobnego strojenia. W benchmarku psa nie było już mikropól na wejściu, więc ten etap nie zmienił jego obrazu.

Końcowa naprawa numerów bardziej upraszcza włosy, ubrania i tło niż sam nowy cleanup. Większe nadal nierozwiązane pola blokują eksport. Ocena fizycznego wydruku i większy zbiór oczu nie zostały wykonane.

## Testy i reprodukcja

58 unit PASS. browser, exports, production-browser, paintability-worker i semantic-worker uruchomione; końcowe logi w outputs/semantic-*.log. Test produkcyjny odróżnia automatyczny singleton (usuń) od ręcznie chronionego (zachowaj, blokuj brak numeru). Nie jest to walidacja wszystkich zdjęć1024/2000; zgodność fizycznej decyzji grow1×/2× ma test syntetyczny.

node scripts/build.cjs

node benchmark/semantic-microfield-browser.cjs

node tests/semantic-worker.cjs

node benchmark/summarize-semantic-microfields.cjs

PBN_IDS wybiera zdjęcia; PBN_REPAIR_MODE=physical uruchamia końcową naprawę Physical do osobnego folderu. Galeria: outputs/semantic-microfield/gallery.html; powiększenia: eye-comparison.png; syntetyczne oko: synthetic-eye-before.png i synthetic-eye-after.png. Prywatne obrazy i ścieżki wejściowe są ignorowane przez Git. Zapisany JSON zawiera wyłącznie metryki i identyfikatory próbek.
`;
// Historical experiment output belongs with its local results, not project docs.
fs.writeFileSync(path.join(dir, "report.md"), text);
