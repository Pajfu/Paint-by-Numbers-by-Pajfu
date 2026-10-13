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
- Commit kodu: `462f783`.
- Aktualizacja: 2026-10-13.
- Raporty zawierają hashe faktycznie uruchomionych wersji. Końcowe zdjęcia zmierzono przed ostatnim rozszerzeniem raportu i usunięciem powtórnych RF; te zmiany mają osobne testy zgodności.

## Product goal
Wierny, rozpoznawalny obraz z sensownymi, zwartymi polami i czytelnym numerem w każdym polu na docelowym płótnie. Zachować ważną strukturę, bez obowiązku zachowywania każdej tonalnej wyspy. Bez krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → detekcja i uzgodnienie human/pet → sparse evidence zmierzonych kontrastów → ważona paleta/assignment LAB → bazowy reducer z oceną źródła/geometrii/obwiedni numeru → korekta kolorów → semantic noise i smallest-first microfield cleanup → budżet pól i ostrożny wybór per-number → rzeczywista label QA i konsolidacja → finalny microfield/local repair → opcjonalny neck repair oraz jeden ograniczony tail pass → świeża geometria/etykiety/QA → adaptive shared contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening z lokalnym fallback i pełną ponowną walidacją → vector brush core → finalna semantyka/rozliczenie źródła → publikacja/eksport.

Source ledger rozlicza dodatni wzrost źródłowego ΔE względem original quantization w bieżącej palecie. Poprawa innych pikseli nie kasuje szkody. Limity opcjonalnych zmian: mean loss 2,4, semantic mean loss 1,2; tag 3 (tekstura/łaty) ma wagę 1,5, tagi ≥4 wagę 4. Odsetek zmienionych pikseli jest diagnostyką, nie samodzielnym veto. Obowiązkowe usuwanie hard microfields może przekroczyć limit i jest nadal rozliczane; późniejszy etap nie dostaje nowego konta. Istniejące lokalne limity napraw pozostają. To kontrola opcjonalnej edycji, nie certyfikat wyglądu ani nowy blocker eksportu. Legacy physical reducer nie otrzymał pełnej nowej polityki bazowego rankingu.

## Verified working
- Build i 322 unit PASS; dotknięte testy grow/microfield/source/tail ponownie PASS po ostatniej optymalizacji. Native Edge: browser/adaptive/production/exports/semantic-final/region-contract/repair-refresh/manual-contours/neck/lobes/glyph-ink/number-aware/pet-face/final-geometry/face-search PASS. Jedna próba exports przekroczyła 120 s przy generowaniu wariantów; powtórzenie PASS, limit niezmieniony.
- `region-contract-results.json`: grupa/pudel/koty, standard/30/16, adaptive 1,2 mm. Pola 2137→2057 / 1046→962 / 1769→1694. Wszystkie finalne: 100% label coverage, zero unresolved/non-manual singletonów/hard microfields, wszystkie vector cores fit, eksport PASS. Średni i wspólnie ważony źródłowy ΔE niższy na każdym obrazie. Zero failures zmierzonego kontrastu, 7/0/0 human faces. Sześć prywatnych zbliżeń obejrzanych, bez galerii.
- Pełny czas tych pojedynczych naprzemiennych prób: 87,1→95,0 / 51,0→45,4 / 94,2→106,9 s. Nie jest to uniwersalny speedup: przygotowanie pól grupy i kotów droższe. Rozliczenie źródła poprawia kontrolę jakości, nie jest dowodem oszczędności czasu.
- `short-spatial-results.json`: komplet 5877 frozen fit candidates/bounds/fallback/order identyczny; dwie pary, 24,00→19,15 s (−20,2%). `ring-opening-results.json`: pełny frozen opening/fallback w Edge, wszystkie przedziały/ostrzeżenia/graf/QA identyczne; dwie pary, 19,39→10,92 s (−43,7%). Indeksy wykluczają tylko segmenty/pętle, które nie mogą być najbliższe; nie redukują próbkowania ani zakresu QA.
- Source proposals są prywatne i wersjonowane, sesje posiadają kopie źródła/palety. Testy obejmują późniejsze zużycie wcześniejszego budżetu, brak kompensacji szkody, mandatory exception, multi-paint edits, texture vs anatomy i brak veto drobnych niskostratnych zmian przy >20% pikseli.
- Evidence v2 sprawdza zmierzony kontrast pupil/iris/sclera, brwi, ust, nosa, zębów/okularów; zwierzęta: zmierzone oko/nos. Nie tworzy sztucznej anatomii. Optional edits nie mogą tworzyć nowej straty zmierzonej cechy; istniejąca niepewność nie staje się hard lock. Import waliduje części, cache nie jest importowany, warnings są świeże po edycji/produkcji. V1 i projekty bez evidence pozostają obsługiwane.
- Geometria rozróżnia terminal tail, long thin strip i neck. Nowe wskaźniki są advisory. Bounded geodesic tail proposal wymaga poprawy dostępności, pełnego glyph/microfield/semantic QA i manual lock; najwyżej 3 pełne próby i jedna zaakceptowana zmiana w końcowym passie. Native 1 mm oraz syntetyczne 10/16/20/40 px/cm PASS. Na trzech zdjęciach tail pass nic nie zmienił.
- Tanie budżetowe/kontrastowe odrzucenia poprzedzają pełną grow geometry; przyjęte warianty nadal przechodzą pełne sumy/QA. Repair-loop reuse zachowuje dokładnie mapę/geometrię/numery/QA/decisions/SVG: 8→5 RF; przy istniejącym label override 8→6. Po mutacji wymagany refresh. Publiczne microfield QA nadal przebudowuje dowolnie edytowaną mapę.
- Potwierdzone wcześniejsze invariants: shared curves/holes/junctions, manual raw boundaries, number indicators, 1024/2000, PNG/DPI/PDF/project/cancellation, powtarzanie numerów w lobes. Starsze kontrolowane dowody zachowują właściwe hashe w JSON-ach; nie przenoś ich procentów na całość.

## Open P0
Brak potwierdzonego nowego blockera produktu na końcowych trzech zdjęciach. Nie jest to certyfikacja wszystkich wejść. Dawny stress input z odmową eksportu bez pełnego snapshotu nadal NOT VERIFIED.

## Open P1
- **PARTIALLY FIXED — region objective:** bazowy ranking uwzględnia źródło i union glyph proof, lecz późniejsze naprawy grupy/kotów wzrosły 12→16 / 23→36. Obwiednia numeru ma za mały wpływ na dobór bazowego scalenia. Nie twierdzić, że problemy znikają u źródła.
- **PARTIALLY VERIFIED — semantyka:** v2 to sparse contrast evidence, nie pełny certyfikat anatomii. Małe/zasłonięte cechy bez pewnych danych i szersze sceny human/pet wymagają kalibracji; nie każda część zwierzęcego oka jest osobno rozpoznana. Source limits i retencja 25% kontrastowych pikseli są heurystykami.
- **NOT FULLY DIAGNOSED — runtime outliers:** `region-contract-pre-opening-results.json` zachowuje pojedyncze 1266 s opening na pudlu. Frozen review w Node/Edge tego nie odtworzyło (około 9–19 s). Przyczyna ekstremum niepotwierdzona; nie przypisuj całego ekstremum nowemu indeksowi. Jednorazowy timeout wariantów eksportu także wymaga obserwacji z CPU/wall/phase evidence.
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
node tests/pet-face-browser.cjs
node tests/final-geometry-reuse-browser.cjs
node tests/face-search-browser.cjs
```
Frozen probes: `short-spatial-probe.cjs`, `ring-distance-probe.cjs`, `ring-opening-browser.cjs` w `benchmark/`; wymagają prywatnych snapshotów. Zdjęcia: `node benchmark/region-contract-review.cjs`, tylko po istotnej zmianie, z ignorowaną konfiguracją `benchmark/outputs/region-contract-review/cases-private.json` (`inputRoot`, `cases` zawierające id/file/size/land/faces/crop). CPU/wall: `node benchmark/contour-runtime-probe.cjs INPUT --profile`. Nie twórz rutynowych galerii.

## Next single task
**P1: nadać rzeczywistemu dowodowi miejsca na numer pierwszeństwo w bazowym wyborze sąsiada, w obrębie aktualnych limitów źródła i ochrony cech.** Dowód: późniejsze 16/36 napraw na grupie/kotach pomimo niższego ΔE. Miejsce: `core.js` / `reduce()`, `glyphFitsUnion()` i ranking kandydatów. Cel: nie tworzyć cienkich, bezsensownych unionów tylko dla nieznacznej korzyści kolorystycznej. Ukończenie: regresja cienki recipient vs zwarty recipient z prawdziwym glyph proof; manual/semantic/source constraints zachowane; niższe rzeczywiste unresolved przed późniejszym repair i mniej późniejszych napraw na wybranych referencjach, bez nowych końcowych blockerów. Nie zmniejszać fontu, pędzla ani liczby kolorów.
