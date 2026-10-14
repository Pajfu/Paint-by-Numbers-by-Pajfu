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
- Commit kodu: `bd69472`.
- Aktualizacja: 2026-10-14.
- Raporty zawierają hashe uruchomionych wersji; najnowszy finalny frozen A/B odpowiada HTML tego checkpointu. Scalar evidence jest publiczne, prywatne wejścia/mapy pozostają ignorowane.

## Product goal
Wierny, rozpoznawalny obraz z sensownymi, zwartymi polami i czytelnym numerem w każdym polu na docelowym płótnie. Zachować ważną strukturę, bez obowiązku zachowywania każdej tonalnej wyspy. Bez krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → detekcja i uzgodnienie human/pet → sparse evidence zmierzonych kontrastów → ważona paleta/assignment LAB → bazowy reducer z oceną źródła/geometrii/obwiedni numeru i rzeczywistej zwartej grupy tego samego koloru → korekta kolorów → semantic noise i smallest-first microfield cleanup → budżet pól / per-number: wspólne limity źródła, preflight count/manual, rzeczywiste glyph/brush/semantic QA i wspólny evaluator → konsolidacja z lokalnym rozliczeniem źródła i pełnym QA/rollback → finalny microfield/local repair → opcjonalny neck repair oraz jeden ograniczony tail pass → świeża geometria/etykiety/QA → adaptive shared contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening z lokalnym fallback i pełną ponowną walidacją → vector brush core → finalna semantyka/rozliczenie źródła → publikacja/eksport.

Source ledger rozlicza dodatni wzrost źródłowego ΔE względem original quantization w bieżącej palecie. Poprawa innych pikseli nie kasuje szkody. Limity opcjonalnych zmian: mean loss 2,4, semantic mean loss 1,2; tag 3 (tekstura/łaty) ma wagę 1,5, tagi ≥4 wagę 4. Odsetek zmienionych pikseli jest diagnostyką, nie samodzielnym veto. Obowiązkowe usuwanie hard microfields może przekroczyć limit i jest nadal rozliczane; późniejszy etap nie dostaje nowego konta. Istniejące lokalne limity napraw pozostają. To kontrola opcjonalnej edycji, nie certyfikat wyglądu ani nowy blocker eksportu. Legacy physical reducer nie otrzymał pełnej nowej polityki bazowego rankingu.

## Verified working
- Build i 334 unit PASS. Native Edge w bieżącym etapie: production/semantic-final/region-contract/repair-refresh/glyph-ink/number-aware/number-budget/group-glyph PASS. Nowe regresje: rzeczywiste trzy pola zamiast pary, skale, gorsza zwartość mostka, manual/contrast; source preflight bez próbnej geometrii; pełny i częściowy rollback z unieważnieniem konta. Native grupa: dwa braki numerów → zero, 4,5 pt bez zmiany fontu/pędzla, 20/40/80 px/cm. Eksporty formatów mają wcześniejszy zestaw testów; aktualny finalny SVG sprawdzono na trzech referencjach.
- `compact-group-frozen-results.json`: grupa/pudel/koty, standard/30/16, adaptive 1,2 mm, przeciw `d610c5c`. Identyczne RGB, priorytety, palety, końcowe mapy i dokładnie te same SVG. Pola 2072 / 932 / 1687; finalnie 100% label coverage, zero unresolved/non-manual singletonów/hard microfields, wszystkie vector cores fit, eksport PASS, zero strat zmierzonego kontrastu. ΔE 9,406 / 6,800 / 11,951. Nowa grupa pomaga potwierdzonym przypadkom syntetycznym, ale nie zmieniła wyglądu ani liczby napraw na tych trzech zdjęciach.
- Kandydat per-number może trafić do realnego QA z dodatnim ΔE, jeżeli mieści się we wspólnym dodatnim source-loss account. Wybór wymaga mniej unresolved i mniej pól blokujących, bez nowych strat ważnej czytelnej/malowalnej struktury, measured contrasts ani manual lock. Świeże rozliczenie map nie ufa metadanym; zachowuje reference także w starszych projektach. `numberBudgetTradeoff:false` odtwarza dawną kwalifikację zero-increase do kalibracji. Bez źródła pozostaje legacy QA path, nie certyfikat fidelity.
- Bazowy reward pozostaje 2 dla ordinary source bez proof. Grupowy hint obejmuje wyłącznie source + dwóch odbiorców tego samego koloru, wszystkie priorytety <3; rzeczywista zwartość co najmniej każdego odbiorcy, pełny prostokąt glyph + margin, bez podnoszenia wag ani nowego minimum szerokości. Dotychczasowe źródłowe/semantic/manual gates pozostają; brak proof to unknown. `groupGlyphObjective:false` wyłącza nowy hint do kalibracji. `group-glyph-calibration-results.json`: szeroki wariant pogorszył koty (566→579 early missing, 34→41 późniejszych blockerów) i został odrzucony; zawężony zachowuje wynik. Dawne kalibracje wag pozostają w JSON-ach.
- `source-account-cats-calibration-results.json`: dwie naprzemienne pary native consolidation, dokładnie ten sam pełny hash mapy/numerów/QA; budowy konta pętli 12→1, średni czas 15,670→14,459 s (−7,73%). Konto żyje tylko w synchronicznej konsolidacji, po każdym pełnym/częściowym rollback jest porzucane; publiczny repair i nowy import/edycja nadal tworzą świeże konto. Source-budget veto poprzedza kosztowną geometrię, pełny zakres końcowej walidacji pozostaje.
- Aktualne braki przed konsolidacją 322 / 56 / 566 i późniejsze naprawy 16 / 0 / 32 są niezmienione. Frozen całość przygotowane wejście→podgląd: 78,6→77,6 / 47,6→44,4 / 106,6→107,5 s; konsolidacja 9,32→8,67 / 3,38→2,89 / 14,45→13,01 s. Jedna naprzemienna para na zdjęcie; nie deklarować uniwersalnego speedupu całości. Pomiary wykluczają detekcję/network/input preparation. Podczas tych i kontrolowanych prób source-account był aktywny Windows request blokujący automatyczny idle sleep, zwolniony po testach; nie zapobiega ręcznej hibernacji. Nie powtórzyło się wielominutowe fit. Starsze outliery i odrzucone próby zachowują JSON-y.
- `short-spatial-results.json`: komplet 5877 frozen fit candidates/bounds/fallback/order identyczny; dwie pary, 24,00→19,15 s (−20,2%). `ring-opening-results.json`: pełny frozen opening/fallback w Edge, wszystkie przedziały/ostrzeżenia/graf/QA identyczne; dwie pary, 19,39→10,92 s (−43,7%). Indeksy wykluczają tylko segmenty/pętle, które nie mogą być najbliższe; nie redukują próbkowania ani zakresu QA.
- Source proposals są prywatne i wersjonowane, sesje posiadają kopie źródła/palety. Testy obejmują późniejsze zużycie wcześniejszego budżetu, brak kompensacji szkody, mandatory exception, multi-paint edits, texture vs anatomy i brak veto drobnych niskostratnych zmian przy >20% pikseli.
- Evidence v2 sprawdza zmierzony kontrast pupil/iris/sclera, brwi, ust, nosa, zębów/okularów; zwierzęta: zmierzone oko/nos. Nie tworzy sztucznej anatomii. Optional edits nie mogą tworzyć nowej straty zmierzonej cechy; istniejąca niepewność nie staje się hard lock. Import waliduje części, cache nie jest importowany, warnings są świeże po edycji/produkcji. V1 i projekty bez evidence pozostają obsługiwane.
- Geometria rozróżnia terminal tail, long thin strip i neck. Nowe wskaźniki są advisory. Bounded geodesic tail proposal wymaga poprawy dostępności, pełnego glyph/microfield/semantic QA i manual lock; najwyżej 3 pełne próby i jedna zaakceptowana zmiana w końcowym passie. Native 1 mm oraz syntetyczne 10/16/20/40 px/cm PASS. Na trzech zdjęciach tail pass nic nie zmienił.
- Tanie budżetowe/kontrastowe odrzucenia poprzedzają pełną grow geometry; przyjęte warianty nadal przechodzą pełne sumy/QA. Repair-loop reuse zachowuje dokładnie mapę/geometrię/numery/QA/decisions/SVG: 8→5 RF; przy istniejącym label override 8→6. Po mutacji wymagany refresh. Publiczne microfield QA nadal przebudowuje dowolnie edytowaną mapę.
- Potwierdzone wcześniejsze invariants: shared curves/holes/junctions, manual raw boundaries, number indicators, 1024/2000, PNG/DPI/PDF/project/cancellation, powtarzanie numerów w lobes. Starsze kontrolowane dowody zachowują właściwe hashe w JSON-ach; nie przenoś ich procentów na całość.

## Open P0
Brak potwierdzonego nowego blockera produktu na końcowych trzech zdjęciach. Nie jest to certyfikacja wszystkich wejść. Dawny stress input z odmową eksportu bez pełnego snapshotu nadal NOT VERIFIED.

## Open P1
- **PARTIALLY FIXED — region objective:** nadal 322 / 56 / 566 braków przed konsolidacją. Zwarta grupa ordinary pomaga przypadkom z regresji, ale zdjęcia pozostają bez zmian. Koty mają m.in. 235 unresolved pól o tagu 3 przed konsolidacją; nowy hint ich nie obejmuje. Potrzebna ocena zbędnej tonalnej tekstury względem konkretnej struktury, nie samo rozszerzenie priority gate ani zwiększenie reward.
- **PARTIALLY VERIFIED — semantyka:** v2 to sparse contrast evidence, nie pełny certyfikat anatomii. Małe/zasłonięte cechy bez pewnych danych i szersze sceny human/pet wymagają kalibracji; nie każda część zwierzęcego oka jest osobno rozpoznana. Source limits i retencja 25% kontrastowych pikseli są heurystykami.
- **DEPRIORITIZED / NOT VERIFIED — runtime outliers:** użytkownik wskazał uśpienie/hibernację jako prawdopodobną przyczynę 739,6 s fit. Najnowsze pary z idle-sleep request dały fit 12–20,2 s bez ekstremum; nie potwierdza to przyczyny historycznej. Dawne 1266 s opening, 739,6 s fit i timeout eksportu zachowują dowody. Wrócić do CPU/wall/phase diagnosis, jeżeli ekstremum powtórzy się bez usypiania; nie przedstawiać szybkiej powtórki jako naprawienia błędu algorytmu.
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
node tests/group-glyph-browser.cjs
node tests/pet-face-browser.cjs
node tests/final-geometry-reuse-browser.cjs
node tests/face-search-browser.cjs
```
Frozen probes: `short-spatial-probe.cjs`, `ring-distance-probe.cjs`, `ring-opening-browser.cjs` w `benchmark/`; wymagają prywatnych snapshotów. Zdjęcia: `node benchmark/region-contract-review.cjs`, tylko po istotnej zmianie, z ignorowaną konfiguracją `benchmark/outputs/region-contract-review/cases-private.json` (`inputRoot`, `cases` zawierające id/file/size/land/faces/crop). `--reference COMMIT --output-key KEY --frozen` porównuje zapisane przygotowane wejścia bez detekcji, zachowując wcześniejsze dowody. Kalibracja: `node benchmark/base-glyph-probe.cjs INPUT KEY 1,2` — native core/glyph/consolidation, nie cała generacja; `--budget-tradeoff` strict/bounded, `--group-glyph` pair/group, `--source-account` rebuild/reuse (1 = wariant odniesienia, 2 = nowy). Dla dwóch naprzemiennych par: `1,2,2,1`. CPU/wall: `node benchmark/contour-runtime-probe.cjs INPUT --profile` (Node), `node benchmark/frozen-worker-runtime.cjs PRIVATE_RESULT KEY` (Edge, finalne SVG musi być identyczne). Nie twórz rutynowych galerii.

## Next single task
**P1: ocenić ograniczone grupy słabej tonalnej tekstury tagu 3 w tej samej strukturze.** Dowód: koty nadal mają 235 takich unresolved pól; ordinary compact hint nie zmienił trzech referencji. Miejsce: `core.js` / `reduce()` / `targetFits()`, `featureInstances()` i `preservesFeature()`. Cel: mniej wczesnych braków i późniejszych napraw przy zachowaniu wzoru/sierści, bez uznawania automatycznego tagu za hard lock pola. Nie wystarczy odblokować tag 3: wymagane dowody słabej granicy, zachowania struktury i użytecznej geometrii. Ukończenie: regresje texture-vs-anatomy/manual/contrast, rzeczywista poprawa przed konsolidacją na frozen zdjęciach, brak regresji końcowych numerów/SVG/wyglądu i pomiar czasu. Nie zmniejszać fontu, pędzla ani liczby kolorów.
