## Smoothing: pierwszy ograniczony etap

Branch shared-contour-smoothing. Opcjonalne łagodne wygładzanie wspólnych granic, domyślnie dotychczasowy kontur. Ręczne blokady/ważne detale i lokalne fallback dla numerów;97unit oraz testy przeglądarkowe przeszły. Jeden pomiar Picarta22:0braków przed/po,0zmienionych pikseli. Szczegóły i ograniczenia benchmark/SMOOTHING.md. Akceptacja wizualna, silniejsze wygładzanie i dokładna vector-brush QA pozostają otwarte. Nie jest to zamknięcie pełnego audytu.

## Picarta22: końcowa korekta kształtu

Po wyczerpaniu bezpiecznych scaleń generator próbuje ograniczonej korekty miejsca na numer z pełnym QA. Dwa warianty Picarta22:4→0 i5→0blockerów,20/23zmienione piksele, bez zmiany liczby pól. Pełne generowanie również bez braków. Użytkownik zaakceptował wygląd.93unit i testy produkcyjne/Worker/eksportu PASS. Pełny audyt nadal otwarty, smoothing niewykonany. Szczegóły HANDOFF i benchmark/picarta22-summary.json.

## Uproszczenie wyboru trybu

Usunięto widoczny przełącznik historyczny/lokalny. Pełna QA jest wspólna także dla starych projektów. Próg6.45mm² opisany jako ostrzeżenie, cel pól/dm² ukryty, pędzel1mm bez zmian. Ukryte pola kompatybilności pozostają; legacy flag nie wpływa na QA. Smoothing nadal nie wykonany.

## Aktualizacja po d961c5f: refleksy oczu bez brakujących numerów

Użytkownik odrzucił utratę refleksów. Dodano wąską heurystykę ich zachowania i ograniczoną korektę kształtu z pełnym QA; szczegóły benchmark/EYE-HIGHLIGHTS.md. Usta nadal upraszczane. Frozen-map4→0braków, obydwa refleksy zachowane (92pxłącznie z ustami); pełne generowanie również0braków/2608pól.91unit i testy browser/worker/exports przeszły. Wizualna akceptacja większych refleksów pozostaje otwarta. Smoothing jeszcze nie wykonany.

## Aktualizacja po9f353d4: source-relative fidelity gate

benchmark/SOURCE-FIDELITY.md opisuje odrzucane przez odległość palety scalenia, mimo małej zmiany względem zdjęcia. Gate z sourceRGB ocenia dodatnie pogorszenie regionu (RMS24/64 oraz peak64); legacy bezRGB zachowany. Manual i geometry/feature validation nadal obowiązują. Frozen-map repair usuwa4/4 braki zmieniając106px; pełne generowanie user-65 również0braków,0hard/singleton/whole-field blockers. KosztΔE nieznacznie rośnie. Małe refleksy oczu znikają: akceptacja wizualna użytkownika nadal potrzebna.86unit orazproduction/worker/exports PASS. Smoothing nie wykonany. Nie jest to certyfikacja wszystkich zdjęć.

## Aktualizacja po686df5f: source-aware objective i early consolidation

Opis: benchmark/REGION-CONSOLIDATION.md. Normalny build konsoliduje regiony z realnym pomiarem numerów przed final repair, dopuszcza bezpieczne sekwencje scaleń i korzysta ze wspólnego evaluator/budżetu. Przygotowane źródłowe RGB jest zachowane w wynikach i projektach, aby mierzyć rzeczywistą utratę krawędzi i koloru.82 unit oraz production/exports/worker PASS. Mały final A/B:4 braki numerów przed i po; w nowej wersji458 scaleń wykonano wcześniej. Nie jest to produkcyjna akceptacja wyglądu ani rozwiązanie wszystkich wad architektury. Ręczna ocena i pozostałe4 blockery nadal otwarte.

## Aktualizacja po 0995046: spójny stan reducera i initial numbering

Naprawiono ownership, bbox i nieaktualny radius po union w bazowym reducerze. Dodano początkową propozycję numeracji sprawdzaną na realnych glyphach: wymagany spadek unresolved bez utraty wcześniej czytelnych pól, bez renumeracji zapisanych projektów.75 unit PASS. Szczegóły i pomiary: benchmark/REGION-STATE.md. To jeszcze nie jest docelowa early label-aware consolidation ani pełny wspólny region objective; generator nadal nie jest uznany za gotowy produkcyjnie.

## Aktualny kierunek: audyt architektury i prawdziwe label QA (2026-10-08)

Nadrzędny raport: [benchmark/DESIGN-AUDIT-PBN.md](benchmark/DESIGN-AUDIT-PBN.md). Audyt obejmuje pipeline wejście→SVG, potwierdzone mechanizmy, hipotezy, reprodukcje i kolejność zależności. Otwarte pomiary i naprawy są jawnie wymienione; nie jest to deklaracja ukończenia audytu/produktu.

Pierwszy wdrożony krok: szersze wyszukiwanie miejsca na numer i kąty ukośne bez zmiany pól. Na zamrożonej historycznej mapie zdjęcia użytkownika306→210 braków,0 zmienionych pikseli. To1830 pól, a nie dokładne1904 ze zrzutu. Dotychczasowa numeracja została zachowana.70 unit PASS; exports/production-browser/paintability-worker PASS. Pędzel1mm, font4.5pt, margines0.15mm bez zmian.

Nadal do zrobienia: spójny region graph (stale radius/id), source-edge cost, label-aware consolidation u źródła, confidence i feature-level semantics oraz finalne porównania. Wcześniejsze lokalne zmiany unified repair zachowano. Nie nazywać obrazu produkcyjnym, dopóki unresolved/real blockers nie wynoszą0.

## Aktualny kierunek: lokalna naprawa (2026-10-07)

Nowe instrukcje zastępują wcześniejszy globalny budżet Physical. UI/CLI zachowują dobry baseline, a potem lokalnie naprawiają problemy. Szczegóły, progi, ograniczenia i reprodukcja: [benchmark/LOCAL-REPAIR.md](benchmark/LOCAL-REPAIR.md). Stary globalny reducer pozostaje tylko do porównań. Nie wykonywać smoothingu przed rozwiązaniem jakości segmentacji. Nie deklarować produkcyjności przy konfliktach.

Zachowano i rozszerzono pomocniczą siatkę pędzla. Nowy moduł: src/engine/paintability.js. Raporty i prywatna galeria: benchmark/outputs/local-repair (ignorowane). Pełna walidacja końcowego etapu i podsumowanie wyników są wykonywane w bieżącej sesji; wcześniejsze liczby poniżej dotyczą historycznych checkpointów.
# Stan realizacji audytu

**Pomocniczy pomiar pędzla (po0b7c7dc):** przy niskiej gęstości roboczej dodano ograniczoną pamięciowo siatkę pomiarową tych samych pól. Niewystarczająca ocena pozostaje unknown i blokuje fizyczny eksport.36 testów jednostkowych obejmuje równoważny ogon na1×/2× oraz zgodność lokalnych metryk po merge. Smoothing i pełny benchmark obecnego rdzenia nadal NIE są gotowe; stare liczby benchmarku pozostają historyczne.

**Kontynuacja po aaf202f (2026-10-06):** tryb fizyczny ma reducer wybierający i oceniający scalenia na podstawie geometrii i dostępności pędzla, z aktualizacją lokalnych pomiarów po zmianach. Automatyczne jednorodne klasy semantyczne dopuszczają bezpieczne wewnętrzne scalenia; ręczna ochrona pozostaje twarda.35 testów jednostkowych oraz build/browser/exports/production-browser przeszły. OriginalCM jest zachowywane w projekcie i wariantach. Pozostają problemy niskiej rozdzielczości pędzla, mieszanych masek, czasu działania (kontrolne2000:112s), smoothing i pełna walidacja. Starsze opisy braku geometry-aware reducera poniżej są historyczne.

**Paintability Budget — częściowo wdrożony:** fizyczna powierzchnia mm², budżet pól/dm² z jawnym limitem, metryki dostępności pędzla per pole i opcjonalny tryb UI. 29 testów jednostkowych, build oraz testy browser/production-browser/exports przeszły. Nowy koszt scalania wykorzystujący pełną geometrię, smoothing i pełna walidacja fotograficzna nadal wymagają pracy. Bieżące instrukcje: końcowe etapy w `HANDOFF.md`.

**Wymaganie przed zakończeniem `paintability-budget`:**
automatyczna ochrona semantyczna nie może działać jak bezwarunkowy hard lock prowadzący do niemalowalnych mikropól, cienkich fragmentów lub nierozwiązanych numerów. Manualna ochrona użytkownika pozostaje twarda, natomiast automatyczna semantyka ma chronić strukturę detalu i jego ważne granice, jednocześnie dopuszczając paintability-aware simplification wewnątrz chronionego obszaru. Ten punkt należy zrealizować razem z geometry-aware reducerem przed smoothingiem i końcowym benchmarkiem.

**Aktualizacja 2026-10-06:** bieżąca gałąź `paintability-budget`, instrukcja przejęcia w `HANDOFF.md`. Atlas i krzyżyki zostały wycofane zgodnie z nowym wymaganiem. Eksport wymaga numeru w każdym polu i miejsca na ustawiony pędzel. Nowy etap dopasowania nie rozwiązuje jeszcze automatycznie wszystkich trudnych portretów; wyniki w `benchmark/READABILITY.md`. Poniższa tabela opisuje historyczny zakres implementacji; wzmianki o atlasie nie dotyczą bieżącego interfejsu.

Stan na 2026-10-05, gałąź `engine-v2`. Główną paletą jest Picarta (117 unikalnych kolorów). Historyczne porównanie 240 publicznych + 48 lokalnych przebiegów i 80 prób ze zbliżonym limitem pól nie odtwarzało później podanych ustawień pracy użytkowniczki. Nową bazę 18 wejść / 17 wyników i profile produkcyjne opisuje `benchmark/PRODUCTION.md`. „Wdrożone” oznacza dostępny kod i wskazane testy, nie automatyczne zaliczenie wszystkich jakościowych kryteriów audytu. Wersja pozostaje rozwojowa.

Wprowadzono profile 1024/16 i 2000/13, limit 30 kolorów i 100 000 pól, redukcję od najmniejszych, ochronę rozpoznanych brwi na poziomie ważnych cech oraz wykrywanie jednolicie ciemnej brwi przez kontrast z otoczeniem. Tryb pikselowy nie usuwa pól ze względu na szerokość pędzla lub brak miejsca na numer i nie czyści wstępnie cienkich pasków. W atlasie kontury są współdzielone; dla próbki eksportowej HTML zmalał z 437 272 736 do 71 844 627 bajtów. PDF nadal pozostaje duży. Testy powtarzalności obejmują przełączenie profili i odświeżenie strony.

## Naprawy B01–B08

Wdrożono niezależne granice X/Y próbkowania zwierząt; klucze cache z pełnymi wartościami palety, kadru i wersją tła; wykluczanie kolorów także w trybie swobodnym; numery dopasowywane do geometrii; dokładne wymiary i DPI eksportu PNG; stabilne numery farb; snapshot ustawień, blokadę współbieżnych zmian i anulowanie. Testy jednostkowe, przeglądarkowe oraz eksportu obejmują te ścieżki. `audit/probes.cjs` odtwarza historyczne błędy w zamrożonym V1, a nie w aktualnej aplikacji.

## Rozbudowa E01–E18

| Punkt | Dostępna implementacja | Pozostałe kryterium / ograniczenie |
|---|---|---|
| E01 | Zamrożony V1, 40 publicznych zdjęć z licencjami, importer dodatkowych referencji, 480+96 przebiegów | Ślepa ocena ludzi i wydruk fizyczny jeszcze niewykonane |
| E02 | Moduły JS, deterministyczny build jednego HTML, CI | Przetestowano Edge; CI skonfigurowane dla Chromium |
| E03 | Graf sąsiedztwa, długość kontaktów, obwody, mapy komponentów i aktualizacja po scaleniu | Testy obejmują liczne wyspy ze wspólnym sąsiadem |
| E04 | Jedna kanoniczna granica współdzielona przez dwa pola i oddzielne rysowanie linii | Losowe siatki, otwory i węzły sprawdzane testami |
| E05 | RDP z tolerancją mm, ograniczeniem przesunięcia, ochroną węzłów i ważnych granic | Porównano ograniczone warianty RDP/Haar/Visvalingam na 40 obrazach; RDP zachowuje najmniej punktów. Test gęstych węzłów sprawdza przecięcia; pełny dowód topologii dla dowolnego obrazu nie jest deklarowany. |
| E06 | Redukcja grafowa: kolor, kontakt, zwartość, obszar fizyczny, promień, semantyka, ochrona ręczna | Cele ilościowe malowalności wymagają dalszej walidacji |
| E07 | Osobne czyszczenie pasków z ochroną semantyki i maski użytkownika | Nie gwarantuje poprawności każdej łodygi, litery i ramki okularów |
| E08 | Próbkowanie warstwowe i rezerwacje rzeczywistych kolorów detali w limicie palety | Jakość zależy od poprawności detektora; można ręcznie chronić detal |
| E09 | Ważone K-means++, próg zbieżności, limit iteracji, LAB→RGB, deterministyczność | Średni błąd koloru niższy w badanym korpusie, nie na każdym możliwym zdjęciu |
| E10 | Stała paleta z lokalnymi zamianami i blokadą rezerwacji | To optymalizacja lokalna, nie gwarantowane globalne optimum |
| E11 | Rzeczywisty pomiar tekstu po geometrii, kontrola otworów, ręczne położenie, atlas odnośników | W trudnych portretach wiele numerów pozostaje w atlasie |
| E12 | Parametry mm, powierzchnie, koło wpisane, raport etykiet; przybliżona dostępność pędzla i kontrola rozdzielczości | Kalibracja względem rzeczywistego malowania oraz niezależność od rastra wymagają dalszych pomiarów |
| E13 | Worker, etapy postępu, anulowanie, cache jednej ramki/LAB, kompresja wariantów, kafle PNG | Geometria/podgląd nadal na głównym wątku; brak uczciwego porównania szczytowego RAM silników |
| E14 | Projekty z obrazami, kadrem, paletami, mapami i historią; undo/redo; walidacja historii przed zmianą stanu | Limit projektu 250 MB, historia 20 zmian; bardzo duże projekty zużywają dużo RAM |
| E15 | Wspólna geometria podglądu/SVG/PNG, pHYs, A4/A3, legenda, skala, atlas | Test programowy wymiarów i PDF przeszedł; fizyczny pomiar druku pozostaje otwarty |
| E16 | Brwi/zęby z obrazu, walidacja oka, poprawki okularów/zwierząt, odrzucanie duplikatów twarzy | Małe/zasłonięte oczy i sierść nadal mogą wymagać ręcznej korekty; nie uznajemy tego punktu za jakościowo zamknięty |
| E17 | Scalenie/podział, ochrona, przesunięcie numeru, globalna farba, undo/redo | Podział działa prostą linią; ochrona jest okrągłym stemplem, nie edytorem dowolnych krzywych |
| E18 | Nazwy/kody farb, import/eksport JSON, CLI i batch wspólnego rdzenia | Tryb `browser-cli` uruchamia pełny przepływ UI; test porównuje wszystkie piksele i etykiety. Szybki CLI rdzenia nadal ma uproszczone przygotowanie obrazu. |

## Wycofany kod

Zastąpiono stary reducer i niezależne generowanie konturów nową implementacją. Usunięto nieużywany provider ChatGPT i jednorazowy bootstrap. Zachowano używane funkcje detekcji, rekomendacji oraz ręcznego przepływu AI. Oryginalny V1 jest dostępny jako punkt odniesienia.

## Granice tej wersji

- Obraz roboczy transformacji jest ograniczony do 4096 px na dłuższym boku; pełny oryginał pozostaje w projekcie. Eksport konturów jest niezależny od tego limitu.
- Automatyczna detekcja jest pomocą, nie gwarancją anatomicznej poprawności. Program sygnalizuje brak pewnej pary oczu; nie powinien dopisywać sztucznych źrenic.
- Ochrona ważnych cech może pozostawić więcej pól niż żądany limit. Konflikt jest raportowany zamiast bezwarunkowego usuwania detalu.
- Wyniki potwierdzają poprawę średniego koloru i wiele napraw funkcjonalnych. **Nie oznaczają zakończenia całego audytu ani udowodnienia przewagi we wszystkich zastosowaniach.**
