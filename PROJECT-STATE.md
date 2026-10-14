# Project State

## Working rules
- Zachowuj nieznane lokalne zmiany; najpierw sprawdź Git.
- Edytuj źródła w `src/`, nie wygenerowany HTML.
- Nie commituj prywatnych zdjęć, projektów, geometrii referencji ani lokalnych ścieżek. Prywatne konfiguracje i snapshoty pozostają w ignorowanym `benchmark/outputs/`.
- Nie merge'uj do main bez wyraźnego polecenia.
- Po zmianach wykonuj właściwy build/testy. Zdjęcia porównuj po istotnych etapach; zapisuj czas całości i faz. Nie twórz rutynowych galerii.
- Nie twórz HANDOFF/AGENTS ani kolejnych dokumentów statusowych. Stan techniczny aktualizuj tylko tutaj; README opisuje używanie projektu.

## Verified revision
- Branch: `region-aware-segmentation`.
- Commit kodu: `6152540`.
- Aktualizacja: 2026-10-14.
- Raporty zawierają hashe uruchomionych wersji; najnowszy finalny frozen A/B odpowiada HTML tego checkpointu. Scalar evidence jest publiczne, prywatne wejścia/mapy pozostają ignorowane.

## Product goal
Wierny, rozpoznawalny obraz z sensownymi, zwartymi polami i czytelnym numerem w każdym polu na docelowym płótnie. Zachować ważną strukturę, bez obowiązku zachowywania każdej tonalnej wyspy. Bez krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → detekcja i uzgodnienie human/pet → sparse evidence zmierzonych kontrastów → ważona paleta/assignment LAB → bazowy reducer z oceną źródła/geometrii/obwiedni numeru → korekta kolorów → semantic noise i smallest-first microfield cleanup → budżet pól / per-number: wspólne limity źródła, preflight count/manual, rzeczywiste glyph/brush/semantic QA i wspólny evaluator → konsolidacja → finalny microfield/local repair → opcjonalny neck repair oraz jeden ograniczony tail pass → świeża geometria/etykiety/QA → adaptive shared contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening z lokalnym fallback i pełną ponowną walidacją → vector brush core → finalna semantyka/rozliczenie źródła → publikacja/eksport.

Source ledger rozlicza dodatni wzrost źródłowego ΔE względem original quantization w bieżącej palecie. Poprawa innych pikseli nie kasuje szkody. Limity opcjonalnych zmian: mean loss 2,4, semantic mean loss 1,2; tag 3 (tekstura/łaty) ma wagę 1,5, tagi ≥4 wagę 4. Odsetek zmienionych pikseli jest diagnostyką, nie samodzielnym veto. Obowiązkowe usuwanie hard microfields może przekroczyć limit i jest nadal rozliczane; późniejszy etap nie dostaje nowego konta. Istniejące lokalne limity napraw pozostają. To kontrola opcjonalnej edycji, nie certyfikat wyglądu ani nowy blocker eksportu. Legacy physical reducer nie otrzymał pełnej nowej polityki bazowego rankingu.

## Verified working
- Build i 327 unit PASS. Native Edge w bieżącym etapie: browser/production/semantic-final/region-contract/repair-refresh/glyph-ink/number-aware/number-budget PASS. Nowe regresje: dodatni koszt źródła z poprawą rzeczywistych numerów, odziedziczone mandatory excess, RGB/LAB/legacy reference, fałszywe metadane kandydata, preflight bez RF, measured eyebrow contrast i lokalne pogorszenie ważnego pola mimo lepszej sumy blockerów. Eksporty formatów mają wcześniejszy zestaw testów; aktualny finalny SVG sprawdzono na trzech referencjach.
- `number-budget-frozen-results.json`: grupa/pudel/koty, standard/30/16, adaptive 1,2 mm, przeciw `2f11dfe`. Identyczne przygotowane RGB, priorytety, palety, końcowe mapy i dokładnie te same SVG. Pola 2072 / 932 / 1687; finalnie 100% label coverage, zero unresolved/non-manual singletonów/hard microfields, wszystkie vector cores fit, eksport PASS, zero nowych strat zmierzonego kontrastu. ΔE 9,406 / 6,800 / 11,951. Ten etap nie poprawił wyglądu ani liczby napraw na tych trzech wejściach.
- Kandydat per-number może trafić do realnego QA z dodatnim ΔE, jeżeli mieści się we wspólnym dodatnim source-loss account. Wybór wymaga mniej unresolved i mniej pól blokujących, bez nowych strat ważnej czytelnej/malowalnej struktury, measured contrasts ani manual lock. Świeże rozliczenie map nie ufa metadanym; zachowuje reference także w starszych projektach. `numberBudgetTradeoff:false` odtwarza dawną kwalifikację zero-increase do kalibracji. Bez źródła pozostaje legacy QA path, nie certyfikat fidelity.
- Bazowy reducer daje ordinary source bez glyph proof dodatkową jedną jednostkę preferencji dla union z proof (label reward 2 zamiast 1). Wszystkie dotychczasowe gates pozostają; brak proof to unknown. `baseGlyphPriority:false` odtwarza stary ranking. Kalibracja wag 1/2/3/4/6: mocniejsza 4 zwiększyła późniejsze naprawy grupy 16→22 i została odrzucona. Dane: `base-glyph-calibration-results.json`, `base-glyph-cats-calibration-results.json`, `base-glyph-rejected-four-results.json`; regresja thin vs compact + granice źródła/manual/contrast + fizyczne skale w `base-glyph.test.cjs`.
- Aktualne braki przed konsolidacją 322 / 56 / 566 i późniejsze naprawy 16 / 0 / 32 są niezmienione. W grupie preflight odrzucił większą mapę przed pełnym QA: 2805→267 ms, całość przygotowane wejście→podgląd 80,0→77,8 s. Pudel 44,2→44,7 s; koty 101,1→826,9 s z ekstremum w fit (patrz P1). Nie deklarować ogólnego przyspieszenia. Pomiary wykluczają detekcję/network/input preparation. `budget-policy-calibration-results.json` zachowuje odrzucone próby mocniejszych wag i post-budget strip cleanup: brak przekonującej poprawy, prototypy nie są w produkcji.
- `short-spatial-results.json`: komplet 5877 frozen fit candidates/bounds/fallback/order identyczny; dwie pary, 24,00→19,15 s (−20,2%). `ring-opening-results.json`: pełny frozen opening/fallback w Edge, wszystkie przedziały/ostrzeżenia/graf/QA identyczne; dwie pary, 19,39→10,92 s (−43,7%). Indeksy wykluczają tylko segmenty/pętle, które nie mogą być najbliższe; nie redukują próbkowania ani zakresu QA.
- Source proposals są prywatne i wersjonowane, sesje posiadają kopie źródła/palety. Testy obejmują późniejsze zużycie wcześniejszego budżetu, brak kompensacji szkody, mandatory exception, multi-paint edits, texture vs anatomy i brak veto drobnych niskostratnych zmian przy >20% pikseli.
- Evidence v2 sprawdza zmierzony kontrast pupil/iris/sclera, brwi, ust, nosa, zębów/okularów; zwierzęta: zmierzone oko/nos. Nie tworzy sztucznej anatomii. Optional edits nie mogą tworzyć nowej straty zmierzonej cechy; istniejąca niepewność nie staje się hard lock. Import waliduje części, cache nie jest importowany, warnings są świeże po edycji/produkcji. V1 i projekty bez evidence pozostają obsługiwane.
- Geometria rozróżnia terminal tail, long thin strip i neck. Nowe wskaźniki są advisory. Bounded geodesic tail proposal wymaga poprawy dostępności, pełnego glyph/microfield/semantic QA i manual lock; najwyżej 3 pełne próby i jedna zaakceptowana zmiana w końcowym passie. Native 1 mm oraz syntetyczne 10/16/20/40 px/cm PASS. Na trzech zdjęciach tail pass nic nie zmienił.
- Tanie budżetowe/kontrastowe odrzucenia poprzedzają pełną grow geometry; przyjęte warianty nadal przechodzą pełne sumy/QA. Repair-loop reuse zachowuje dokładnie mapę/geometrię/numery/QA/decisions/SVG: 8→5 RF; przy istniejącym label override 8→6. Po mutacji wymagany refresh. Publiczne microfield QA nadal przebudowuje dowolnie edytowaną mapę.
- Potwierdzone wcześniejsze invariants: shared curves/holes/junctions, manual raw boundaries, number indicators, 1024/2000, PNG/DPI/PDF/project/cancellation, powtarzanie numerów w lobes. Starsze kontrolowane dowody zachowują właściwe hashe w JSON-ach; nie przenoś ich procentów na całość.

## Open P0
Brak potwierdzonego nowego blockera produktu na końcowych trzech zdjęciach. Nie jest to certyfikacja wszystkich wejść. Dawny stress input z odmową eksportu bez pełnego snapshotu nadal NOT VERIFIED.

## Open P1
- **PARTIALLY FIXED — region objective:** bazowy glyph proof i ograniczony source tradeoff per-number nie eliminują wczesnych problemów: 322 / 56 / 566 braków przed konsolidacją. Samo zwiększanie reward lub cleanup prążków bez użytecznego recipienta nie pomogło; mocniejsza waga pogorszyła jedno późniejsze QA grupy. Potrzebna lepsza lokalna propozycja geometrii/struktury, nie dalsze podbijanie wagi ani zmniejszanie fontu/pędzla.
- **PARTIALLY VERIFIED — semantyka:** v2 to sparse contrast evidence, nie pełny certyfikat anatomii. Małe/zasłonięte cechy bez pewnych danych i szersze sceny human/pet wymagają kalibracji; nie każda część zwierzęcego oka jest osobno rozpoznana. Source limits i retencja 25% kontrastowych pikseli są heurystykami.
- **NOT FULLY DIAGNOSED — runtime outliers:** najnowsze koty: fit 739,6 s zamiast 18,0 s przy identycznym finalnym SVG. `number-budget-worker-runtime-results.json`: świeża strona/Worker na tym samym zaakceptowanym wyniku, dokładnie ten sam SVG, fit 21,4 s, kontroler 49,8 s, zewnętrzny wall 51,4 s i surviving-renderer CPU delta 61,8 s (wielowątkowa praca; możliwe niedoszacowanie procesów zakończonych). Nie odtworzono ekstremum; brak CPU evidence dla samej powolnej próby, więc nie ustalono CPU/GC/scheduling/pause jako przyczyny. Dawne 1266 s opening i timeout eksportu także pozostają niepotwierdzone. Nie usuwać outlierów z raportu ani przypisywać ich naprawienia szybszej powtórce.
- **PARTIALLY VERIFIED — geometria:** tail/neck/opening są modelami referencyjnego dysku, nie spiczastej końcówki. Brak warningu nie dowodzi braku bottleneck. Złożone, ukośne i rozgałęzione struktury wymagają dalszej kalibracji. `preventNarrowBridges` testowy/off; repeated lobe numbers opt-in.
- **NOT VERIFIED — fizyczny odbiór:** użytkownik obecnie nie może drukować; kontynuować prace programowe. Adaptive 1,2 mm zaakceptowany, fonty 4,5 pt nadal bez fizycznej próby.

## P2 / later
Dalsze pomiary czasu/RAM i szerszy odbiór detali. GPU, redesign i automatyzacje poza bieżącym zakresem.

## Important invariants
- Manual = hard lock całego komponentu/granicy; automatic semantics = soft preservation struktury.
- Font minimum 4,5 pt, margines 0,15 mm, reference brush 1 mm; nie zmniejszaj dla pozornego sukcesu.
- Zero zaakceptowanych non-manual singletonów/hard microfields; próg 2,75 mm² eksperymentalny. Manual conflict jawny.
- Adaptive default 1,2 mm nie zmienia mapy/palety/numerów/topologii. Granice dokładnie shared, junctions/manual nieruchome; dwukierunkowa tolerancja w mm z niepewnością. Pełne baseline/final QA także po fallback.
- Brak numeru/hard microfield, niemalowalność całego pola, niewiarygodny pomiar i jawny konflikt wymagają reakcji. Lokalny brush/tail/neck warning nie wymusza naprawy i nie blokuje eksportu.
- Zero unresolved/ΔE nie gwarantują wyglądu/malowalności. Extra labels nie zawyżają coverage. Cache tylko prywatny/aktualny; nigdy importowany.

## Useful test commands
```sh
node scripts/build.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tests/browser.cjs
node tests/adaptive-browser.cjs
node tests/production-browser.cjs
node tests/exports.cjs
node tests/semantic-final-browser.cjs
node tests/region-contract-browser.cjs
node tests/repair-refresh-browser.cjs
node tests/manual-contours-browser.cjs
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node tests/glyph-ink-browser.cjs
node tests/number-aware-budget-browser.cjs
node tests/number-budget-browser.cjs
node tests/pet-face-browser.cjs
node tests/final-geometry-reuse-browser.cjs
node tests/face-search-browser.cjs
```
Frozen probes: `short-spatial-probe.cjs`, `ring-distance-probe.cjs`, `ring-opening-browser.cjs` w `benchmark/`; wymagają prywatnych snapshotów. Zdjęcia: `node benchmark/region-contract-review.cjs`, tylko po istotnej zmianie, z ignorowaną konfiguracją `benchmark/outputs/region-contract-review/cases-private.json` (`inputRoot`, `cases` zawierające id/file/size/land/faces/crop). `--reference COMMIT --output-key KEY --frozen` porównuje zapisane przygotowane wejścia bez detekcji, zachowując wcześniejsze dowody. Kalibracja: `node benchmark/base-glyph-probe.cjs INPUT KEY 1,2` — native core/glyph/consolidation, nie cała generacja; `--budget-tradeoff` porównuje strict (1) / bounded (2) eligibility. CPU/wall: `node benchmark/contour-runtime-probe.cjs INPUT --profile` (Node), `node benchmark/frozen-worker-runtime.cjs PRIVATE_RESULT KEY` (Edge, finalne SVG musi być identyczne). Nie twórz rutynowych galerii.

## Next single task
**P1: zdiagnozować i ograniczyć sporadyczne ekstremum czasu dopasowania konturów.** Dowód: fit kotów 739,6 s, a świeży replay 21,4 s z dokładnie tym samym SVG. Miejsce: `contours/controller.cjs` / `run()` oraz `export/adaptive.js` / `runAdaptiveWorker()`, przy zachowaniu osobnych metryk pozostałego QA. Wpływ: wielominutowe generowanie mimo poprawnego obrazu; ważniejsze teraz od dalszego strojenia reward, które nie dało poprawy. Ukończenie: CPU/wall/phase evidence pozwala odróżnić wolne obliczenia od pauzy/zasobów, ewentualna optymalizacja ma powtarzalny zysk na stałym wejściu oraz identyczne mapy/SVG i pełny zakres QA. Szybka pojedyncza powtórka nie zamyka problemu. Bez ograniczania walidacji ani tworzenia nowej galerii.
