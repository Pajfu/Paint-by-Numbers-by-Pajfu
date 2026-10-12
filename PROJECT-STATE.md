# Project State

## Working rules
- Zachowuj nieznane lokalne zmiany; najpierw sprawdź Git.
- Edytuj źródła w `src/`, nie wygenerowany HTML.
- Nie commituj prywatnych zdjęć, projektów, geometrii referencji ani lokalnych ścieżek.
- Nie merge'uj do main bez wyraźnego polecenia.
- Po zmianach uruchamiaj właściwy build/testy. Zdjęcia porównuj po istotnych etapach; zapisuj czasy całości i etapów, bez rutynowych dużych galerii.
- Nie twórz HANDOFF/AGENTS ani kolejnych dokumentów statusowych. Stan techniczny aktualizuj tylko tutaj; README opisuje używanie projektu.

## Verified revision
- Branch: `region-aware-segmentation`.
- Zweryfikowany commit kodu: `22e69dd8286f7bcfe95d8f647c6957cd91fea4a4`.
- Aktualizacja dokumentu: 2026-10-12.
- Bieżący build/Worker: `benchmark/adaptive-integration-results.json`; pełna kontrola referencji: `vector-brush-verification.json`. Każdy raport zachowuje hashe źródeł użytych w jego pomiarze. Wcześniejsze czasy nie są pomiarem aktualnego całego generatora.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które można pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Zachować ważne struktury, bez obowiązku zachowywania każdej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → raster i detekcja → ważona paleta/assignment LAB → komponenty i bazowy reducer → korekta kolorów → semantic noise/microfield cleanup → budżet pól → wspólne kontury i label QA → konsolidacja → finalny microfield/local repair → ograniczona naprawa narrow-neck → odświeżenie geometrii/etykiet/QA → adaptacyjne kontury w anulowalnym Workerze → pełna kontrola grafu/numerów → wektorowy disk-opening i lokalny fallback z ponowną pełną walidacją → wektorowa kontrola rdzenia pędzla → eksport.

Default: adaptacyjne 1,2 mm; zapisane projekty zachowują swoje ustawienia. Bazowe kontury: RDP/tolerancja w mm i lokalne rounding. Wszystkie formaty używają wspólnych krzywych. Smoothing granicy nie naprawia topologii pól. Rekomendacje i CLI rdzenia nie są równoważne pełnemu przepływowi UI.

## Verified working
- Build, 291 unit, adaptive-browser, browser, production-browser i exports PASS. Regresje obejmują mapę/numery/otwory/shared curves, manual lock, cache/edycję, import/roundtrip, anulowanie, profile 1024/2000 i pełny PNG.
- `vector-brush-stage-results.json`: trzy referencje, adaptive 1,2 mm, standard/30 kolorów/16 px, płótna poziomo 65×45/75×55/65×45 cm. 2185/2880/1873 pól, 7/8/0 twarzy, zero unresolved, eksport PASS. Mapa/paleta/semantyka i wszystkie numery pozostają bez zmian przez kontury. Obejrzane małe before/after twarzy i oczu; brak nowej galerii. Użytkownik i narzeczona wcześniej wybrali adaptive 1,2 mm w zamówionej galerii.
- Finalne krzywe wszystkich pól tych prób mieszczą rdzeń pędzla 1 mm. Disk-opening mierzy fizyczne przedziały powierzchni, trudne fragmenty i rozdzielone większe rdzenie; wszystkie pola zmierzone, ale część przedziałów pozostaje niepewna. Potwierdzone nowe pogorszenie jednego pola spowodowało cofnięcie pięciu wspólnych granic i świeże pełne QA. Lokalny warning nie blokuje eksportu.
- `vector-brush-verification.json`: pełne opening diagnostics trzech grafów dokładnie zgodne z wykonywaną referencją hypot; niezależne final graph/label QA PASS. Aktualny Worker zachowuje dokładnie wcześniejsze końcowe ścieżki przypadku z pięcioma cofniętymi granicami. Node wybiera inaczej jedną bezpieczną ścieżkę; nie gwarantujemy bitowej zgodności fit między środowiskami. Oba grafy przechodzą pełną walidację.
- Kontrolowane pary po rozgrzewce: `contour-session-results.json` — fit 27,80→26,59 s (−4,4%); `brush-distance-results.json` — opening QA 24,59→19,11 s (−22,3%). Pełne wyniki identyczne z referencjami. To zyski etapów, nie całego generowania. Eksperyment label bounds nie wykazał zysku i pozostaje wyłączony. Dawne pomiary pozostałych optymalizacji zachowane w JSON-ach.
- UI/projekt/raport zapisują rzeczywisty czas ostatniego pełnego generowania i etapy. Metadane SVG zawierają wektorową diagnostykę; niezaufane cache/geometria nie są importowane z projektu.
- Detekcja grup: 7/8 osób na dwóch referencjach, w tym przy 2000 px dla samej detekcji; close portrait ma szybką ścieżkę. Potwierdzane ROI/remapping/dedup, cache i anulowanie mają regresje. `group-face-results.json` i `group-face-production-results.json` zachowują dowody.
- Naprawa narrow-neck może rozdzielić korytarz lub go poszerzyć. Opcjonalne powtórzenia numeru zachowują połączenie, nie maskują unresolved i nie obniżają fontu; wyłączają tylko końcową opcjonalną naprawę szyjek. Syntetyczne regresje topology/lobe labels/skalowania istnieją; nie dowodzą szerokiej skuteczności na zdjęciach.

## Open P0
Brak potwierdzonego P0 w tym etapie. Nie jest to certyfikacja wszystkich wejść ani pełny ponowny audyt.

## Open P1
- **STILL OPEN — końcowa semantyka:** `semanticWarnings` aktualizowane w build/consolidation, nie po wszystkich mutacjach `prepareProduction`. Confidence/feature instances pozostają heurystyczne; brak końcowego dowodu zachowania każdej cechy.
- **PARTIALLY FIXED — wspólny cel regionów:** consolidation/local repair używają evaluatora, lecz bazowy reducer/refine/noise/budget mają oddzielne polityki. Brak jednego globalnego budżetu straty źródła i równoważnej ochrony catchlight we wszystkich mutatorach.
- **PARTIALLY VERIFIED — malowalność/topologia:** opening używa ograniczonej siatki w mm z przedziałami błędu, nie modelu końcówki pędzla. Brak dowodu braku szyjki z samego braku warningu. Kalibracja ukośnych/rozgałęzionych szyjek, wielopikselowych ogonów, donorów i rankingu napraw na zdjęciach pozostaje otwarta. Wczesny `preventNarrowBridges` jest eksperymentalny, wyłączony.
- **NOT VERIFIED — odbiór/druk:** fizyczny wydruk i szersza ocena detali, powtórzeń numerów, fontów/odbiorców SVG. Pomiary nadruku i podstawowe obwiednie są testowane; getBBox nie jest ground truth. Domyślne adaptive 1,2 mm nie oznacza gwarancji idealnego wyglądu każdego zdjęcia.
- **PARTIALLY VERIFIED — detekcja/rekomendacje:** szersza kalibracja grup, mieszanego dystansu twarzy, nietypowych póz, budżetu pól i rankingu. Progi ROI/feature confidence/budżetu są heurystykami, nie standardem produkcyjnym.
- **NOT VERIFIED — legacy manual contours:** starsze tryby blokują averaging, lecz nie zawsze RDP/rounding. Adaptive zamraża manual raw boundary przed tymi operacjami.

## P2 / later
Kontrolowane dalsze pomiary wydajności/RAM; optymalizacja bez osłabienia QA. GPU, redesign i automatyzacje poza bieżącym zakresem. `regionAwareReduction` domyślnie wyłączony.

## Important invariants
- Manual protection = hard lock komponentu/granicy; automatic semantics = soft, zachowanie struktury, nie każdej wyspy.
- Font minimum 4,5 pt, margines 0,15 mm, reference brush 1 mm. Nie zmniejszać ich dla pozornego sukcesu.
- Brak zaakceptowanych non-manual singletonów/hard microfields; eksperymentalny hard próg 2,75 mm². Konflikt z manual lock pozostaje jawny.
- Adaptive nie zmienia mapy, palety, numerów, sąsiedztwa ani otworów. Shared boundary pozostaje dokładnie shared; junctions nieruchome. Błąd dwukierunkowy wraz z niepewnością musi mieścić się w tolerancji w mm. Pełne baseline/final QA jest obowiązkowe również po fallback.
- Brak numeru/hard microfield, rzeczywista niemalowalność całego pola, niewiarygodny raster pomiaru lub przekroczony jawny budżet blokują eksport. Lokalne thin-tail/brush/neck warnings i niepewność dodatkowego vector opening nie wprowadzają nowych blockerów.
- Nie utożsamiaj zera unresolved z pełną gwarancją malowalności. ΔE nie zastępuje oceny cech. Dodatkowe numery nie podnoszą sztucznie label coverage.
- Cache tylko dla sprawdzonych danych i aktualnego klucza; nie importuj cache z projektu. Nie ogłaszaj przyspieszenia całej aplikacji na podstawie pojedynczego etapu.

## Useful test commands
```sh
node scripts/build.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tests/adaptive-browser.cjs
node tests/browser.cjs
node tests/production-browser.cjs
node tests/exports.cjs
node tests/face-search-browser.cjs
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node tests/glyph-ink-browser.cjs
node benchmark/vector-brush-verification.cjs
node benchmark/contour-session-probe.cjs <private-frozen-trial.json>
node benchmark/brush-distance-probe.cjs <private-frozen-trial.json>
```
Próby na prywatnych snapshotach wymagają ignorowanych lokalnych wejść. Skrypty/JSON-y zachowują dowody; nie generuj galerii jako rutynowego testu. Luki: szersze ukośne/rozgałęzione szyjki i złożone ogony na zdjęciach, wszystkie cyfry/kąty/fonty eksportu oraz fizyczny odbiór.

## Next single task
**P1: odświeżanie semantic warnings po wszystkich końcowych mutacjach mapy.** `src/engine/pipeline.js` ustawia ostrzeżenia po consolidation; `src/export/vector.js:prepareProduction` wykonuje późniejsze naprawy, a UI pokazuje poprzedni wynik. Ostrzeżenie może więc nie opisywać eksportowanego PBN. Najpierw ustalić jeden końcowy punkt oceny i dostępne dane semantyczne również po imporcie. Ukończenie: regresja, w której późniejsza naprawa usuwa lub przywraca ważną cechę, a końcowy raport odpowiada nowej mapie; brak mutacji mapy/numerów i zachowanie manual lock.