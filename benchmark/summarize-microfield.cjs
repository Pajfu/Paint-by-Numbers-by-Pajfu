const fs = require("node:fs"),
  path = require("node:path");
const load = (p) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, p), "utf8"));
const measured = load("outputs/microfield/results.json");
const compact = (r) => ({
  id: r.id,
  W: r.W,
  H: r.H,
  sourceHash: r.sourceHash,
  samples: Object.fromEntries(
    Object.entries(r.samples).map(([k, s]) => [
      k,
      {
        fields: s.fields,
        areaCounts: s.areaCounts,
        unresolvedLabels: s.diagnostic.counts.unresolvedLabel,
        labelCoverage: s.labelCoverage,
        brushWarnings: s.diagnostic.counts.brushInaccessible,
        thinTailCount: s.diagnostic.counts.thinTail,
        blockingTotal: s.diagnostic.blockingTotal,
        warningOnlyTotal: s.diagnostic.warningOnlyTotal,
        deltaE: s.deltaE,
        semanticWeightedDeltaE: s.semanticWeightedDeltaE,
        changedFraction: s.changedFraction,
        cleanup: s.cleanup,
        noisePixels: s.noisePixels,
      },
    ]),
  ),
});
const result = {
  protocol: {
    canvasCm: [45, 55],
    resolution: 1024,
    requestedColors: 30,
    palette: "Picarta",
    seed: 42,
    brushMm: 1,
    minFontPt: 4.5,
    repair: false,
    defaultHardMinAreaMm2: 2.75,
    notes: [
      "Baseline is before label repair; do not compare these counts with earlier post-repair reports.",
      "The 2.75 mm2 threshold is experimental, not an approved production standard.",
      "Ablation uses identical quantized map, palette and current semantic mask. It is not a reproduction of historical detectors or quantization.",
      "Measured HTML hash is retained. Later changes only add a diagnostic callback, restrict repair to blocking cases and clarify warning text; measured cleanup maps are unchanged.",
    ],
  },
  cases: measured.map(compact),
  earlyPlacement: load("outputs/microfield-before-reducer/results.json").map(
    compact,
  ),
  ablation: load("outputs/microfield-ablation/results.json"),
};
fs.writeFileSync(
  path.join(__dirname, "microfield-summary.json"),
  JSON.stringify(result, null, 2) + "\n",
);
const f = (n) => n.toFixed(3),
  pct = (n) => (n * 100).toFixed(2) + "%";
let report = `# Semantic-aware microfield cleanup — checkpoint 2026-10-07

Implementacja wspólna dla profili, przed label QA i Paintability Repair. Nie cofnięto brancha ani lokalnych zmian. Nadal pozostają mikropola i brakujące numery: to częściowa poprawa, nie gotowość produkcyjna.

## Co zmieniono

- Sekwencyjne czyszczenie tonalnego szumu/wypustek: trzech sąsiadów tego samego koloru, ta sama klasa semantyczna, ΔE do oryginału ≤8. Nie usuwa dwustronnych cienkich linii jak dawne cleanStrips. Ręczna blokada obejmuje całe pole.
- Osobny smallest-first microfieldCleanup: próbne minimum 2,75 mm² (porównano 2,5 / 2,75 / 3). Aktualizuje graf kontaktów, obwód i powierzchnię po każdym scaleniu; scala również wszystkie połączone komponenty farby odbiorcy. Test porównuje te dane z pełnym przeliczeniem po każdym merge.
- Wysoki automatyczny priority nie jest sam w sobie blokadą: można scalać odcienie w obrębie tej samej klasy. Klasy są dostępne jako kody priority, nie dokładne instancje źrenic/tęczówek. Mieszane klasy i brak bezpiecznego sąsiada nadal zostawiają konflikt, zamiast usuwać ważną strukturę.
- Sąsiad: zgodność klasy → średni ΔE względem originalCM → kontakt → zwartość. Oceniany jest pełny geometryczny union wszystkich dotykających pól farby odbiorcy. Limit średniego ΔE: 18 w semantyce, 32 poza nią; to również parametry eksperymentalne. Nie ma gwarancji limitu dla każdego pojedynczego piksela.
- Dodatkowo usuwa skrajne nitki: obwód/powierzchnia ≥1,8 w jednostkach rastra, od 4 px do 8× hard minimum, pod warunkiem poprawy proporcji po scaleniu. To wykrywanie ekstremalnych nitek, nie kompletny pomiar wszystkich szyjek/ogonów.
- originalCM jest zapisywane bezpośrednio po kwantyzacji, przed jakimkolwiek czyszczeniem.
- QA rozróżnia blocking i warning. Brak numeru blokuje. Z modelu pędzla blokuje jedynie niemal całkowita niedostępność (≥99% oraz brak miejsca na referencyjny pędzel); 15% niedostępnych fragmentów, mały ogon i sama powierzchnia <6,45 mm² są ostrzeżeniami. Nie zmieniono pędzla 1 mm ani fontu 4,5 pt. Model pędzla nadal jest przybliżeniem, nie gwarancją braku false positives.

## Ważny wynik eksperymentu umiejscowienia

Pierwsza implementacja była bezpośrednio przed dotychczasowym reducerem. Na psie pogorszyła brakujące numery 3216 →3556. Dlatego końcowy etap działa PO bazowym reducerze i korekcie kolorów, ale PRZED jakąkolwiek QA/naprawą numerów. Używa tej samej palety i oryginalnej mapy kwantyzacji. Pipeline: kwantyzacja → dotychczasowa bazowa segmentacja → semantic noise → mandatory microfield pass → QA → ewentualna naprawa. To celowe odstępstwo od wstępnego schematu, uzasadnione kontrolowanym wynikiem. Nie rozwijano nowego Physical ani smoothingu.

## BEFORE/AFTER samego cleanupu

45×55 cm, raster maks.1024 (838×1024), 30 żądanych kolorów Picarta, seed42. Numery mierzone prawdziwą czcionką przeglądarki. Bez prepareProduction i bez naprawy numerów po obu stronach. Dlatego surowe liczby są większe niż w poprzednich raportach lokalnej naprawy. Przy tej gęstości 16 px to około4,62 mm²; 6,45 mm² jest osobnym raportowanym progiem, nie hard minimum.

|Próbka|Pola przed → po|<1 mm²|<2 mm²|<3 mm²|<6,45 mm²|Bez numeru|Pokrycie numerami|
|---|---:|---:|---:|---:|---:|---:|---:|
`;
for (const r of result.cases) {
  const a = r.samples.before,
    b = r.samples.hard275;
  report += `|${r.id}|${a.fields} → ${b.fields}|${a.areaCounts[1]} → ${b.areaCounts[1]}|${a.areaCounts[2]} → ${b.areaCounts[2]}|${a.areaCounts[3]} → ${b.areaCounts[3]}|${a.areaCounts[6.45]} → ${b.areaCounts[6.45]}|${a.unresolvedLabels} → ${b.unresolvedLabels}|${pct(a.labelCoverage)} → ${pct(b.labelCoverage)}|\n`;
}
report +=
  "\n|Próbka|Ostrzeżenia dostępności|Ogonki|ΔE76 przed → po|Semantyczne ΔE76 (waga4)|Zmienione piksele|\n|---|---:|---:|---:|---:|---:|\n";
for (const r of result.cases) {
  const a = r.samples.before,
    b = r.samples.hard275;
  report += `|${r.id}|${a.brushWarnings} → ${b.brushWarnings}|${a.thinTailCount} → ${b.thinTailCount}|${f(a.deltaE)} → ${f(b.deltaE)}|${f(a.semanticWeightedDeltaE)} → ${f(b.semanticWeightedDeltaE)}|${pct(b.changedFraction)}|\n`;
}
report +=
  "\nΔE liczone względem przygotowanego zdjęcia wejściowego, changed fraction względem baseline. Liczby ogonków dotyczą wyłącznie dostępnego detektora jednopikselowych końcówek. Nie mierzą wszystkich narrow necks. Ostrzeżenia nie są liczbą blokad eksportu.\n\n## Progi i stary cleanup\n\n|Próbka|Bez numeru: 2,5 / 2,75 / 3 mm²|Bez numeru: stare 0 / 1 / 2 / 3 pass|\n|---|---:|---:|\n";
for (const r of result.cases)
  report += `|${r.id}|${["hard25", "hard275", "hard30"].map((k) => r.samples[k].unresolvedLabels).join(" / ")}|${["before", "old1", "old2", "old3"].map((k) => r.samples[k].unresolvedLabels).join(" / ")}|\n`;
report +=
  "\n2,75 mm² pozostaje środkiem testowanego zakresu, nie udowodnionym optimum. 3 mm² usuwa nieco więcej pól, ale różnice nie uzasadniają jeszcze uznania go za standard fizyczny. Stary cleanup pomaga psu bardziej niż nowy; nowy silniej usuwa semantyczne wyspy w portretach. Nie przywrócono automatycznie starych dwóch przebiegów w Picarta.\n\n## Historia i kontrolowana ablacja\n\n9edc95f rzeczywiście używa dwóch cleanStrips i area+radius/label. 4eed865 wyłącza oba mechanizmy w pixelMode. Dodatkowo stare minimum powierzchni pochodzi z detail×px², więc różnica nie ogranicza się do samego radius. W 9edc95f ochrona odbiorcy zaczynała się od priority9, w 4eed865 od8; obecny reducer blokuje całe źródła i odbiorców od7.\n\nHistoryczne funkcje reduce uruchomiono bez checkoutu, na IDENTYCZNEJ aktualnej mapie kwantyzacji i maskach, z ich historycznym domyślnym strip cleanup. Nie jest to pełny historyczny generator. Tabela pokazuje też kontrolowane włączenie pojedynczych mechanizmów w obecnym reducerze, przed refinement. Procent oznacza spadek liczby pól <3 mm² względem obecnego reducera; nie sumuje się do100%.\n\n|Próbka|Pola: 9edc95f / 4eed865 / current reducer|Wpływ 2× cleanup na <3 mm²|Wpływ radius na <3 mm²|Wyłączenie auto-semantyki: <3 mm²|\n|---|---:|---:|---:|---:|\n";
for (const r of result.ablation) {
  const s = r.samples,
    b = s["strips0-radiusfalse-semanticstrue"].areaCounts[3],
    reduction = (k) =>
      b ? pct((b - s[k].areaCounts[3]) / b) : "n/d (0 bazowo)";
  report += `|${r.id}|${s["9edc95f"].fields} / ${s["4eed865"].fields} / ${s["strips0-radiusfalse-semanticstrue"].fields}|${reduction("strips2-radiusfalse-semanticstrue")}|${reduction("strips0-radiustrue-semanticstrue")}|${s["strips0-radiusfalse-semanticsfalse"].areaCounts[3]}|\n`;
}
report += `\nWniosek: w tej próbce chronione mikropola wynikają przede wszystkim z twardej ochrony semantycznej w obecnym reducerze. Samo przywrócenie radius niemal ich nie rusza, ponieważ blokada priority pozostaje. Area-only ma silny wpływ na liczbę większych, wąskich pól: przy wyłączonej semantyce przywrócenie radius potrafi zostawić zaledwie79–211 pól i grozi nadmiernym uproszczeniem. Nie jest to rozwiązanie. Pełnych procentowych udziałów całej historycznej regresji (włącznie ze zmienioną kwantyzacją i detektorami) te testy nie identyfikują; przypisanie im sumy100% byłoby nieuzasadnione.

## Ocena wyglądu i ograniczenia

Obejrzano wszystkie pięć par w pełnej rozdzielczości. Sylwetki, oczy i główne pasma włosów pozostają rozpoznawalne; znikają drobne odcienie skóry i sierści. W Picarta7 zmieniają się niektóre plamy przy nosie i ustach, więc ostateczna ocena estetyczna użytkownika nadal jest potrzebna. Nie przeprowadzono walidacji każdej instancji źrenicy/iris/sclera z ręcznymi maskami ani prób malowania wydruku.

Nadal pozostają hard-micro konflikty: portret1115, pies0, kot148, Picarta7 209, Picarta10 514. Nie ukrywamy ich przez krzyżyki ani zmniejszanie fontu. Etap nie gwarantuje usunięcia każdego małego pola: potrzebne są lepsze maski struktur oraz ostrożne poszerzanie/zmiana granic dla przypadków, których scalenie zniszczyłoby cechę. Brakujące numery pozostają blokadą eksportu. Nie zaczynano tego większego etapu przed pokazaniem wyniku.

## Reprodukcja i pliki

node scripts/build.cjs\n\nnode benchmark/microfield-browser.cjs\n\nnode benchmark/microfield-ablation.cjs\n\nnode benchmark/summarize-microfield.cjs

Pełne metryki bez prywatnych zdjęć: microfield-summary.json. Lokalne obrazy: outputs/microfield/gallery.html. Prywatne obrazy i ścieżki wejściowe nie trafiają do Git. Poprzednia nieudana lokalizacja etapu: outputs/microfield-before-reducer; jej metryki zachowane w summary.

Walidacja: 52 testy unit; browser, exports i worker przeszły. Test produkcyjny po końcowych zmianach: wynik w lokalnym microfield-production-final.log. Nie przedstawiać testów syntetycznych jako gwarancji produkcyjnej jakości zdjęć.
`;
// Historical experiment output belongs with its local results, not project docs.
fs.writeFileSync(path.join(__dirname, "outputs/microfield/report.md"), report);
