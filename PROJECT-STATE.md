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
- Zweryfikowany commit kodu: `6482d339cef6367b3cb1061495a42f1b88c1d332`.
- Aktualizacja dokumentu: 2026-10-13.
- Raporty zachowują hashe faktycznie zmierzonego kodu. `region-stage-verification.json` potwierdza zgodność aktualnego builda z wczesnymi decyzjami trzech końcowych prób zdjęciowych; ich czasy zachowują hash wcześniejszego builda.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które można pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Zachować ważne struktury, bez obowiązku zachowywania każdej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → raster/detekcja i sparse eye evidence → ważona paleta/assignment LAB → komponenty/bazowy reducer i ograniczone ordinary thin cleanup → korekta kolorów → semantic noise/microfield cleanup → budżet pól z oceną miejsca na numer → kontury/label QA → konsolidacja → finalny microfield/local repair → ograniczona naprawa narrow-neck → świeża geometria/etykiety/QA → adaptive contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening i lokalny fallback z ponowną pełną walidacją → vector brush core → odświeżenie semantyki aktualnej mapy → eksport.

Default: adaptive 1,2 mm; stare projekty zachowują ustawienia. Bazowe kontury: RDP/tolerancja w mm i lokalne rounding. Wszystkie formaty używają wspólnych krzywych. Smoothing nie naprawia topologii. CLI rdzenia/rekomendacje nie są pełnym przepływem UI. Budżet UI używa dodatniego dowodu miejsca na obwiednię najszerszego numeru mierzoną native Canvas; brak dowodu jest preferencją kolejki, nie blockerem. Rdzeń bez przekazanej obwiedni zachowuje dawny ranking.

## Verified working
- Build i 303 unit PASS. Browser/adaptive/production/exports/semantic-final/manual-contours/neck-repair/lobe-labels/glyph-ink PASS w Edge. Regresje obejmują import/edycję/cache/anulowanie, profile 1024/2000, pełny PNG/DPI/PDF, shared curves/otwory, manual lock, źródłowe limity scaleń i fizyczne skalowanie.
- `region-quality-results.json`: końcowe trzy zdjęcia (grupa / zaakceptowany pudel / scena kotów), standard/30/16, adaptive 1,2, odpowiednio 65×45 / 45×55 / 65×45 cm. 2137/1034/1765 pól, zero unresolved, non-manual singletonów i hard microfields; eksport PASS, wszystkie finalne pola mieszczą rdzeń 1 mm. Paleta/pri źródła zgodne z referencją. Bez nowych eye warnings; to ograniczona heurystyka, nie pełna walidacja anatomii. Obejrzane małe crops, bez galerii.
- Final semantic QA aktualizuje ostrzeżenia po późniejszych naprawach, edycji, imporcie i przed eksportem. Sparse evidence jest walidowane; cache nie jest importowany. Brak evidence pozostaje jawny. Sprawdzenie widocznych oczu w próbach trwało około 0,1 ms na wywołanie, bez ponownej detekcji.
- `budget-glyph-results.json`: brakujące numery bezpośrednio po rdzeniu 313→276 (grupa), 25→25 (pudel), 512→513 (koty). Dodatnie occupancy proofs poprawiają wybór scaleń, nie gwarantują pełnej labelability. Odrzucone width proxy/relaxed cleanup oraz nieprawidłowa iris-only catchlight polityka zachowane jako oznaczone eksperymenty, nie wyniki produktu.
- Wczesne optional/budget scalenia i recolor/noise korzystają ze wspólnego evaluatora; bazowy reducer nadal ma własny ranking. Budżet odnosi zmiany do original quantization, nie post-cleanup mapy. Wczesny catchlight wymaga pupil evidence i chroni też przed pośrednim zniszczeniem przez przyjęcie jasnej farby sąsiada.
- Manual raw boundary jest nieruchoma we wszystkich sześciu trybach smoothing; również legacy strip preprocessing blokuje cały komponent i manual recipient.
- `typography-coverage-results.json`: 456 rzeczywistych SVG glyphs, cyfry 1–38, 4,5/6 pt, sześć kątów, 128/256 px/mm; maksymalna różnica skali 0,01562 mm w obrębie istniejącego marginesu 0,15 mm. Brak pustych/clipped glyphs, kreski obróconych 6/9 w obwiedni. Nie jest to test fizycznego wydruku ani podstawionych fontów.
- Naprawa narrow-neck może rozdzielić lub poszerzyć korytarz. Kolejka preferuje większe odseparowane rdzenie; pełna walidacja pozostaje wymagana. Opcjonalne powtórzenia numeru zachowują połączenie i wyłączają tylko tę opcjonalną naprawę; nie maskują unresolved. Local neckPath/tail queries zachowują dokładnie wyniki full-grid/full-scan, także po obrocie/translacji/skali.
- Kontrolowane pary: `local-topology-results.json` — zapytanie 7,81→1,41 ms (−82%); `early-semantic-results.json` — rdzeń 1,759→1,580 s (−10,2%). W tych próbach wyniki identyczne. To zyski etapów określonych hashami, nie całego generowania ani pomiar aktualnej polityki glyph budget.
- `vector-brush-verification.json`, `contour-session-results.json`, `brush-distance-results.json` zachowują wcześniejsze dokładne dowody pełnego final graph/opening QA i optymalizacji. Część opening intervals jest niepewna; lokalny warning nie blokuje eksportu. Jedna bezpieczna ścieżka fit różni się między Node/Edge, bez obietnicy bitowej zgodności między środowiskami.
- UI/projekt/raport zapisują czas całego generowania i etapy; SVG zawiera finalną wektorową diagnostykę. Detekcja grup ma potwierdzenie 7/8 osób na dwóch referencjach, remapping/dedup/cache/anulowanie i szybki close portrait path.

## Open P0
Brak potwierdzonego nowego P0 w trzech końcowych próbach. Nie jest to certyfikacja wszystkich wejść ani ponowny pełny audyt. Pojedynczy wcześniejszy stress input zakończył się odmową eksportu bez pełnego snapshotu QA; jego przyczyna nie została ustalona.

## Open P1
- **PARTIALLY FIXED — region objective:** wczesna ocena obwiedni pomaga grupie, nie zmniejsza długu napraw na każdym zdjęciu. Late repair operations w końcowych próbach: 12/0/23, wobec 8/0/20 referencji. Brak wspólnego globalnego budżetu straty źródła; obowiązkowy reducer nadal ma własną politykę. Nie twierdzić, że wszystkie problemy są eliminowane już w segmentacji.
- **PARTIALLY VERIFIED — semantyka/detekcja:** końcowe ostrzeżenia są aktualne, ale mierzą tylko rozróżnienie ≥2 RGB w widocznych oczach. Nie potwierdzają każdej sclera/iris/pupil/brwi. Pudlowi model przypisuje jedną ludzką twarz już w referencji; trzeba osobno skalibrować false positives. Group ROI/feature confidence/budżet są heurystykami.
- **PARTIALLY VERIFIED — geometria:** opening to model referencyjnego dysku z przedziałami błędu, nie spiczastej końcówki. Brak warningu nie dowodzi braku bottleneck. Szersze ukośne/rozgałęzione szyjki, złożone ogony, donorzy i skuteczność rankingu na zdjęciach nadal wymagają kalibracji. `preventNarrowBridges` eksperymentalny, wyłączony.
- **NOT VERIFIED — druk/odbiór:** fizyczny wydruk, szersza ocena detali i podstawianych fontów/odbiorców SVG. Native glyph tests/getBBox nie są uniwersalnym ground truth. Adaptive 1,2 mm zaakceptowany przez użytkownika/narzeczoną, bez gwarancji każdego wejścia.

## P2 / later
Dalsze kontrolowane pomiary czasu/RAM bez osłabienia QA. GPU, redesign i automatyzacje poza bieżącym zakresem.

## Important invariants
- Manual = hard lock całego komponentu/granicy; automatic semantics = soft preservation struktury, nie każdej wyspy.
- Font minimum 4,5 pt, margines 0,15 mm, reference brush 1 mm. Nie zmniejszać ich dla pozornego sukcesu.
- Brak zaakceptowanych non-manual singletonów/hard microfields; eksperymentalny hard próg 2,75 mm². Konflikt manual lock pozostaje jawny.
- Adaptive nie zmienia mapy, palety, numerów, sąsiedztwa ani otworów. Granice dokładnie shared; junctions nieruchome. Dwukierunkowy błąd z niepewnością mieści się w tolerancji mm. Baseline/final QA obowiązkowe także po fallback.
- Brak numeru/hard microfield, niemalowalność całego pola, niewiarygodny raster pomiaru lub przekroczony jawny budżet blokują eksport. Lokalne tail/brush/neck warnings oraz niepewność dodatkowego vector opening nie wprowadzają nowych blockerów.
- Zero unresolved nie gwarantuje malowalności/wyglądu. ΔE nie zastępuje oceny cech. Extra labels nie zawyżają coverage.
- Cache tylko dla aktualnego klucza/sprawdzonych danych; nie importuj cache. Nie ogłaszaj przyspieszenia całej aplikacji na podstawie etapu.

## Useful test commands
```sh
node scripts/build.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tests/browser.cjs
node tests/adaptive-browser.cjs
node tests/production-browser.cjs
node tests/exports.cjs
node tests/semantic-final-browser.cjs
node tests/manual-contours-browser.cjs
node tests/glyph-ink-browser.cjs
node tests/face-search-browser.cjs
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node benchmark/region-stage-verification.cjs
node benchmark/budget-label-probe.cjs --glyph
```
Frozen probes wymagają ignorowanych lokalnych snapshotów. Pełne trzy zdjęcia: `node benchmark/region-quality-stage.cjs` (celowo, po istotnej zmianie); bez rutynowej galerii.

## Next single task
**P1: poprawa wczesnego rankingu scaleń z uwzględnieniem konkretnego numeru farby.** Obecna pozytywna obwiednia najszerszej cyfry jest bezpieczną wskazówką, lecz `budget-glyph-results.json` pokazuje brak poprawy label debt u kotów; końcowe naprawy są nadal potrzebne. Miejsce: `src/engine/core.js:reduce/certifyGlyph` i `src/engine/pipeline.js:captureGlyphFootprint`. Najpierw lokalny eksperyment na frozen inputs, bez osłabiania source/feature/manual guards. Ukończenie: mniej rzeczywistych unresolved po rdzeniu na grupie i kotach, bez nowych semantic warnings, z zachowanym wyglądem, limitami straty i końcowym eksportem; zmierz koszt całego przepływu.
