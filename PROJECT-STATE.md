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
- Zweryfikowana pełna kolejka: `c4fa75a`; integracja aplikacji: hashe w `adaptive-integration-results.json` i `adaptive-app-full-results.json`.
- Aktualizacja: 2026-10-12. Opcjonalne adaptacyjne kontury w aplikacji, 240 unit i testy przeglądarki/Workera/eksportów PASS.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które da się pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Ochrona ważnej cechy nie wymaga zachowania każdej jej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → przygotowany raster i detekcja → ważona paleta/assignment LAB → connected components i bazowy reducer → korekta kolorów → semantic noise i microfield cleanup → automatyczny/własny budżet pól → numeracja, kontury i label QA → konsolidacja regionów → finalny microfield/local repair (w tym ograniczone korekty kształtu) → ograniczona naprawa narrow-neck → odświeżenie geometrii/etykiet/QA → opcjonalne adaptacyjne kontury w Workerze, pełny baseline/final z zamrożonymi numerami → bramka eksportu.

`rf` buduje wspólne kontury: RDP/tolerancja w mm, opcjonalne rounding, kontrola numerów i fallback. SVG/PNG używają tej geometrii; joins/caps są zaokrąglone. Smoothing granicy nie rozwiązuje topologii regionu. Szybkie rekomendacje pomijają pełną konsolidację; CLI rdzenia ma przybliżony pomiar tekstu i nie jest równoważny pełnemu UI.

## Verified working
- `real-contour-results-full-queue-0.6.json` / `contour-full-queue-verification.json`: wszystkie 6934 kwalifikujące się granice tego samego zamrożonego obrazu, 6922 kandydatów/12 fit fallbacków; 6493 przyjęte (281 po retry), 429 odrzucone z zachowaniem baseline. Pierwsze 512 wybranych granic i wszystkie 500 ich decyzji identyczne z checkpointem optymalizacji. Pełny baseline/final PASS oraz ponowna niezależna walidacja grafu po zapisie PASS. Mapa, numery i zamrożone obwiednie bez zmian: 2539 czytelnych, 14 unresolved sprzed próby, zero nowych utrat numeru. 21 nowych alarmów getBBox sprawdzonych rzeczywistym nadrukiem SVG w dwóch skalach: zero regresji nadruku/marginesu. Segmenty 141726→63146, w tym 48840 kubicznych; maksymalny certyfikowany błąd 0,599972 mm. Jedna próba 155870 ms: fit 39594, retry 5737, guard bez retry 91895 (same kontrole prób 82218), dodatkowy final 4847, SVG QA 4421, ink 448 ms. To czas izolowanej próby, nie generatora. Obejrzano jeden mały before/after i powiększenie twarzy kota: mniej schodków, rozpoznawalne oczy zachowane; brak ręcznego odbioru użytkownika, certyfikacji innych zdjęć i wektorowej brush QA. Prywatne snapshoty/geometria/obrazy ignorowane. Domyślny tryb aplikacji bez zmian.
- Kanoniczne biblioteki w `src/engine/contours`; benchmarki importują tę samą implementację. Offline bundle bez runtime loadera. Dopasowanie w mm, hybryda prostych/kubicznych krzywych, periodyczne pętle i zachowane narożniki. Publiczny walidator oraz baseline/final pełne i obowiązkowe; prywatne transakcje/cache/index nie omijają kontroli kolizji, embeddingu, otworów, powierzchni ani numerów. Referencyjne tryby pełnych kopii, linear/all i bez lokalnych cache pozostają w regresjach.
- Testowa opcja „Adaptacyjne krzywe” oraz przycisk na bieżącym obrazie: jeden anulowalny Worker po finalnym przygotowaniu pól, dokładnie wspólne kubiczne ścieżki w podglądzie/SVG/PNG. Cache zależy od geometrii, numerów, skali, tolerancji, pędzla i ochrony; nie jest zapisywany/importowany z projektu. Zmiana danych podczas obliczeń odrzuca wynik. Ręczna ochrona w tym trybie zamraża raw przed RDP/rounding. Mały rdzeń nie zamraża automatycznie całej granicy, jeżeli obwiednia zamrożonego numeru mieści dysk pędzla z zapasem precyzji walidatora; bez takiego dowodu pozostaje poprzednia blokada. Pełny baseline/trial/final musi zachować tę samą obwiednię. To gwarancja rdzenia przy numerze, nie wektorowa dostępność ogonów/szyjek. Nieudany fit/retry zachowuje baseline zamiast publikować rawFallback schodki. Default strong/0,4 mm bez zmian; testowy zakres (0;0,6] mm, zero daje baseline.
- 240 unit PASS; adaptive-browser sprawdza rzeczywisty offline Blob Worker, identyczną geometrię Canvas/SVG, otwory, numery podstawowe/powtórzone, cache/edycję, import niezaufanego cache, cold roundtrip, finalne prepareProduction, PNG i anulowanie. Smoothing-browser (10/16/20/40 px/cm), production-browser (1024/2000), paintability-worker i exports PASS. Fixture VM rf importuje rzeczywiste zależności aplikacji.
- `adaptive-app-full-results.json` (checkpoint 558951d): ten sam pełny frozen graf przeliczony przez Worker rzeczywistego HTML daje dokładnie geometrię niezależnie zwalidowanej kolejki: 6493 przyjęte/441 baseline, wejście bez zmian. 311156 ms browser wall; fit 93337, guard 197432, retry 12291, render 4914 ms. Czasy pojedynczej próby są silnie zmienne między uruchomieniami; wcześniejsza zgodność w b9e19f6 miała 117588 ms, nie jest to kontrolowane porównanie szybkości. Próba zgodności pomija dodatkowe blokady rdzeni aplikacji; te mają testy integracji. To czas konturów, nie całego generatora ani kontrolowany dowód przyspieszenia. Prywatne obrazy i snapshoty ignorowane; historyczne pomiary optymalizacji zachowane w JSON-ach.
- `contour-ring-results-512.json` / `-6934.json`: ten sam frozen graf, dopasowanie/retry poza czasem, rozgrzewka i dwa naprzemienne pomiary każdej metody. Leniwy indeks przedziałów Y nie zmienia dokładnych predykatów odległości/ray ani EPS. 512 granic: guard 17820→13083 ms (−26,6%); pełne 6934: 89514→56659 ms (−36,7%), próby 80961→48412 ms. Identyczne geometria, decyzje/rollback/retry i 324040 kontroli kolizji, pełny baseline/final w każdym przebiegu. Skanowane odcinki zawierania 2,757 mld→6,361 mln; krótkie obwody pozostają liniowe. Regresje: granice EPS, ukośne odcinki, długie obwody, 150 tys. punktów, numery i niezatruwalny wynik zapytania. Przyspieszenie dotyczy kontroli konturów, nie całego generatora.
- `contour-geometry-results-6934.json`: owned lookup mapy i cache bazowej geometrii zależny od precyzji, tylko wewnątrz zwalidowanej sesji. Pełny baseline/final pozostają świeże. Wszystkie 6922 kandydaty: identyczne końcowe krzywe, decyzje, retry i 324040 kontroli kolizji. Dwie naprzemienne pary po rozgrzewce: mediana guard 86870→79222 ms (−8,8%); pary 85081→70584 i 88660→87859 ms pokazują zmienność pomiaru. Regresje zmiany precyzji, niezaufanego baseline i pełnego entry/exit PASS. Build, 240 unit i aktualny adaptive-browser PASS; pełna zgodność Workera na zdjęciu pochodzi z checkpointu 558951d. Przyspieszenie dotyczy guard, nie całego generatora.
- `contour-core-results.json`: jeden świeżo wygenerowany portret 45×55 cm poziomo, standard 1024/30 kolorów/seed42, powtarzane numery, adaptacyjne 0,6 mm; ta sama zamrożona mapa, 1308 pól i 1460 numerów (152 dodatkowe), zero unresolved. Poprzednia ochrona rdzeni zamrażała 1041 granic wewnętrznych; obwiednie numerów zapewniają rdzeń 1 mm we wszystkich 380 wcześniej blokowanych polach. 824 wcześniej blokowane granice przyjęte, 2 wcześniejsze raw fallbacki pozostają baseline: 2188→3010 przyjętych, zero opublikowanych rawFallback segmentów. Pełny final i niezależna walidacja PASS, Worker rzeczywistego HTML dokładnie zgodny z końcowym grafem. Obejrzano jeden mały before/after z numerami 2/7: mniej schodków; część fallbacków numerów nadal widoczna. Generowanie baseline 66,57 s (build 53,32, preparation 11,43); nowy Worker konturów 134,26 s (fit 40,02, guard 83,62, retry 8,50, render 1,07). Więcej granic jest dopasowywanych; czasy pojedyncze, nie dowód przyspieszenia. Bez ręcznej ochrony w tej próbie; jej hard lock, niepowiększanie zbyt małej obwiedni, większy pędzel i nierozstrzygnięty numer mają regresje. Syntetyczny wąski pasek nadal bezpiecznie odrzuca fit, bez wymuszonej zmiany. Odbiór użytkownika nowej wersji pozostaje otwarty.
- Typografia: `glyph-ink.cjs` mierzy rzeczywisty nadruk renderera produkcyjnego, nie sam em-box getBBox. Regresja 12 cyfr/kątów, indykatorów, dwóch skal i pustego rastra PASS. Diagnostic viewport ograniczony do zmierzonego glifu z zapasem; clipping nadal odrzucany. Smoothing-browser PASS z wcześniejszego checkpointu, kod produkcyjny bez zmian; build odtwarza identyczny HTML.
- Powtarzanie numerów: oddzielne extraLabels po finalnym smoothingu, bez zmiany cm i podstawowych labels/QA. Dwie i trzy duże części, natywna/pomocnicza siatka, brak zastępowania unresolved, SVG/PNG i zapis ustawienia potwierdzone testami. lobe-labels-browser PASS; opcja wyłącza wyłącznie końcowy opcjonalny neck repair, nie inne naprawy blockerów.
- Cache kontroli mostków zależy od wersji wszystkich uczestniczących pól. Specjalizowany pomiar topologii jest zgodny z pełnym QA na testowanych skalach. topology-stage-summary.json/cacheOptimization: identyczne obrazy dogs-01 i portraits-01, zero braków numerów, portret ma wykrytą 1 twarz/9,15% detali. Etap budżetu: 2870→2048 ms i 2672→1929 ms; pojedyncze sekwencyjne pomiary. Guard pozostaje eksperymentalny, domyślnie wyłączony.
- Opcjonalny traceTopology raportuje siedem etapów rdzenia i osobno koszt pomiaru; nie zmienia palety/mapy, nie wykonuje dodatkowych skanów przy zwykłym generowaniu. 146 unit, neck-repair-browser i paintability-worker PASS. Eksperymentalny preventNarrowBridges odrzuca cienki mostek w redukcji budżetu, przepuszcza szerokie połączenie.
- Naprawa narrow-neck: rozdzielenie korytarza daje dwa ponumerowane pola tej samej farby (20/40 px/cm); ciasny budżet pól lub niższa strata źródła może wybrać poszerzenie. 146 unit PASS, nowy neck-repair-browser (Worker, finalne mocne kontury, powtórna walidacja), production-browser (1024/2000), paintability-worker i exports PASS. Bieżąca zmiana potwierdzona unit + neck-repair-browser + paintability-worker; szerokie production-browser/exports pochodzą z poprzedniego checkpointu. Nowe regresje sprawdzają trzy rdzenie/krótki odstęp i odrzucenie niepoprawnego podziału przed pełną walidacją.
- 146 testów jednostkowych: singleton/hard microfield, manual locks (także pośrednie połączenia), aktualny graph po merge, source-loss, eye/catchlight, numery obrócone/otwory, współdzielone kontury. Testy nie dowodzą jakości wszystkich zdjęć.
- Testy przeglądarki/produkcji, Workera i eksportu obejmują zapis projektu, anulowanie, profile 1024/2000, glify oraz blokadę eksportu. Build odtwarza śledzony HTML.
- Domyślny budżet auto zależy od powierzchni, uśrednionej struktury i wykrytych cech; własny 1–10000. Konflikt jest jawny, zachowuje podgląd/zapis i blokuje eksport. Starsze zapisane mapy bez budżetu nie są automatycznie redukowane.
- `benchmark/field-budget-summary.json`: dwa końcowe porównania spełniają limit i mają zero braków numerów. To wstępna kalibracja; pojedyncze czasy before/after nie dowodzą kontrolowanego przyspieszenia.

## Open P0
Brak potwierdzonego P0 w ograniczonym przeglądzie zmian od audytu architektury. Nie jest to certyfikacja wszystkich wejść ani pełny ponowny audyt.

## Open P1
- **PARTIALLY VERIFIED — typografia SVG:** cztery rozbieżności getBBox w Edge to fałszywy alarm względem zmierzonego nadruku i marginesu. Różne fonty/odbiorcy SVG, rzeczywiście obrócony raster i pełny zestaw cyfr nadal wymagają szerszej regresji; nie traktować samego getBBox jako ground truth.
- **PARTIALLY FIXED — adaptacyjne wspólne kontury:** zintegrowane jako opcja testowa, wspólne krzywe podglądu/eksportu, fizyczny błąd, manual raw lock, pełna walidacja i fallback. Otwarte: szerszy odbiór wizualny, wektorowa dostępność pędzla, decyzja o default. Największy zmierzony koszt to kontrola geometrii; optymalizować przy dokładnej zgodności wyników, bez osłabiania QA.
- **NOT VERIFIED — powtarzanie numerów:** po etapie konturów ocenić na rzeczywistym szablonie czy duże części połączonych pól mają czytelne powtórzenia bez nadmiaru i kolizji. Syntetyczne 2/3 części, eksport i zapis są sprawdzone; odbiór wizualny pozostaje otwarty. Zachować podstawowe QA i ostrzeżenia korytarzy.
- **PARTIALLY FIXED — bottleneck:** `quality` wykrywa oddzielne duże rdzenie mieszczące referencyjny pędzel, a `diagnose` raportuje `narrowNeck` jako warning. Krótkie przewężenia są pomijane przez ograniczone łączenie geodezyjne. Próbne parametry: rdzeń ≥max(6,45 mm², 4×brush²), krótki odstęp ≤2×brush; nie są minimum pola ani fizycznym standardem. Naprawa testuje poszerzenie i oddanie korytarza sąsiadowi, sprawdzając źródło, budżet, donory, numery i końcową geometrię. Limit 8 kandydatów na wywołanie i 8 akceptowanych operacji; pola pri≥3 pomijane konserwatywnie. Klasyfikacja pędzla nadal rastrowa. `benchmark/neck-repair-summary.json`: dogs-01, 1611 pól, zero braków numerów, jedna korekta 7 pikseli mapy, 193 ostrzeżenia nadal obecne; po optymalizacji etap naprawy 10,16→4,66 s, pełne walidacje 8→1. Wyrenderowany raster identyczny. Całość z naprawą 55,42→41,53 s w osobnych przebiegach; nie jest to kontrolowany benchmark czasu. Wynik nie dowodzi szerokiej skuteczności. Kolejka nadal ogranicza pierwsze 8 ID i może powtarzać tanie odrzucenia. Wybór korytarza grupuje krótkie odstępy jak diagnostyka; zgodność przy pomocniczym próbkowaniu nadal wymaga osobnej regresji.
- **PARTIALLY FIXED — wspólny cel regionów** (audyt A/C/D/G/H/K/L/O): konsolidacja i local repair korzystają z evaluatora; bazowy reducer/refine/noise i nowy `reduce(...budgetOnly)` mają osobne polityki. Budżet mierzy dodatnią stratę źródła i granicę, lecz nie wywołuje wspólnego evaluatora ani lokalnej kontroli catchlight. Brak regresji potwierdzającej równoważną ochronę we wszystkich mutatorach. Progi 12/24, 3/8, 20%, 0,8 oraz gęstość auto 60 są heurystyczne; budżety poszczególnych etapów nie są jednym globalnym limitem straty.
- **STILL OPEN — semantyka** (B/Q/Y): confidence nie przechodzi jako osobny koszt instancji; `featureInstances` jest heurystyką. `semanticWarnings` odświeżane po build/consolidation, nie po wszystkich finalnych mutacjach w `prepareProduction`. Brak końcowego dowodu zachowania każdej cechy.
- **PARTIALLY FIXED / NOT VERIFIED — QA ↔ SVG** (J/X/Z): numery sprawdzane na końcowych poligonach i po smoothingu; brush QA nadal mierzy raster, nie przesunięte ścieżki SVG. `unionQuality` ma estymację dla dużego odbiorcy, pełne `validateBatch` sprawdza akceptowane partie. Brak kompletnego testu wpływu estymacji na odrzucanie poprawnych kandydatów i typografii we wszystkich odbiorcach SVG.
- **NOT VERIFIED — kalibracja:** zero unresolved nie oznacza gwarancji dla każdego obrazu; fizyczny druk/pędzel, końcowa jakość oczu oraz niezależność całego pipeline od rastra wymagają szerszego potwierdzenia. Rezerwacje semantyczne i ranking rekomendacji nie mają pełnej walidacji percepcyjnej.

- **NOT VERIFIED — wczesna prewencja:** topology-stage-summary.json, dogs-01: 91 narrow-neck po quantization →145 reduce →171 refine →163 cleanup →195 budget →193 final. To zmiany netto, nie identyfikacja pochodzenia każdego pola. Eksperymentalny preventNarrowBridges daje 185 final, 1634 pól przy limicie 1650, zero braków numerów, ΔE 10,5419→10,5388, 0,95% zmienionych pikseli renderu. Całość z pomiarem 44,06→47,81 s (narzut trace 3,48/3,59 s). 545 kontroli, 142 odrzucenia, 575 pominięć; próba bez wykrytych cech semantycznych. Wariant pozostaje domyślnie wyłączony, brak podstaw do wdrożenia powszechnego.

## P2 / later
Kontrolowane pomiary wydajności/RAM; kalibracja rekomendacji na finalnym wyniku. GPU, redesign i automatyzacje poza bieżącym zakresem. Opcjonalny `regionAwareReduction` pozostaje domyślnie wyłączony.

## Important invariants
- Kontrakt adaptacyjnego smoothingu: cm/paleta/sąsiedztwo/otwory bez zmian; junctions nieruchome. Ręczna ochrona zamraża jawny snapshot zaakceptowanego konturu, a przy wejściu wyłącznie rastrowym — surową granicę przed RDP/rounding. Tryb adaptacyjny spełnia tę gwarancję; starsze tryby nadal blokują averaging, lecz nie zawsze RDP/rounding. Próbny budżet porównawczy błędu to 0,4 mm (nie uniwersalny standard); odległość dwukierunkowa musi zmieścić się wraz z błędem pomiaru. Wynik niepewny wymaga dokładniejszego pomiaru lub lokalnego fallbacku. Kontrolować signed area i symmetric difference; budżet deformacji ustalać jawnie dla testowanego detalu, bez uznawania zerowego bilansu za brak zmiany. Brak przecięć, utraty cechy lub wcześniej czytelnego numeru; zachować minimum fontu/margines i sprawdzić finalną geometrię SVG. Miary testowe polilinii nie są walidatorem krzywych, topologii ani dostępności pędzla. Włączenie nowego trybu wymaga tych kontroli i małego odbioru wizualnego.
- Przewężenie nie oznacza obowiązku rozcięcia pola. Testowe powtarzanie numerów zachowuje połączenie; dodatkowe numery nie podnoszą sztucznie label coverage i nie kasują ostrzeżeń pędzla. Brak miejsca na dodatkowy numer oznacza jego pominięcie, nie zmniejszenie minimalnego fontu.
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
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node tests/exports.cjs
node tests/field-budget-browser.cjs
node tests/smoothing-browser.cjs
node tests/adaptive-browser.cjs
node benchmark/contour-core-probe.cjs <private-capture.json> <private-before-contours.json> <private-after-contours.json>
node benchmark/adaptive-app-probe.cjs <private-full-snapshot.json>
node tests/number-indicator-browser.cjs
node benchmark/contour-baseline.cjs
node benchmark/contour-index-probe.cjs
node benchmark/contour-focused-probe.cjs <private-captured-graph.json>
node benchmark/contour-focused-probe.cjs <private-captured-graph.json> --copy
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json>
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --index
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --index --count=128 --runs=2
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --index --count=512 --runs=2
node benchmark/contour-local-profile.cjs <private-full-snapshot.json>
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --structure --count=128 --runs=2
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --structure --count=512 --runs=2
node benchmark/contour-local-profile.cjs <private-full-snapshot.json> --structure --count=512
node benchmark/contour-seam-probe.cjs <private-full-snapshot.json> --ring --count=6934 --runs=2
node benchmark/real-contour-probe.cjs <private-full-snapshot.json> 0 0 96 --snapshot --full --details --all --retry --inspect-joins --tag=full-queue --summary
node benchmark/contour-full-queue-check.cjs <private-full-snapshot.json>
node tests/glyph-ink-browser.cjs
node benchmark/label-envelope-probe.cjs
node benchmark/engine-contour-probe.cjs
node benchmark/real-contour-probe.cjs <private-snapshot.json> --snapshot --full --details --retry --summary
node benchmark/real-contour-probe.cjs <private-snapshot.json> --snapshot --full --details --all --fit-only --summary
node benchmark/adaptive-contour-probe.cjs
node benchmark/region-topology-probe.cjs
```
Regresje obejmują narrow-neck przy 20/40/60 px/cm, pomocniczą siatkę, szerokie/krótkie połączenie, mały boczny płat i alternatywną szeroką drogę; QA nie zmienia mapy ani ręcznej ochrony. Terminal tail, long thin strip, skalowanie ogona, singleton, hard microfield, unresolved i eye mają testy. Luki: ukośne/rozgałęzione szyjki na zdjęciach, ogony wielopikselowe, wszystkie cyfry/kąty/fonty eksportu i wektorowa dostępność pędzla.

## Next single task
**P1: dopracować granice pozostawione przez label fallback w adaptacyjnym trybie.** Po odbiorze bieżącej poprawki sprawdzić na tej samej mapie lokalny fit omijający zamrożoną obwiednię numeru; przykładowe przyczyny labelOutside/labelBoundary w contour-core-results.json. Zachować font/margines, manual i dokładnie wspólne granice, bez zmiany segmentacji/defaultu. Ukończenie: mniej schodków w tych fallbackach, zero utrat numerów, pełne geometry QA i mały odbiór wizualny.
