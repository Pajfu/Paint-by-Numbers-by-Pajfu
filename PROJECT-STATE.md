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
- Zweryfikowany commit kodu: `6210e1bf62eb8b33a6c4f52440c2002de9fa661a`.
- Aktualizacja dokumentu: 2026-10-13.
- `sequence-review-results.json` odpowiada aktualnemu buildowi. Inne raporty zachowują hashe kodu faktycznie użytego w swoim pomiarze.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które można pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Zachować ważne struktury, bez obowiązku zachowywania każdej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → raster/detekcja i uzgodnienie human/pet + sparse eye evidence → ważona paleta/assignment LAB → komponenty/bazowy reducer i ograniczone ordinary thin cleanup → korekta kolorów → semantic noise/microfield cleanup → bazowy budżet pól + alternatywa per-number → kontury/rzeczywista label QA i ostrożny wybór mapy → konsolidacja → finalny microfield/local repair → ograniczona naprawa narrow-neck → świeża geometria/etykiety/QA → adaptive contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening i lokalny fallback z ponowną pełną walidacją → vector brush core → świeża semantyka → publikacja bez ponownego przeliczania tej samej geometrii → eksport.

Default: adaptive 1,2 mm; stare projekty zachowują ustawienia. Bazowe kontury: RDP/tolerancja w mm i lokalne rounding. Wszystkie formaty używają wspólnych krzywych; smoothing nie naprawia topologii. Rdzeń zachowuje bazową mapę i zwraca opcjonalną alternatywę osobno. Pełny UI przyjmuje ją tylko przy niższym rzeczywistym unresolved, bez nowych ważnych/manual label failures lub eye warnings i bez pogorszenia średniego źródłowego ΔE. Semantic weighted error jest raportowany, nie musi spadać. Brak dodatniego box proof nie jest blockerem. CLI/rekomendacje nie są pełnym UI i nie otrzymują tego samego certyfikatu.

## Verified working
- Build i 305 unit PASS. Browser/adaptive/production/exports/semantic-final/manual-contours/neck-repair/lobe-labels/glyph-ink/number-aware-budget/pet-face/final-geometry-reuse PASS w Edge. Production miał jeden nieodtworzony timeout; retry przeszedł z tym samym limitem. Regresje obejmują projekty/edycję/anulowanie, 1024/2000, PNG/DPI/PDF, shared curves, manual lock, źródłowe limity, skalowanie oraz brak stale axes/coefficients.
- `sequence-review-results.json`: grupa / zaakceptowany pudel / koty, standard/30/16, adaptive 1,2, odpowiednio 65×45 / 45×55 / 65×45 cm. 2137/1046/1769 pól, zero unresolved/singletonów/hard microfields; wszystkie vector cores fit, eksport PASS. Grupowy SVG identyczny z d1724b4. U pudla zmieniły się pri/paleta po odrzuceniu fałszywej twarzy; wygląd i widoczne oczy obejrzane. Kocie oczy/refleksy zachowane w oglądanym crop. Bez galerii. Ostatnie całe próby: 92,6/74,0/100,9 s; referencja pudla miała niewyjaśnione 1002 s, więc nie wolno wyliczać z niej speedup.
- Final semantic QA aktualizuje ostrzeżenia po późniejszych naprawach, edycji, imporcie i przed eksportem. Sparse evidence jest walidowane; cache nie jest importowany. Brak evidence pozostaje jawny. Sprawdzenie widocznych oczu w próbach trwało około 0,1 ms na wywołanie, bez ponownej detekcji.
- `number-aware-results.json`: frozen rasters bez re-detekcji — baseline pozostaje 276/25/513 unresolved; ostrożny wybór daje 276/25/510. Alternatywa grupy odrzucona, pudel poniżej budżetu pomijany. Koci source ΔE spada o 0,00044, ważony wzrasta nieznacznie. Native label QA alternatywy kosztuje około 2,6 s. Odrzucone bezwarunkowe polityki: `number-aware-experiments.json`. To mała poprawa, bez obietnicy wyeliminowania późniejszego repair.
- Wczesne optional/budget scalenia i recolor/noise korzystają ze wspólnego evaluatora; bazowy reducer nadal ma własny ranking. Budżet odnosi zmiany do original quantization, nie post-cleanup mapy. Wczesny catchlight wymaga pupil evidence i chroni też przed pośrednim zniszczeniem przez przyjęcie jasnej farby sąsiada.
- Manual raw boundary jest nieruchoma we wszystkich sześciu trybach smoothing; również legacy strip preprocessing blokuje cały komponent i manual recipient.
- `pet-face-results.json`: rzeczywiste modele na pięciu wejściach. Grupy 7/8 zachowane, pudel human 1→0, portret zachowany, koty bez false human; cache/maski zwierzęcia niezmienione. Osoba wsparta ObjectDetector nie jest odrzucana; wymuszona scena people pomija filtr. Sparse per-face parts pozwalają zachować cechy nakładającej się prawdziwej twarzy. Heurystyczna kalibracja, nie dowód wszystkich scen mieszanych.
- `typography-coverage-results.json`: 456 rzeczywistych SVG glyphs, cyfry 1–38, 4,5/6 pt, sześć kątów, 128/256 px/mm; maksymalna różnica skali 0,01562 mm w obrębie istniejącego marginesu 0,15 mm. Brak pustych/clipped glyphs, kreski obróconych 6/9 w obwiedni. Nie jest to test fizycznego wydruku ani podstawionych fontów.
- Naprawa narrow-neck może rozdzielić lub poszerzyć korytarz. Kolejka preferuje większe odseparowane rdzenie; pełna walidacja pozostaje wymagana. Opcjonalne powtórzenia numeru zachowują połączenie i wyłączają tylko tę opcjonalną naprawę; nie maskują unresolved. Local neckPath/tail queries zachowują dokładnie wyniki full-grid/full-scan, także po obrocie/translacji/skali.
- Kontrolowane pary: `local-topology-results.json` — zapytanie 7,81→1,41 ms (−82%); `early-semantic-results.json` — rdzeń 1,759→1,580 s (−10,2%). W tych próbach wyniki identyczne. To zyski etapów określonych hashami, nie całego generowania ani pomiar aktualnej polityki glyph budget.
- Pełne frozen queues: `guard-axes-results.json` — QA 24,88→24,05 s; `prepared-fit-results.json` — fit 28,62→28,05 s, identyczne grafy/decisions lub candidates/bounds. Zyski niewielkie; nie przenosić procentów na cały generator. Usunięto trzy zbędne RF na ścieżce complete, pozostawiając refresh po mutacjach i pełne baseline/final QA. Test strong/adaptive dowodzi identyczności gotowej geometrii/numerów/QA/SVG z jawnym dodatkowym RF.
- `vector-brush-verification.json`, `contour-session-results.json`, `brush-distance-results.json` zachowują wcześniejsze dokładne dowody pełnego final graph/opening QA i optymalizacji. Część opening intervals jest niepewna; lokalny warning nie blokuje eksportu. Jedna bezpieczna ścieżka fit różni się między Node/Edge, bez obietnicy bitowej zgodności między środowiskami.
- UI/projekt/raport zapisują czas całego generowania i etapy; SVG zawiera finalną wektorową diagnostykę. Detekcja grup ma potwierdzenie 7/8 osób na dwóch referencjach, remapping/dedup/cache/anulowanie i szybki close portrait path.

## Open P0
Brak potwierdzonego nowego P0 w trzech końcowych próbach. Nie jest to certyfikacja wszystkich wejść ani ponowny pełny audyt. Pojedynczy wcześniejszy stress input zakończył się odmową eksportu bez pełnego snapshotu QA; jego przyczyna nie została ustalona.

## Open P1
- **PARTIALLY FIXED — region objective:** ostrożny per-number wybór pomaga niewiele; final repair nadal 12/0/23 w próbach. Nie ma wspólnego globalnego budżetu straty źródła; obowiązkowy reducer ma własną politykę. Alternatywna mapa/QA kosztuje czas. Nie twierdzić, że problem znika całkowicie u źródła.
- **PARTIALLY VERIFIED — semantyka/detekcja:** ostrzeżenia mierzą tylko ≥2 RGB w widocznych oczach. Nie potwierdzają każdej sclera/iris/pupil/brwi. Filtr human/pet wymaga szerszej kalibracji ludzi trzymających zwierzęta i false person boxes; legacy fallback nadal ma starszą politykę. Group ROI/confidence/budżet są heurystykami.
- **NOT VERIFIED — odstające czasy:** pojedyncza referencja miała 1002 s, a production-browser raz timeout 120 s i potem PASS bez zwiększania limitu. Nie ustalono przyczyny. Test zapisuje fazy/status po kolejnym timeout; potrzebne CPU/wall i lokalny profil przed następną optymalizacją.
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
node tests/number-aware-budget-browser.cjs
node tests/pet-face-browser.cjs
node tests/final-geometry-reuse-browser.cjs
node tests/face-search-browser.cjs
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node benchmark/number-aware-probe.cjs
```
Frozen probes wymagają ignorowanych lokalnych snapshotów. Pełne trzy zdjęcia: `node benchmark/sequence-review.cjs` (celowo, po istotnej zmianie); bez rutynowej galerii. Raport stosuje jedną aktualną mapę pri do obu wyników przy porównaniu ważonego ΔE.

## Next single task
**P1: ustalić przyczynę sporadycznych długich przebiegów konturów.** Źródło: outlier w `sequence-review-results.json` i nieodtworzony production timeout. Miejsce: `src/engine/contours/controller.cjs` i `tests/production-browser.cjs`. Zbierać CPU/wall oraz postęp tylko przy realnym powtórzeniu; nie osłabiać QA ani podnosić timeoutu jako naprawy. Ukończenie: wskazany hotspot lub potwierdzona zewnętrzna pauza, regresja/profil i kontrolowana poprawa bez zmian zaakceptowanych grafów. Fizyczny odbiór pozostaje osobnym następnym krokiem użytkownika, gdy wydruk będzie możliwy.
