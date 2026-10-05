# Główny benchmark — Picarta, 2026-10-05

**Korekta interpretacji:** wyniki poniżej są historycznym eksperymentem przy 256 px, 20 kolorach, referencji w LAB i kolejności redukcji od największych pól. Nie odtwarzały rzeczywistych ustawień użytkowniczki, podanych później: RGB, limit 30 kolorów, 1024/16 (czasem 14) lub 2000/13, najmniejsze pola najpierw, limit 100 000. Nowe porównania opisano w `PRODUCTION.md`; nie należy przenosić historycznych procentów przewagi na nowy profil aplikacji.

Podstawą oceny jest teraz rzeczywista lista użytkownika: **117 unikalnych RGB z 118 wpisów**. Identyczny zestaw przekazano do V1, V2 i referencji. 40 zdjęć × 2 seedy × 3 silniki = **240 przebiegów**. Dodatkowo 8 lokalnych referencji daje **48 przebiegów**. Brak błędów i **zero pikseli poza paletą** we wszystkich porównywanych wynikach.

| Silnik | Średni ΔE76 ↓ | Średnia liczba pól | Pola bez mieszczącego się numeru ↓ |
|---|---:|---:|---:|
| v1 | 10,6351 | 123,5125 | 1,4250 |
| v2 | 10,0668 | 151,5500 | 0,4250 |
| reference | 11,4248 | 105,7625 | 0,0375 |

V2: **5,34% mniejszy błąd koloru niż V1 i 11,89% niż referencja**, przy większej liczbie pól. Referencja w ustawieniu podstawowym ma mniej problemów z numerami. Nie ukrywamy tego kosztu większej szczegółowości.

## Porównanie przy podobnej liczbie pól

W dodatkowych **80 przebiegach V2** limit pól był równy liczbie pól uzyskanej przez referencję na danym obrazie i seedzie. Średnio V2: **100,95 pola**, referencja: **105,7625**. ΔE76 V2: **10,4027**, referencja: **11,4248**, czyli **8,95% poprawy**. Pola bez numeru: V2 **0,025**, referencja **0,0375** na obraz (łącznie 2 vs 3). Surowe dane: `picarta-matched-fields.json`; powtórzenie: `node benchmark/matched-fields.cjs`.

To osobny eksperyment z limitem wyznaczonym przez wynik referencji, nie domyślne ustawienie aplikacji. Wynik sugeruje poprawę także przy zbliżonej liczbie pól; nie zastępuje ślepej oceny obrazu i fizycznego malowania.

## Co zmieniono pod Picartę

- Główna paleta aplikacji i CLI pochodzi z `palettes/picarta.json`. RGB nie są przeliczane ani rozjaśniane. Identyczne powtórzenie ma jeden identyfikator farby i zapis obu źródłowych wierszy.
- Lokalne zamiany palety liczą odległość do pozostałych centrów raz na pozycję, zamiast ponownie dla każdego kandydata. W trzech kontrolnych obrazach 128×128 palety i wszystkie piksele były identyczne jak przed optymalizacją; dobór spadł z około 3 sekund do 0,10–0,14 s. To pomiar tego etapu na trzech zdjęciach, nie całej aplikacji ani konkurenta. Kod: `compare-picarta-optimization.cjs`, dane: `picarta-optimization.json`.
- Po scaleniu pola kolor jest ponownie oceniany względem źródła. Zmiana jest przyjmowana tylko przy zmniejszeniu średniego ΔE, bez dodawania farb. Detale semantyczne i ręcznie chronione pola oraz ich ważne granice pozostają chronione. Eksperyment `evaluate-refinement.cjs` objął wszystkie 40 publicznych i 8 lokalnych zdjęć.
- Globalna ręczna zmiana w projekcie z paletą ograniczoną wymaga farby z tej palety. Zapis list zachowuje identyfikatory, nazwy i kody także po ponownym uruchomieniu.

## Referencje lokalne i powtarzalność

Na 8 zdjęciach użytkownika ΔE76 wyniósł: V1 **11,0905**, V2 **10,4925**, referencja **11,9086**. Wszystkie 8 przeszło także pełny przepływ przeglądarkowy z Picartą i detekcją. Duże portrety grupowe nadal wymagają wielu odnośników do małych pól; nie traktujemy ich jako rozwiązanego problemu.

`picarta-results.json` zawiera końcowy pomiar. V1/referencję zmierzono raz; po dodaniu korekty pól powtórzono V2. Plik `picarta-before-refinement.json` zachowuje poprzedni raport, a odwołania SHA-256 w nowych wierszach wskazują jego pochodzenie. `refresh-v2.cjs` weryfikuje wejściowy raster, paletę, wymiary, seedy i warunki przed ponownym użyciem wierszy odniesienia. Pełny świeży przebieg wszystkich silników: `node benchmark/run.cjs`.

Warunki: 20 żądanych kolorów, seed 42/73, wspólny raster i ewaluator opisany niżej, bez detekcji semantycznej w porównaniu rdzeni. Detekcja przeglądarkowa jest osobnym testem. **Nie porównujemy czasów silników z tej tabeli ani nie ogłaszamy przewagi w każdym zastosowaniu.**

---

## Archiwum: benchmark palety syntetycznej i swobodnej

40 zdjęć publicznych × 2 seedy (42, 73) × 2 tryby palety × 3 silniki = **480 przebiegów bez błędów**. Dodatkowo 8 lokalnych referencji × te same warianty = **96 przebiegów bez błędów**. Surowe publiczne wyniki: `results.json`. Lokalne wyniki pozostają na komputerze użytkownika.

| Silnik | Średni ΔE76 ↓ | Pola | Pola bez mieszczącego się numeru ↓ |
|---|---:|---:|---:|
| V1 | 12,0723 | 113,16 | 1,0813 |
| V2 | 11,6177 | 139,87 | 0,4313 |
| drakarah | 12,6677 | 102,62 | 0,0875 |

V2 ma średnio o **3,76% mniejszy błąd koloru od V1** i **8,29% od referencji**. Wytwarza więcej pól; referencja lepiej wypada w liczbie nieumieszczonych numerów. Nie wykazano ogólnej przewagi w wygodzie malowania.

W dodatkowym lokalnym zestawie średni ΔE76: V1 14,1244, V2 13,4933, referencja 14,6702. To 8 zdjęć wybranych przez użytkownika, nie niezależna próba potwierdzająca wynik.

## Warunki i ograniczenia

- Publiczne zdjęcia: centralny kadr 256×256, białe tło, blur 0,5; płótno 45×45 cm. Referencje lokalne: zachowany stosunek boków, dłuższy bok 256 px / 45 cm.
- 20 kolorów. Tryb stały korzysta ze wspólnej syntetycznej palety 32 kolorów, nie katalogu konkretnej farby.
- Porównanie rdzeni **bez detekcji semantycznej**. Priorytety twarzy/zwierząt sprawdzane są oddzielnie w `tests/semantics.cjs`.
- Wspólny, zamrożony ewaluator z `df3f9de:src/engine/core.js` wyznacza pola i etykiety. Szerokość tekstu szacuje jako 0,7 em. Nie jest to porównanie natywnych etykiet V1 i drakarah ani aktualnego pomiaru tekstu przeglądarki V2.
- Referencja to rzeczywisty kod z commitu `8c717508798525cca25548f1fb52e73025f0661a`, uruchamiany w adapterze bez jej GUI. Pobieranie jest weryfikowane SHA-256; licencja MIT pobierana razem z kodem.
- Czas referencji obejmuje jej natywne etapy wektorowe. Czasy V1/V2 nie obejmują wspólnej oceny geometrii. RSS to pamięć całego procesu, nie szczyt jednej metody. **Nie używamy tych kolumn do twierdzeń o przewadze szybkości lub pamięci.**
- Przy tym rastrze pędzel 1 mm ma mniej niż piksel. Stara kolumna `thinAreaFraction` nie potwierdza malowalności ani celu „30% mniej trudnych obszarów”. Nowa aplikacja jawnie wykrywa niewystarczającą rozdzielczość i dodaje odrębny, przybliżony pomiar dostępności pędzla.
- `coreHash` dokumentuje punkt pomiaru. Późniejsze formatowanie i poprawki raportowania/eksportu nie są ponownym pomiarem korpusu. Uruchom skrypt dla wyników aktualnego checkoutu.
- Nie przeprowadzono ślepej oceny z ludźmi ani fizycznego wydruku i malowania. Galerie są materiałem porównawczym, nie wynikiem tych badań.

## Dodatkowe referencje i regresje

Wszystkie 8 lokalnych zdjęć przeszło pełny przepływ przeglądarkowy z modelami MediaPipe. Testy ujawniły i pomogły naprawić duplikowanie twarzy niemowlęcia i ochronę fałszywych oczu na sierści psa. U trudnego psa para oczu jest obecnie odrzucana jako niepewna; pozostaje możliwość ręcznej ochrony detalu. Zbiorowy portret nadal zawiera wiele małych pól wymagających atlasu — ta trudność nie została ukryta przez zmniejszenie czcionki.

Oryginały użytkownika nie są kopiowane do publicznego korpusu. Przed następną sesją uruchom importer; aktualnie na dysku znaleziono 8, a nie 9 plików.

## Jak powtórzyć ocenę

1. Zainstaluj zależności i uruchom `node benchmark/fetch-reference.cjs`.
2. Uruchom `node benchmark/run.cjs`. Powstają wyniki i galeria w `benchmark/gallery.html`; obrazy galerii są generowane w ignorowanym `outputs/`.
3. Porównaj kolory, granice i szablony. Dodatkowo przeprowadź testy semantyczne i otwórz ich lokalne zrzuty.
4. Do potwierdzenia przydatności fizycznej wydrukuj A4/A3 w skali 100%, zmierz odcinek 50 mm i wybierz cienkie/dziurawe pola do próbnego malowania.

## Wybór uproszczenia granic

Dodatkowy eksperyment `node benchmark/simplification.cjs`: 40 zdjęć, raster 128×128, wspólny limit odchylenia 0,45 px, zachowane końce łańcuchów. Z 95 415 wejściowych punktów RDP pozostawił 84 556, ograniczony Visvalingam 95 104, a pojedyncze uśrednienie par Haar z odrzucaniem przekroczeń 94 360. Pozostawiono RDP. To porównanie konkretnych ograniczonych wariantów, nie dowód wyższości RDP nad każdą implementacją tych metod. Surowe dane: `simplification-results.json`.

## Profil V2 w osobnych procesach

AMD Ryzen 9 8945HX with Radeon Graphics        , 29.8 GiB RAM, win32/x64, Node v24.19.0. Jeden portret, 3 świeże procesy na rozdzielczość. Mediana czasu rdzenia wraz z geometrią i etykietami, bez detekcji i renderowania przeglądarki; szczyt RSS obejmuje runtime i dekoder.

| Raster | Czas (ms) | Szczyt RSS (MiB) |
|---|---:|---:|
| 256² | 261 | 96.5 |
| 512² | 453 | 147.1 |
| 960² | 1662 | 399.7 |

Surowe dane i warunki: `performance-results.json`; powtórzenie: `node benchmark/performance.cjs`. Nie jest to porównanie szybkości z konkurentem.
