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
- Commit bazowy: `136460375f441fb82b753cb521e2cb6a34fab6e8`; bieżący checkpoint dodaje diagnostykę narrow-neck.
- Aktualizacja: 2026-10-09. Zakres: diagnostyka przewężeń, bez automatycznej naprawy topologii.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które da się pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Ochrona ważnej cechy nie wymaga zachowania każdej jej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → przygotowany raster i detekcja → ważona paleta/assignment LAB → connected components i bazowy reducer → korekta kolorów → semantic noise i microfield cleanup → automatyczny/własny budżet pól → numeracja, kontury i label QA → konsolidacja regionów → finalny microfield/local repair (w tym ograniczone korekty kształtu) → odświeżenie geometrii/etykiet/QA → bramka eksportu.

`rf` buduje wspólne kontury: RDP/tolerancja w mm, opcjonalne rounding, kontrola numerów i fallback. SVG/PNG używają tej geometrii; joins/caps są zaokrąglone. Smoothing granicy nie rozwiązuje topologii regionu. Szybkie rekomendacje pomijają pełną konsolidację; CLI rdzenia ma przybliżony pomiar tekstu i nie jest równoważny pełnemu UI.

## Verified working
- Diagnostyka narrow-neck: 135 unit PASS, production-browser (1024/2000) i paintability-worker PASS. Syntetyczna mediana samej QA 600×600: 9,38→26,04 ms; koszt dodatkowej analizy, nie pomiar całej aplikacji (narrow-neck-timing.json).
- 135 testów jednostkowych: singleton/hard microfield, manual locks (także pośrednie połączenia), aktualny graph po merge, source-loss, eye/catchlight, numery obrócone/otwory, współdzielone kontury. Testy nie dowodzą jakości wszystkich zdjęć.
- Testy przeglądarki/produkcji, Workera i eksportu obejmują zapis projektu, anulowanie, profile 1024/2000, glify oraz blokadę eksportu. Build odtwarza śledzony HTML.
- Domyślny budżet auto zależy od powierzchni, uśrednionej struktury i wykrytych cech; własny 1–10000. Konflikt jest jawny, zachowuje podgląd/zapis i blokuje eksport. Starsze zapisane mapy bez budżetu nie są automatycznie redukowane.
- `benchmark/field-budget-summary.json`: dwa końcowe porównania spełniają limit i mają zero braków numerów. To wstępna kalibracja; pojedyncze czasy before/after nie dowodzą kontrolowanego przyspieszenia.

## Open P0
Brak potwierdzonego P0 w ograniczonym przeglądzie zmian od audytu architektury. Nie jest to certyfikacja wszystkich wejść ani pełny ponowny audyt.

## Open P1
- **PARTIALLY FIXED — bottleneck:** `quality` wykrywa oddzielne duże rdzenie mieszczące referencyjny pędzel, a `diagnose` raportuje `narrowNeck` jako warning. Krótkie przewężenia są pomijane przez ograniczone łączenie geodezyjne. Próbne parametry: rdzeń ≥max(6,45 mm², 4×brush²), krótki odstęp ≤2×brush; nie są minimum pola ani fizycznym standardem. Brak automatycznej naprawy, klasyfikacja rastrowa, nie analiza końcowych ścieżek SVG. Dowody: `benchmark/region-topology-probe.json` (baza) i `region-topology-current.json` (po zmianie).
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
Regresje obejmują narrow-neck przy 20/40/60 px/cm, pomocniczą siatkę, szerokie/krótkie połączenie, mały boczny płat i alternatywną szeroką drogę; QA nie zmienia mapy ani ręcznej ochrony. Terminal tail, long thin strip, skalowanie ogona, singleton, hard microfield, unresolved i eye mają testy. Luki: ukośne/rozgałęzione szyjki na zdjęciach, ogony wielopikselowe, wszystkie cyfry/kąty/fonty eksportu i wektorowa dostępność pędzla.

## Next single task
**P1: ograniczona automatyczna naprawa potwierdzonych narrow-neck.** Wybrać najmniej szkodliwą lokalną zmianę (np. poszerzenie korytarza), z kontrolą źródła, ręcznej ochrony, cech, donorów, liczby pól, numerów i końcowej geometrii. Nie wymuszać wszystkich ostrzeżeń ani zwiększać budżetów. Odbiór: znany dumbbell ma poprawione połączenie przy kilku skalach, nie tworzy mikropól/braków numerów i nie zmienia chronionych pól; niemożliwa bezpieczna naprawa pozostaje jawna. Małe porównanie wyglądu dopiero po testach.
