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
- Zweryfikowany kod produkcyjny: `8c23a12`; bieżący checkpoint: izolowany prototyp adaptacyjnych konturów i optymalizacja walidacji, bez zmiany silnika. Hashy prototypu szukaj w wynikach benchmarku.
- Aktualizacja: 2026-10-11. Zakres: pełny mały graf konturów, typografia SVG, przyrostowa walidacja i lokalne transakcje konturów; prototyp poza aplikacją.

## Product goal
Rozpoznawalny, wierny obraz z sensowną liczbą zwartych pól, które da się pomalować i oznaczyć czytelnym numerem na docelowym płótnie. Ochrona ważnej cechy nie wymaga zachowania każdej jej tonalnej wyspy. Brak krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → przygotowany raster i detekcja → ważona paleta/assignment LAB → connected components i bazowy reducer → korekta kolorów → semantic noise i microfield cleanup → automatyczny/własny budżet pól → numeracja, kontury i label QA → konsolidacja regionów → finalny microfield/local repair (w tym ograniczone korekty kształtu) → ograniczona naprawa narrow-neck → odświeżenie geometrii/etykiet/QA → bramka eksportu.

`rf` buduje wspólne kontury: RDP/tolerancja w mm, opcjonalne rounding, kontrola numerów i fallback. SVG/PNG używają tej geometrii; joins/caps są zaokrąglone. Smoothing granicy nie rozwiązuje topologii regionu. Szybkie rekomendacje pomijają pełną konsolidację; CLI rdzenia ma przybliżony pomiar tekstu i nie jest równoważny pełnemu UI.

## Verified working
- Izolowany prototyp adaptacyjnych konturów w `benchmark/lib`, bez importu przez aplikację: hybryda prostych/kubicznych krzywych w mm, fizyczny filtr prowadzący, ranking skrętów i kierunków końców. Otwarte narożniki z kontekstem min(6 mm, długość/4); pętle bez narożników periodycznie, ≥2 narożniki jako osobne fragmenty. Manual/explicit locks twarde, pojedynczy narożnik pętli daje fallback. Adapter rzeczywistego `rf()` zachowuje wspólne granice, otwory, mierzone obwiednie 4,5 pt z marginesem 0,15 mm. Nieobsługiwane wiele zewnętrznych pierścieni jest jawnie odrzucane. Tolerancja 0,6 mm eksperymentalna, produkcyjny default bez zmian.
- Wspólny walidator grafu: manual snapshot, nieruchome prawdziwe junctions, konserwatywne kolizje przez control hull, embedding otworów/węzłów, orientacja dokładnej powierzchni krzywych i zamrożone obwiednie numerów. BVH pyta tylko o zmienione fragmenty, zachowując dokładną kolejność par; bliskość punktu pomija wyłącznie odcinki poza rozszerzonym bbox, a możliwe kontakty mierzy dotychczasową metodą. Ścieżki referencyjne `focusPairs:false`, `distanceSearch:"linear"`, `pairSearch:"all"`, `candidateCopy:"full"` pozostają dostępne. Pełna walidacja baseline i final obowiązkowa. Retry opcjonalny: do dwóch dodatkowych fitów po konflikcie etykiety, tolerancja 2/3 i 1/3 początkowej, każda próba sprawdzana, odrzucenie cofa też szew. 200 unit + build + engine browser probe PASS w bieżącym checkpointcie; smoothing-browser + glyph-ink-browser PASS w poprzednim (ich kod bez zmian). Cykliczność, narożniki, błąd fizyczny, manual, kolizje, otwory, retry/rollback i kontakty przy epsilon mają regresje. Nie jest to wektorowa brush QA.
- Pełny realny wycinek oka 96×96 px: 111 pól, 98 czytelnych numerów, 13 unresolved już w baseline przycięcia. Wszystkie 269 kwalifikujących się granic: 248 przyjętych (6 po retry), 21 odrzuconych z zachowaniem poprzedniej geometrii, 320 prób. Pełna finalna geometria PASS, mapa i numery bez zmian. Obejrzany jeden before/after: płynniejsze obwody, zachowane źrenica i refleks; nadal lokalne narożniki, brak akceptacji całego zdjęcia. `real-contour-results-eye-all-0.6.json`: fit 508 ms, retry 125 ms, walidacja 12280 ms, dodatkowe full QA 959 ms, całkowita próba 17318 ms (snapshot/przeglądarka/diagnostyka także w całości). To pojedynczy pomiar małego wycinka, nie czas pełnego generatora. Koszt bezpieczeństwa nadal blokuje integrację na pełnych zdjęciach.
- `contour-focused-results.json`: ta sama zapisana geometria i 269 kandydatów, cztery przemienne pomiary każdego z trzech wariantów po rozgrzewce; fity/retry poza czasem walidacji. Mediany: wcześniejsza walidacja 12049 ms, same skupione zapytania 11592 ms, zapytania + bbox odległości 3361 ms (−72,1%). Pełny baseline i final w każdym przebiegu, 7397 dokładnych kontroli par i 834 kontroli pól we wszystkich wariantach; 540471→5582 zapytań BVH. Każdy graf/decyzja/rollback identyczny, 248/21 przyjętych/odrzuconych; nie wygenerowano nowego obrazu. Zapisane czasy wall/CPU oraz etapów: baseline około 50 ms, próby 1597 ms, final około 80 ms. Około 1,63 s pozostałego czasu przypada na obsługę prób poza walidacją, głównie pełne kopiowanie grafu. Nie jest to przyspieszenie całego generatora ani dowód wydajności pełnego zdjęcia.
- Lokalne transakcje `applyCandidates`: pełne odłączenie wejścia raz, potem nowa tablica krawędzi/zmieniona krawędź i opcjonalnie tablica węzłów/zmieniony szew; odrzucona próba niczego nie zapisuje. Segmenty kandydatów kopiowane, brak aliasowania wyniku z wejściem/retry, frozen inputs obsługiwane. `contour-copy-results.json`: ten sam graf/269 kandydatów, cztery przemienne pary po rozgrzewce, identyczne 248/21 decyzje i 7397/834 kontrole. Mediana full copy 3437 ms → local 1766 ms (−48,6%); kopiowanie prób 1662 →6,18 ms, pomiar samych prób walidacji około 1623 ms, pełny baseline/final około 50/79 ms. Fity poza czasem; nie jest to czas całego generatora. `contour-transaction.test.cjs` sprawdza retries, wcześniejszy sukces, odrzucony ruch szwu, manual i niezależność wejścia/wyniku. Brak nowych obrazów/galerii i zmian aplikacji.
- SVG: nowy alarm getBBox w polu 52 (cyfra 21) sprawdzony rzeczywistym rendererem produkcyjnym przy 128/256 px/mm, z layoutem tekstu w docelowej rozdzielczości. Nadruk mieści się w obwiedni Canvas i z 0,15 mm + 1 piksel luzu w polu przed/po. Nowy alarm em-boxu jest fałszywy w tej próbie; nie kasować go bez sprawdzenia nadruku. `glyph-ink.cjs` i `tests/glyph-ink-browser.cjs`: 12 przypadków cyfr/kątów, indykatory, zgodność dwóch skal, pusty raster odrzucany PASS. Nowy helper/runner: syntax/diff-check/build PASS; HTML identyczny. Pozostałe skalowe rozbieżności typografii i benchmarki historycznych kandydatów zachowane w JSON-ach, nie stanowią certyfikacji wszystkich fontów/odbiorców.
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
node tests/glyph-ink-browser.cjs
node benchmark/label-envelope-probe.cjs
node benchmark/engine-contour-probe.cjs
node benchmark/adaptive-contour-probe.cjs
node benchmark/region-topology-probe.cjs
```
Regresje obejmują narrow-neck przy 20/40/60 px/cm, pomocniczą siatkę, szerokie/krótkie połączenie, mały boczny płat i alternatywną szeroką drogę; QA nie zmienia mapy ani ręcznej ochrony. Terminal tail, long thin strip, skalowanie ogona, singleton, hard microfield, unresolved i eye mają testy. Luki: ukośne/rozgałęzione szyjki na zdjęciach, ogony wielopikselowe, wszystkie cyfry/kąty/fonty eksportu i wektorowa dostępność pędzla.

## Next single task
**P1: zweryfikować skalowalność prototypu na jednej pełnej zapisanej mapie regionów przed integracją UI.** Dotychczasowe 1766 ms dotyczą tylko 111 pól, nie kilku tysięcy pól całego zdjęcia. Wykorzystać zapisany wynik bez ponownej kwantyzacji; zmierzyć adapter, baseline QA, fit/retry, próby i final QA. Porównać wszystkie numery i ręczne blokady z baseline oraz końcowy SVG; wcześniejsze konflikty oddzielić od nowych. Ukończenie: zapis kosztów etapów i jawna decyzja o dopuszczalnym zakresie integracji/fallbacku na podstawie pełnego grafu. Nie zmieniać palety/mapy, nie generować dużej galerii, nie osłabiać walidatora.
