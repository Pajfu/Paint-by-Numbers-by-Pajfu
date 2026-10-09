# Project State

## Working rules
- Zachowuj nieznane lokalne zmiany; najpierw sprawdź Git.
- Edytuj `src/`, nie wygenerowany HTML.
- Nie commituj prywatnych referencji, projektów, zrzutów ani lokalnych ścieżek.
- Nie merge'uj do main bez wyraźnego polecenia.
- Po zmianach uruchamiaj właściwy build i testy; zdjęcia porównuj po istotnych zmianach, zapisując czasy etapów.
- Nie twórz HANDOFF/AGENTS ani dodatkowych plików statusowych. Bieżący stan techniczny aktualizuj tylko tutaj.

## Verified revision
- Branch: `region-aware-segmentation`.
- Kod generatora: `ec8457a47558950fc4a6d2305eda83519ca1ee8e` (cleanup dokumentacji nie zmienia generatora).
- Aktualizacja: 2026-10-09. Przy rozpoczęciu cleanupu Git był czysty; ostatni cel: automatyczny/własny limit pól. Brak niedokończonego lokalnego kodu.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które da się pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Ochrona ważnej cechy nie wymaga zachowania każdej jej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → przygotowany raster i detekcja → ważona paleta/assignment LAB → connected components i bazowy reducer → korekta kolorów → semantic noise i microfield cleanup → automatyczny/własny budżet pól → numeracja, kontury i label QA → konsolidacja regionów → finalny microfield/local repair (w tym ograniczone korekty kształtu) → odświeżenie geometrii/etykiet/QA → bramka eksportu.

`rf` buduje wspólne kontury: RDP/tolerancja w mm, opcjonalne rounding, kontrola numerów i fallback. SVG/PNG używają tej geometrii; joins/caps są zaokrąglone. Smoothing granicy nie rozwiązuje topologii regionu. Szybkie rekomendacje pomijają pełną konsolidację; CLI rdzenia ma przybliżony pomiar tekstu i nie jest równoważny pełnemu UI.

## Verified working
- 130 testów jednostkowych: singleton/hard microfield, manual locks (także pośrednie połączenia), aktualny graph po merge, source-loss, eye/catchlight, numery obrócone/otwory, współdzielone kontury. Testy nie dowodzą jakości wszystkich zdjęć.
- Testy przeglądarki/produkcji, Workera i eksportu obejmują zapis projektu, anulowanie, profile 1024/2000, glify oraz blokadę eksportu. Build odtwarza śledzony HTML.
- Domyślny budżet auto zależy od powierzchni, uśrednionej struktury i wykrytych cech; własny 1–10000. Konflikt jest jawny, zachowuje podgląd/zapis i blokuje eksport. Starsze zapisane mapy bez budżetu nie są automatycznie redukowane.
- `benchmark/field-budget-summary.json`: dwa końcowe porównania spełniają limit i mają zero braków numerów. To wstępna kalibracja; pojedyncze czasy before/after nie dowodzą kontrolowanego przyspieszenia.

## Open P0
Brak potwierdzonego P0 w ograniczonym przeglądzie zmian od audytu architektury. Nie jest to certyfikacja wszystkich wejść ani pełny ponowny audyt.

## Open P1
- **STILL OPEN — bottleneck:** `terminalTails` rozpoznaje końcówkę, nie korytarz łączący dwa duże obszary. `quality` mierzy udział niedostępnych pikseli, bez liczby dużych części po przewężeniu. Probe przy 20/40 px/cm: 0,5 × 15 mm korytarz, dwa duże płaty, zero ostrzeżeń/blokad, jeden numer, zero scaleń. Dowód: `benchmark/region-topology-probe.json`.
- **PARTIALLY FIXED — wspólny cel regionów** (audyt A/C/D/G/H/K/L/O): konsolidacja i local repair korzystają z evaluatora; bazowy reducer/refine/noise i nowy `reduce(...budgetOnly)` mają osobne polityki. Budżet mierzy dodatnią stratę źródła i granicę, lecz nie wywołuje wspólnego evaluatora ani lokalnej kontroli catchlight. Brak regresji potwierdzającej równoważną ochronę we wszystkich mutatorach. Progi 12/24, 3/8, 20%, 0,8 oraz gęstość auto 60 są heurystyczne; budżety poszczególnych etapów nie są jednym globalnym limitem straty.
- **STILL OPEN — semantyka** (B/Q/Y): confidence nie przechodzi jako osobny koszt instancji; `featureInstances` jest heurystyką. `semanticWarnings` odświeżane po build/consolidation, nie po wszystkich finalnych mutacjach w `prepareProduction`. Brak końcowego dowodu zachowania każdej cechy.
- **PARTIALLY FIXED / NOT VERIFIED — QA ↔ SVG** (J/X/Z): numery sprawdzane na końcowych poligonach i po smoothingu; brush QA nadal mierzy raster, nie przesunięte ścieżki SVG. `unionQuality` ma estymację dla dużego odbiorcy, pełne `validateBatch` sprawdza akceptowane partie. Brak kompletnego testu wpływu estymacji na odrzucanie poprawnych kandydatów i typografii we wszystkich odbiorcach SVG.
- **NOT VERIFIED — kalibracja:** zero unresolved nie oznacza gwarancji dla każdego obrazu; fizyczny druk/pędzel, końcowa jakość oczu oraz niezależność całego pipeline od rastra wymagają szerszego potwierdzenia. Rezerwacje semantyczne i ranking rekomendacji nie mają pełnej walidacji percepcyjnej.

## P2 / later
Kontrolowane pomiary wydajności/RAM; kalibracja rekomendacji na finalnym wyniku; dalsze wygładzanie po ocenie topologii. GPU, redesign i automatyzacje poza bieżącym zakresem. Opcjonalny `regionAwareReduction` pozostaje domyślnie wyłączony.

## Important invariants
- Manual protection = hard lock całego komponentu. Automatic semantics = soft, zachowanie struktury, nie każdej wyspy.
- Domyślne minimum fontu 4,5 pt, margines 0,15 mm; pędzel referencyjny 1 mm. Nie zmniejszać ich dla pozornego sukcesu.
- Brak zaakceptowanych non-manual singletonów/hard microfields; próbny hard próg 2,75 mm². Konflikt z ręczną ochroną pozostaje jawny.
- Brak numeru, hard microfield, rzeczywista niemalowalność całego pola, niewiarygodny pomiar pędzla lub przekroczony jawny budżet blokują eksport. Lokalne tail/brush warnings nie są automatycznie blockerami.
- Źródłowy raster i paleta muszą być porównywalne w A/B. ΔE nie zastępuje oceny cech. Stałe numery zapisanych projektów.

## Useful test commands
```sh
node scripts/build.cjs
node --test tests/*.test.cjs
node tests/browser.cjs
node tests/production-browser.cjs
node tests/paintability-worker.cjs
node tests/exports.cjs
node tests/field-budget-browser.cjs
node tests/smoothing-browser.cjs
node tests/number-indicator-browser.cjs
node benchmark/region-topology-probe.cjs
```
Luki testów: brak regresji dumbbell/narrow-neck oraz porównania tej topologii w kilku skalach w suite (probe tylko dokumentuje lukę). Terminal tail, long thin strip, fizyczne skalowanie ogona, singleton, hard microfield, unresolved i manual/eye mają testy. Brakuje ogólnych ogonów wielopikselowych, pełnego eksportu wszystkich cyfr/kątów/fontów i wektorowej dostępności pędzla po smoothingu.

## Next single task
**P1: wykrywanie istotnych przewężeń łączących duże części jednego pola.** Miejsce: `core.quality` i `paintability.diagnose`; `terminalTails` nie jest takim detektorem. Jeden numer może opisywać dwa wizualnie niezależne płaty, a obecna konsolidacja kończy z `complete`. Najpierw dodać diagnostykę, bez automatycznego cięcia/scalania i bez uznawania każdej szyjki <1 mm za blocker. Odbiór: regresja dumbbell z probe zgłasza przewężenie przy obu skalach; szerokie połączenie, zwarty detal i krótka końcówka nie są fałszywie klasyfikowane; mapa i ręczna ochrona pozostają bez zmian. Dopiero osobna decyzja o naprawie takich regionów.
