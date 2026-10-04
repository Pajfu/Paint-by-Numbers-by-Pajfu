# Audyt i plan rozwoju generatora malowania po numerach

Data: 4 października 2026. Zakres: analiza kodu, porównanie architektury i powtarzalne próby wybranych błędów. Dokument jest planem realizacji, nie deklaracją wdrożenia Engine V2.

## Najważniejszy wniosek

Program ma wartościowe funkcje, których nie należy utracić: kadrowanie, obrót, własne palety, wykluczenia, ręczne zmiany pól, warianty, rekomendacje ustawień oraz rozbudowaną analizę twarzy i zwierząt. Największą szansą na przewagę jest połączenie tych funkcji z poprawną geometrią pól, czytelnym wydrukiem i kontrolą rzeczywistej trudności malowania.

Najpierw należy naprawić błędy poprawności, następnie zbudować wspólne granice pól i sprawdzanie numerów, a dopiero potem rozbudowywać detektory. Sama większa liczba szczegółów nie oznacza lepszego obrazu do malowania.

## Co dokładnie sprawdzono

- Repozytorium `Pajfu/MalowaniePoNumerachCodex`, commit `ca4d995dc7d9cb9079382124cc10e6209a54803a`. W tej wersji jest jeden plik HTML; brak osobnego silnika V2, testów i konfiguracji budowania.
- Lokalny `malowanie-po-numerach.html`: po normalizacji CRLF/LF jest identyczny z plikiem repozytorium. Różne sumy SHA256 wynikają z zakończeń wierszy.
- [Wskazany CLAUDE.md](https://github.com/Pajfu/MalowaniePoNumerach/blob/engine-v2/CLAUDE.md), odczytany przez połączenie GitHub. Jest to dokument z innego repozytorium, a nie dowód wdrożenia opisanych funkcji w repozytorium Codex.
- Kod `drakarah/paintbynumbersgenerator`, commit `8c717508798525cca25548f1fb52e73025f0661a`: kwantyzacja, budowanie i redukcja pól, wąskie paski, śledzenie i upraszczanie granic, etykiety i SVG. Przeczytano rzeczywiste implementacje, nie tylko README.
- Uruchomiono `node audit/probes.cjs`: parsowanie JavaScript, porównanie wersji oraz sześć prób dotyczących błędów/ograniczeń. Szczegóły w `audit/results.json`.

Nie wykonano porównawczego benchmarku zdjęć ani oceny gotowych wydruków. Nie uruchomiono modeli MediaPipe w przeglądarce. Zatem wnioski o architekturze i wykazane błędy są potwierdzone, lecz przewaga wizualna, trafność detekcji i czasy pracy wymagają pomiaru. Numery linii poniżej dotyczą badanego commitu.

## Porównanie

| Obszar | Twój program | Generator referencyjny | Wniosek |
|---|---|---|---|
| Kolory | LAB, ważone próbkowanie i inicjalizacja K-means++; 15 iteracji | Ważenie częstością kolorów, wybór przestrzeni, losowa inicjalizacja, próg zbieżności | Rozwinąć istniejący algorytm, nie wymieniać go na starszy |
| Paleta farb | Zachłanny wybór z dostępnych kolorów, wykluczenia i zapis list | Ograniczenia kolorów i aliasy | Dodać poprawę wyboru przez zamiany oraz nazwy/kody farb |
| Pola | Spójne składowe i przybliżona mapa odległości już istnieją | Jawne pola, sąsiedztwo, granice i przebudowa po usuwaniu | Rozwinąć własne składowe w aktualizowany graf pól |
| Redukcja | Pole, promień wpisany, priorytety i długość kontaktu ważona różnicą LAB | Usuwanie małych pól, kolejność redukcji i limit liczby pól | Zachować semantykę; dodać kontrolę topologii i lokalnej szerokości |
| Wąskie paski | Filtr większościowy i usuwanie całych pól | Osobny etap usuwania pasków pikselowych | Potrzebny osobny etap, ale chroniący rzeczywiste detale |
| Kontury | Odcinki poziome/pionowe na siatce; kolorowe wypełnienia wierszami | Śledzenie granic, współdzielone segmenty, redukcja punktów | Najważniejszy obszar przebudowy |
| Numery | Maksimum rastrowej mapy odległości, wymuszone minimum 6 pt | Polylabel na wielokątach z uwzględnieniem otworów | Walidować pełny napis po uproszczeniu konturów |
| Twarze/zwierzęta | MediaPipe i własne heurystyki szczegółów | Brak analogicznego etapu w badanym pipeline | Potencjalna przewaga, wymagająca testów trafności |
| Obsługa procesu | Ciężkie pętle w głównym wątku, brak wspólnego anulowania | Postęp i token anulowania w menedżerze procesu | Worker, spójne zadania, etapowy postęp |
| Automatyzacja | Ręczny interfejs, eksport SVG/PNG | Dodatkowo CLI i profile wyjściowe | CLI dopiero po wydzieleniu silnika |

Źródła konkurenta: [kwantyzacja](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/src/colorreductionmanagement.ts), [redukcja pól](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/src/facetReducer.ts), [granice](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/src/facetBorderSegmenter.ts), [etykiety](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/src/facetLabelPlacer.ts), [eksport i proces](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/src/guiprocessmanager.ts).

## Naprawy przed rozbudową

P0 oznacza błędy naruszające wiarygodność wyniku. P1 oznacza kluczową jakość i użyteczność. P2 oznacza rozszerzenia po ustabilizowaniu podstaw.

| ID | Priorytet | Dowód i skutek | Naprawa oraz warunek odbioru |
|---|---|---|---|
| B01 | P0 | `analyzeAnimal`, 345–346: `fx()` ogranicza współrzędną do `bw-1`, także dla Y. Dla ROI 100×200 wiersz 150 odczytuje wiersz 99 | Oddzielne mapowanie X/Y z granicami szerokości i wysokości obrazu; test gradientu pionowego i poziomego, także ROI przy brzegu |
| B02 | P0 | `suggestSettings`, 564: klucz pamięci podręcznej używa długości zapisu palety. Dwie zupełnie różne palety mogą dać ten sam klucz | Pełny stabilny zapis lub hash rzeczywistych wartości i ustawień; zmiana dowolnego koloru musi unieważniać rekomendację |
| B03 | P0 | `crKey`, 611, i wczytanie tła, 127: zapamiętane jest tylko `!!bgimg`; zmiana tła A na B nie zmienia wersji obrazu | Wersjonować wszystkie wejścia obrazu. Detekcja, rekomendacja i przygotowanie AI muszą dotyczyć aktualnego tła |
| B04 | P0 | `build`, 521: wykluczenia wolnych kolorów działają tylko, jeśli pozostaną co najmniej dwa kolory. Próba jednolicie szarego obrazu zwraca wykluczony `#808080` | Respektować wykluczenia bez wyjątków; gdy warunki są niewykonalne, wyjaśnić konflikt. Testy dla 0, 1 i wielu dopuszczalnych kolorów |
| B05 | P1 | `paint`/`svg`, 594 i 604: minimum 6 pt jest narzucane także polu o szerokości jednego piksela; brak pomiaru pełnego napisu | Sprawdzić obrys napisu w docelowym polu. Każde pole ma czytelny numer albo jawne oznaczenie problemu/odnośnik |
| B06 | P1 | `pn`, 653: całkowity mnożnik i limit 50 mln pikseli zmieniają DPI. Dla 65×85 cm, 16 px/cm i żądanych 300 DPI wynik ma 5200×6800 px, czyli 203,2 DPI | Przed eksportem pokazać faktyczny rozmiar i DPI; zapewnić eksport docelowy przez podział lub wektor. Kod obecnie informuje o faktycznym DPI dopiero w komunikacie eksportu |
| B07 | P1 | `rf`, 586: numery wyliczane ponownie z używanych kolorów. Ręczna zmiana może przenumerować pozostałe farby | Trwałe identyfikatory farb i osobne numery wyświetlane; zamrożenie numeracji projektu oraz identyczna legenda wszystkich eksportów |
| B08 | P1 | `build`, `gen`, warianty, 459–540 i 657–675: po `await` odczytywany jest zmienny stan interfejsu; różne akcje nie mają wspólnego kontrolera | Niezmienny snapshot zadania, identyfikator wyniku, anulowanie; stary wynik nie może zastąpić nowszego. Wymaga testu integracyjnego z opóźnionym detektorem |

B01–B04 odtworzono próbami kodu. B05–B06 potwierdzono na izolowanej geometrii i wzorze eksportu; nie są to testy wyglądu wydruku. B07 wynika bezpośrednio z ponownego sortowania; B08 jest ryzykiem współbieżności zidentyfikowanym w kodzie, jeszcze bez odtworzenia w przeglądarce.

## Co dodać i zoptymalizować

| ID | Priorytet | Zmiana | Kryterium odbioru |
|---|---|---|---|
| E01 | P0 | Zamrożony punkt odniesienia V1, dane testowe, powtarzalne konfiguracje i raporty | Ten sam obraz/seed/konfiguracja/wersja daje ten sam wynik rdzenia; zapisane porównanie V1/V2/referencja |
| E02 | P1 | Moduły źródłowe oraz automatyczne składanie do pojedynczego HTML | Wszystkie dotychczasowe funkcje zachowane; wynikowy HTML uruchamia się w deklarowanych trybach |
| E03 | P1 | Graf pól oparty na `an()`: sąsiedztwo, kontakt, obwód, otwory, semantyka, wersja geometrii | Symetryczne sąsiedztwo; każdy piksel należy do jednego pola; aktualizacja po scaleniu nie używa nieaktualnych składowych |
| E04 | P1 | Jedna reprezentacja wspólnej granicy; rozdzielenie wypełnienia i linii | Sąsiadujące pola używają identycznych punktów; brak szczelin, nakładania i podwójnych linii |
| E05 | P1 | Upraszczanie granic z tolerancją w mm oraz ochroną węzłów i otworów | Brak samoprzecięć i odwróconych pól; zachowana topologia. RDP jako pierwszy wariant; Haar i Visvalingam porównać pomiarem |
| E06 | P1 | Redukcja uwzględniająca kolor, kontakt, kształt, lokalne przewężenia i ważne krawędzie | Mniej obszarów niemalowalnych bez usuwania zaakceptowanych ważnych cech; limit liczby pól z jawnym raportem konfliktów |
| E07 | P1 | Osobne czyszczenie pasków, igieł i zatok, z ochroną prawdziwych cienkich detali | Testy ramek okularów, powiek, łodyg, liter i sierści; brak reguły „usuń wszystkie cienkie pola” |
| E08 | P1 | Rezerwacja kolorów z rzeczywistych pikseli ważnych cech i próbkowanie warstwowe | Tęczówka może trafić do palety mimo małego udziału; rezerwacje mieszczą się w limicie kolorów; brak wymuszonej sztucznej bieli/czerni |
| E09 | P1 | Udoskonalenie K-means++: próg zbieżności, limit iteracji, obsługa pustych klastrów i spójne LAB→RGB | Brak niepotrzebnych iteracji; brak NaN; lepszy lub równoważny błąd koloru w korpusie |
| E10 | P1 | Poprawa stałej palety: obecny zachłanny wybór plus lokalne zamiany | Każda zaakceptowana zamiana poprawia ustaloną funkcję celu; tylko dozwolone kolory, z zablokowanymi rezerwacjami |
| E11 | P1 | Numery po uproszczeniu konturów: pole z otworami, rzeczywisty pomiar tekstu, ręczne przesunięcie i odnośniki | Zero niezasygnalizowanych kolizji; kontrola numerów 1-, 2- i 3-cyfrowych oraz eksportu w skali 1:1 |
| E12 | P1 | Fizyczna trudność: szerokość pola, dostępność dla pędzla, pole w mm², liczba pól, stopień pokrycia numerami | Ustawienia odpowiadają płótnu i pędzlowi; zmiana rozdzielczości roboczej nie zmienia arbitralnie trudności |
| E13 | P1 | Worker, postęp, anulowanie, ograniczenie pamięci i ponowne użycie analizy | Interfejs reaguje podczas generowania; anulowanie działa; raport pomiarów czasu i pamięci na wskazanym sprzęcie |
| E14 | P1 | Zapis/odczyt całego projektu i ponawianie zmian | Po ponownym otwarciu identyczne pola, paleta, numery, kadr, parametry i ręczne poprawki |
| E15 | P1 | Wspólna geometria podglądu, SVG i PNG; druk dzielony na A4/A3, legenda i skala kontrolna | Kontury i numery zgadzają się między formatami; skala 1:1 i podział stron sprawdzone fizycznie |
| E16 | P2 | Brwi, zęby, poprawa okularów i cech zwierząt, walidacja struktury oka | Detale wynikają z obrazu; testy oczu zamkniętych, małych, zasłoniętych i profilu; brak sztucznych struktur |
| E17 | P2 | Edycja granic: łączenie/dzielenie pól, pędzel ochrony detalu, globalna zmiana koloru | Undo/redo przywraca topologię, etykiety i paletę; ręczne zmiany nie giną przy eksporcie |
| E18 | P2 | Katalogi farb: nazwy, kody, import/eksport palety; CLI i batch | Identyfikatory zachowane w projekcie i legendzie; batch daje ten sam wynik co UI przy tej samej konfiguracji |

### Ważne szczegóły projektu silnika

`an()` już liczy spójne pola i przybliżony największy promień wpisany. Nie jest to pomiar minimalnej szerokości: duże pole może mieć szeroką część i bardzo cienki ogon. Dlatego sama kontrola `a.best` nie rozwiązuje problemu wąskich pasków. Potrzebny jest rozkład lokalnych szerokości lub pomiar przewężeń.

`mg()` już wykorzystuje kontakt z sąsiadami i różnicę LAB. Problemem jest ograniczony model: sąsiedzi agregowani według koloru, brak chronionych krawędzi i używanie składowych policzonych przed serią zmian w danym przebiegu. Zalecana kolejka kandydatów z wersjonowaniem pól i aktualizacją sąsiedztwa; pełne przeliczenie jako kontrola poprawności w testach.

Próbka kwantyzacji liczy około 3000 regularnie rozstawionych pikseli. Zwiększona waga semantyczna nie pomoże tęczówce, jeśli żaden jej piksel nie trafi do próbki. Należy osobno próbkować wiarygodne obszary semantyczne i uzupełnić je próbką globalną. Nie rezerwować koloru każdemu wykrytemu elementowi bez kontroli budżetu i podobieństwa.

Źródłem koloru końcowego w trybie wolnym jest średnia RGB przypisań, mimo optymalizacji centroidów w LAB. Trzeba porównać konwersję centroidu LAB do gamutu sRGB z wyborem reprezentatywnego koloru obrazu. Nie dodawać kosztownej metryki do każdej wewnętrznej pętli bez pomiaru korzyści.

Wektor powinien mieć fizyczny format płótna i proste współrzędne robocze. DPI jest potrzebne do rastra, nie do definiowania jakości geometrii SVG. Obecne SVG ma już rozmiar w cm; należy uprościć zależność od DPI, zachowując prawidłowy wymiar.

### Wydajność

- Najpierw zmierzyć czas poszczególnych etapów; samo występowanie `async` nie przenosi pętli poza główny wątek.
- Cache osobno dla transformacji, obrazu LAB, wyników detekcji i próbek; klucze oparte na rzeczywistych wejściach i wersji algorytmu.
- Detekcję wykonywać dla ustalonego obrazu wejściowego i skalować wyniki do siatki; szczegóły lokalne walidować na odpowiedniej rozdzielczości. Obecne klucze zawierają `px`, więc analiza i generowanie mogą ponownie uruchamiać detektor.
- Zachować tablice typowane. Ograniczyć tablice tymczasowe w wewnętrznych pętlach i przebudowy pełnej mapy po pojedynczej edycji.
- Dla wariantów przechowywać miniatury i receptę, a pełne mapy tylko dla wybranego wariantu lub w ograniczonym cache. Przy 65×85 cm i 20 px/cm same `cm` i `pri` dla 30 wariantów to około 133 MB, bez pozostałych obiektów.
- Eksportować duże rastry pasami lub użyć pliku wektorowego do druku. Sam bufor RGBA 50 mln pikseli to około 200 MB; canvas i dodatkowe kopie zwiększają szczyt.

## Co usunąć lub wycofać

1. Po zastąpieniu i testach: pikselową geometrię eksportu V2 oraz kolorowe wypełnienia jako osobny prostokąt dla każdego przebiegu wiersza. V1 zachować jako wzorzec.
2. Twarde nadpisywanie kolorów wartościami RGB 240/240/240 i 18/18/18. Zastąpić wyborem opartym na obrazie i dostępnych farbach.
3. Wyjątek pozwalający ignorować wykluczenia kolorów; długość tekstu jako „hash” palety; bool jako identyfikator tła.
4. Wymuszanie numeru w polu, w którym numer się nie mieści. Zastąpić jawnym rozwiązaniem: kontrolowane scalenie, odnośnik albo ręczna decyzja.
5. Nieograniczone rozszerzanie pojedynczego skryptu i skrótowych nazw. Minifikować wynikowy HTML, a źródła utrzymywać czytelne.
6. Martwe atrapy integracji, jeśli nie mają rzeczywistych wywołań. `ChatGPTProvider.generate()` obecnie rzuca błąd o przyszłej integracji; ręczny workflow AI należy zachować.
7. Automatyczne traktowanie wyniku heurystyki jako pewnej detekcji. Rozdzielić „brak obiektu”, „detektor niedostępny” i „niska pewność”.

Nie usuwać kadrowania, palet, ręcznej edycji, seedów, rekomendacji ani istniejącej detekcji przed wykazaniem równoważnej funkcjonalności następcy.

## Korekty wcześniejszego CLAUDE.md

Dokument trafnie wskazuje wspólne granice, graf pól, ochronę cech i zachowanie V1. Wymaga jednak doprecyzowania:

- Ważona inicjalizacja K-means++ już istnieje. Brakuje przede wszystkim zatrzymania po zbieżności i lepszego doboru próbek.
- Spójne pola i punkt o największej odległości od granicy już istnieją. Nie zaczynać od ich bezwarunkowego przepisania.
- Redukcja już uwzględnia kontakt i LAB; stała paleta już używa zachłannego przyrostu jakości zbliżonego do facility location. Kolejny krok to aktualizacja grafu i lokalne zamiany, nie samo dodanie tych haseł.
- Rekomendacja już ocenia kilka prawdziwych wyników `build()` i karze rozdrobnienie, nadmiar kolorów oraz szczegółów. Brakuje walidacji geometrii, numerów i konkretnych struktur semantycznych.
- Rezerwacja kolorów musi być częścią optymalizacji palety z ograniczonym budżetem, nie późniejszym nadpisaniem najbliższego koloru.
- „Confidence” rekomendacji jest obecnie heurystyką z różnicy ocen; bez kalibracji nie przedstawiać go jako prawdopodobieństwa poprawności.
- Dodać wersjonowany format projektu, stabilne numery farb, kontroler zadań, definicję trybu offline i mierzalne bramki jakości.

Pojedynczy HTML nie oznacza pełnego offline: obecny program pobiera bibliotekę, WASM i modele MediaPipe z sieci. Należy zadeklarować dwa tryby: podstawowy lokalny oraz detekcję z dostępnymi modelami. Wariant w pełni offline wymaga osobnego sposobu dostarczenia/cache modeli i testów po odłączeniu sieci.

## Kolejność realizacji

| Etap | Zakres | Warunek przejścia dalej |
|---|---|---|
| 0 | Zamrożenie V1, korpus testowy, B01–B04, snapshot zadań | Testy reprodukują błędy przed poprawką i przechodzą po niej; zachowane dotychczasowe funkcje |
| 1 | Czytelne moduły, build HTML, zapis projektu, pomiary | Powtarzalny build i odtworzenie projektu; wyniki rdzenia zgodne z bazą przed zmianą algorytmów |
| 2 | Graf pól, wspólne granice, kontury i etykiety | Poprawna topologia i numery; wspólna geometria eksportów |
| 3 | Redukcja, paski, fizyczna trudność, kolory | Lepsza malowalność przy kontrolowanym pogorszeniu wierności; brak utraty ważnych cech |
| 4 | Worker, cache, druk, obsługa błędów i limitów | Przewidywalny czas/pamięć, responsywność i poprawny wydruk |
| 5 | Udoskonalenia semantyki i edycji, benchmark końcowy | Przewaga udokumentowana per kategoria obrazu; dopiero wtedy V2 jako domyślny |

Nie rekomenduję zaczynania od nowego modelu AI ani od pełnego przepisania interfejsu. Największy efekt powinny dać naprawy poprawności, geometria i etykiety; jest to priorytet inżynierski, a nie zmierzona jeszcze obietnica jakości.

## Jak wykazać, że program jest lepszy

Przygotować korpus 30–50 legalnie dostępnych lub własnych obrazów: portrety, osoby w okularach, profile, małe twarze, różne oświetlenie i odcienie skóry, psy, koty, inne zwierzęta, pejzaże, architektura, ilustracje, gradienty i trudne tekstury. Do tego syntetyczne mapy: pierścień z otworem, trzy stykające się pola, pole z wąskim ogonem, szachownica, cienka linia i wyspa jednopikselowa.

W porównaniu używać tego samego kadru, fizycznego formatu, budżetu kolorów i porównywalnej trudności. Zapisać wersje kodu, ustawienia i seedy każdego programu; ta sama liczba seeda nie oznacza identycznej inicjalizacji między implementacjami. Porównać kilka seedów, a nie tylko najlepszy wybrany ręcznie. Rozdzielić test palety swobodnej i ograniczonej.

Raportować: błąd koloru, liczbę pól, udział obszarów zbyt wąskich dla przyjętego pędzla, kolizje/braki numerów, zachowanie ocenionych przez człowieka cech, rozmiar SVG, czas zimnego/ciepłego uruchomienia i szczyt pamięci. Metryki liczyć na końcowej geometrii, a nie tylko przed wygładzaniem. Wyniki przedstawiać osobno dla portretów, zwierząt i pozostałych scen.

Proponowane bramki wydania, do skalibrowania po bazowym pomiarze:

- Zero błędów topologii, niedozwolonych kolorów i niezasygnalizowanych braków numerów w korpusie.
- Każdy numer mieści się w polu albo ma jawny odnośnik; detale chronione mogą pozostać małe, ale nie mogą udawać poprawnie ponumerowanych.
- W ślepym porównaniu oceniać oddzielnie podobieństwo, łatwość malowania i estetykę konturów; docelowo co najmniej 70% preferencji dla V2 przy odpowiedniej liczbie ocen, z raportem niepewności i wyników per kategoria. To proponowany cel, nie uzyskany wynik.
- Proponowany cel malowalności: co najmniej 30% mniej niemalowalnej powierzchni niż V1 na obrazach z tym problemem, bez istotnej regresji istotnych cech.
- Czas i pamięć oceniać na zapisanej konfiguracji sprzętu/przeglądarki; próg wydajności ustalić po pomiarze bazowym. Większą jakość i szybkość raportować jako osobne wyniki.

Ostateczny odbiór wymaga również wydruku kilku reprezentatywnych prac w skali 1:1 i próbnego pomalowania fragmentów. Miniatura ekranowa nie ujawnia wszystkich problemów.

## Zasady bezpiecznej realizacji

Pracować w repozytorium Codex na `engine-v2`; zachować źródło V1 i nie zastępować pliku dostarczonego w katalogu głównym. Małe, sprawdzalne zmiany; żadnego automatycznego uznawania V2 za lepszy po samym dodaniu modułów.

Referencję traktować jako materiał porównawczy. W jej eksporcie `Q` punkt kontrolny jest środkiem odcinka, więc sama komenda krzywej nie zapewnia wygładzenia: znaczenie ma wcześniejsza redukcja punktów. Nie kopiować bezkrytycznie nazw metod ani założeń o ich jakości. Repozytorium zawiera [plik LICENSE](https://github.com/drakarah/paintbynumbersgenerator/blob/8c717508798525cca25548f1fb52e73025f0661a/LICENSE) z tekstem MIT; przy ewentualnym przejęciu kodu zachować wymagane informacje i sprawdzić oznaczenia jego zależności.

W tej pracy utworzono wyłącznie raport i próby audytowe. Kod aplikacji pozostał bez zmian. Nie wysłano commitów ani nie zmieniono zdalnych repozytoriów.
