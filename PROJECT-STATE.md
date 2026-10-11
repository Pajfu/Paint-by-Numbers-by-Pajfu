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
- Zweryfikowany kod produkcyjny: `8c23a12`; zweryfikowany kod prototypu/indeksu: `0062629`; bieżący checkpoint dotyczy pomiaru kolejek 128/512, bez zmiany algorytmu i silnika. Hashy prototypu szukaj w wynikach benchmarku.
- Aktualizacja: 2026-10-11. Zakres: pełny graf 2553 pól, kontrolowane porównanie 128/512 granic i profil kosztu nowej walidacji; prototyp poza aplikacją.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które da się pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Ochrona ważnej cechy nie wymaga zachowania każdej jej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → przygotowany raster i detekcja → ważona paleta/assignment LAB → connected components i bazowy reducer → korekta kolorów → semantic noise i microfield cleanup → automatyczny/własny budżet pól → numeracja, kontury i label QA → konsolidacja regionów → finalny microfield/local repair (w tym ograniczone korekty kształtu) → ograniczona naprawa narrow-neck → odświeżenie geometrii/etykiet/QA → bramka eksportu.

`rf` buduje wspólne kontury: RDP/tolerancja w mm, opcjonalne rounding, kontrola numerów i fallback. SVG/PNG używają tej geometrii; joins/caps są zaokrąglone. Smoothing granicy nie rozwiązuje topologii regionu. Szybkie rekomendacje pomijają pełną konsolidację; CLI rdzenia ma przybliżony pomiar tekstu i nie jest równoważny pełnemu UI.

## Verified working
- Izolowany prototyp w `benchmark/lib`: hybryda prostych/kubicznych krzywych w mm, fizyczny filtr prowadzący, zachowane narożniki, periodyczne pętle. Adapter produkcyjnego `rf()` zachowuje shared boundaries, otwory i zamrożone numery mierzone w przeglądarce. Manual/explicit locks twarde; nieobsługiwana geometria lub niepewność daje fallback. Eksperymentalne 0,6 mm nie zmienia produkcyjnego defaultu. Brak importu przez aplikację.
- Walidator: snapshot manual, nieruchome prawdziwe junctions, konserwatywne kolizje control hull, orientacja powierzchni krzywych, embedding węzłów/otworów, obwiednie numerów. Dopuszcza otwory stykające się tylko w certyfikowanych wspólnych junctions; zmiana relacji inside/outside odrzucana. Ruch izolowanej pętli nie może utworzyć overlapu: porównanie zawierania używa pierwotnej pozycji węzła w baseline. Dokładne polilinie nie otrzymują fikcyjnego błędu flatteningu. BVH bez limitu argumentów; regresja 150 tys. segmentów. Lokalne transakcje, retry i rollback bez aliasowania; pełny baseline/final obowiązkowe. Referencje: `transactionIndex:false`, `localSeams:false`, `incremental:false`, `focusPairs:false`, `distanceSearch:"linear"`, `pairSearch:"all"`, `candidateCopy:"full"`. 221 unit + build PASS w bieżącym checkpointcie; engine-contour-probe (16/40 px/cm) + glyph-ink-browser PASS z checkpointu `0062629`, ich kod bez zmian. Nie jest to wektorowa brush QA.
- Pełna zapisana mapa 1024×709 px: 2553 pól, 7126 granic, 141726 odcinków, 4738 węzłów. Baseline strong/0,4 mm i pozycje numerów odbudowane raz, potem zamrożone; wejściowy zapis nie zawierał geometrii/etykiet. 2539 czytelnych numerów, 14 unresolved już w baseline. `real-contour-results-full-final-0.6.json`: 12 wybranych pętli przyjętych, końcowy pełny graf PASS, mapa/paleta/numery bez zmian, zero nowych problemów nadruku. Alarm getBBox pola 368 sprawdzony rzeczywistym SVG przy 128/256 px/mm: nadruk z marginesem mieści się. Brak ręcznych blokad w tej próbce; ich gwarancja pochodzi z regresji. Jeden lokalny before/after obejrzany, bez galerii; nie dowodzi jakości wygładzenia wszystkich granic.
- Pełny fit-only: `real-contour-results-full-fit-0.6.json`, 6934 kwalifikujące się granice, 6922 kandydatów/12 fallbacków, samo dopasowanie 37765 ms, BEZ walidacji tych kandydatów. Prototyp nie jest gotowy do UI. Wcześniejsze próby/zdiagnozowane błędy są zachowane w JSON-ach; anomalny wall time `full-verified` nie stanowi porównania wydajności.
- Prywatna walidacja transakcyjna: lokalne kopie krawędzi/szwu, cache niezmienionych pól invalidowany tożsamością krawędzi i dwupoziomowy indeks granic/odcinków. Indeks budowany raz, refit tylko próbnej granicy, commit po wszystkich kontrolach; rejected/retry nie utrwalają próbnych boksów. Kanoniczna kolejność par identyczna z odbudowywanym BVH także po zmianie liczby odcinków. Publiczny validator oraz baseline/final pozostają niezależne i pełne. Regresje obejmują wcześniejsze akceptacje, rollback, nested holes, stale iteratory, EPS, manual, numery i 150 tys. odcinków.
- `contour-transaction-index-results-128.json` / `-512.json`: ten sam zamrożony pełny graf, dwa naprzemienne pomiary każdej metody po rozgrzewce, fit/retry poza czasem. 128 wybranych granic →117 kandydatów (93 przyjęte/24 odrzucone), mediana apply/guard 94899→21668 ms. 512 →500 kandydatów, w tym 122 pętle/378 otwartych granic (464/36), 306014→55402 ms (−81,9%). Same kontrole prób 298397→47799 ms; nowy baseline/final 3230/3860 ms, początkowy indeks 95 ms. Fit 22792 ms + retry 1691 ms mierzone osobno; koszt całej produkcji nie jest tym pomiarem. Geometria, wszystkie decyzje/retry/rollback oraz liczba dokładnych kontroli par identyczne; pełny końcowy graf PASS. Zamrożone obwiednie 2539 numerów bez zmian; 14 wcześniejszych unresolved pozostaje w baseline. Pozostałe granice nie zostały zwalidowane, brak nowego odbioru wizualnego całego obrazu. Brak ręcznych blokad w próbce — ich dowód pochodzi z regresji. Bez regeneracji obrazów/galerii, aplikacja bez zmian.
- `contour-transaction-profile-summary.json`: pojedynczy profil statystyczny nowej walidacji 117 kandydatów, nie kontrolowany czas. Około 17,03 s próbkowanego czasu kontroli prób; 9,09 s exclusive w `validateInternal`, 4,08 s inclusive w callbacku porównania wszystkich węzłów z baseline. Ten ostatni wykonuje zagnieżdżone `some` przy każdej próbie. Nadal skanowane są niezmienione krawędzie/odcinki. To dowód celu kolejnej optymalizacji, nie podstawa do pomijania kontroli. Starsze kontrolowane pomiary pozostają w `contour-seam-results.json`, `contour-transaction-index-results.json`, `contour-focused-results.json` i `contour-copy-results.json`; surowe profile/snapshoty prywatne i ignorowane.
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
- **STILL OPEN — PRIORYTET 1: adaptacyjne wspólne kontury w mm.** Uzgodniony kierunek: hybryda prostych i dopasowywanych krzywych na zaakceptowanej mapie regionów. `geometry`/`smoothLongChain` zachowują surowe wierzchołki; long ma dwa lokalne przebiegi po 9 punktów i limit 0,44 px na współrzędną. Audyt 140 wariantów wykazał zależność fizycznego efektu od rozdzielczości oraz brak monotonicznej poprawy medium→strong. Ręczne blokady wyłączają averaging, ale nie bazowe RDP/rounding; brush QA pozostaje rastrowe. Kolejność: kontrakt bezpieczeństwa i regresje → prototyp z błędem w mm → wspólna geometria eksportu/QA i lokalny fallback → małe A/B na zdjęciach z czasami → decyzja o ustawieniu domyślnym. Wymagane: nieruchome junctions/chronione granice, zachowane narożniki i detale, brak przecięć/zmiany topologii/regresji numerów, kontrola powierzchni różnicy kształtów. Bez zmian palety i cm. Nowy tryb początkowo testowy; docelowo domyślny dopiero po walidacji wizualnej i geometrycznej.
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
- Kontrakt przyszłego smoothingu: cm/paleta/sąsiedztwo/otwory bez zmian; junctions nieruchome. Ręczna ochrona zamraża jawny snapshot zaakceptowanego konturu, a przy wejściu wyłącznie rastrowym — surową granicę przed RDP/rounding. Istniejący silnik nie spełnia jeszcze tej drugiej gwarancji. Próbny budżet porównawczy błędu to 0,4 mm (nie uniwersalny standard); odległość dwukierunkowa musi zmieścić się wraz z błędem pomiaru. Wynik niepewny wymaga dokładniejszego pomiaru lub lokalnego fallbacku. Kontrolować signed area i symmetric difference; budżet deformacji ustalać jawnie dla testowanego detalu, bez uznawania zerowego bilansu za brak zmiany. Brak przecięć, utraty cechy lub wcześniej czytelnego numeru; zachować minimum fontu/margines i sprawdzić finalną geometrię SVG. Miary testowe polilinii nie są walidatorem krzywych, topologii ani dostępności pędzla. Włączenie nowego trybu wymaga tych kontroli i małego odbioru wizualnego.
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
**P1: ograniczyć powtarzaną kontrolę niezmienionej struktury w prywatnych transakcjach konturów.** `benchmark/lib/contour-graph.cjs:validateInternal/applyCandidates` nadal skanuje wszystkie odcinki i wyszukuje baseline krawędzi/węzłów przy każdej jedno-krawędziowej zmianie. Profil potwierdza znaczny koszt zagnieżdżonego porównania węzłów, a kolejka 512 nadal kosztuje 55,4 s guard +24,5 s fit/retry. Na podstawie profilu zastąpić powtarzane wyszukiwania indeksami i wykorzystać prywatnie zweryfikowaną strukturę, sprawdzając zmienioną granicę/szew, kolizje i dotknięte pola; publiczny validator i pełny baseline/final bez skrótów. Ukończenie: regresje mutacji/manual/rollback i wcześniejszych akceptacji, identyczne graf/decyzje/numery oraz pełny final dla tego samego kontrolowanego 128/512, zmierzone obniżenie kosztu bez fittingu w czasie. Prototyp pozostaje poza UI. Dopiero po rozsądnej wydajności osobny checkpoint wszystkich granic i mały odbiór wizualny przed integracją; obecne 512 nie certyfikuje całego zdjęcia.
