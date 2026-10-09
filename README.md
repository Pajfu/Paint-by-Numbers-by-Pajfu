## Aktualny checkpoint: automatyczny limit pól (2026-10-09)

Branch: region-aware-segmentation. Automatyczny limit według płótna i kadru jest domyślny; opcja Własny 1–10000. Redukcja przed konsolidacją, ograniczenia utraty jakości i ręczna ochrona. Przekroczenie limitu jawnie blokuje eksport. Czytaj benchmark/FIELD-BUDGET.md i field-budget-summary.json. To zastępuje historyczne informacje poniżej o limicie 100000 i niewdrożonym budżecie. Kalibracja wstępna, nie cały audyt. Smoothing strong/0.4 mm bez zmian. Zachowaj lokalne zmiany, nie merge do main.

## Aktualny kierunek: lokalna naprawa (2026-10-07)

Nowe instrukcje zastępują wcześniejszy globalny budżet Physical. UI/CLI zachowują dobry baseline, a potem lokalnie naprawiają problemy. Szczegóły, progi, ograniczenia i reprodukcja: [benchmark/LOCAL-REPAIR.md](benchmark/LOCAL-REPAIR.md). Stary globalny reducer pozostaje tylko do porównań. Nie wykonywać smoothingu przed rozwiązaniem jakości segmentacji. Nie deklarować produkcyjności przy konfliktach.

Zachowano i rozszerzono pomocniczą siatkę pędzla. Nowy moduł: src/engine/paintability.js. Raporty i prywatna galeria: benchmark/outputs/local-repair (ignorowane). Pełna walidacja końcowego etapu i podsumowanie wyników są wykonywane w bieżącej sesji; wcześniejsze liczby poniżej dotyczą historycznych checkpointów.
# Malowanie po numerach — Engine V2

**Przejęcie pracy:** przeczytaj [HANDOFF.md](HANDOFF.md). Bieżąca gałąź: `region-aware-segmentation`. Wersja rozwojowa; trudne portrety mogą nadal wymagać korekty i mieć zablokowany eksport.

[Wstępne wyniki fizycznego budżetu pól i ograniczenia](benchmark/PAINTABILITY.md) — porównanie 800/1200/1600/auto z wersją bazową, 1024 i 2000 px.

Otwórz `malowanie-po-numerach.html` w aktualnym Edge lub Chrome. Plik zawiera aplikację i silnik; nie wymaga serwera. Detekcja twarzy i zwierząt pobiera modele MediaPipe z sieci. Podstawowa segmentacja działa lokalnie, a zdjęcia nie są wysyłane do modelu. Ręczny moduł AI pozostaje osobnym, świadomie uruchamianym przepływem.

Wersja V1 jest zachowana w `baseline/EngineV1.html`. Źródła V2 znajdują się w `src/`; wynikowy HTML powstaje automatycznie. Nie edytuj go bezpośrednio.

## Główna paleta Picarta

Program domyślnie używa **117 unikalnych kolorów** z dostarczonego pliku `KoloryPicarta.txt`. Lista zawiera 118 wierszy RGB, w tym jedno powtórzenie `21,125,75`. Dane są zapisane w [palettes/picarta.json](palettes/picarta.json); każda farba ma stały identyfikator RGB i numery źródłowych wierszy. Nie są to numery katalogowe producenta — plik ich nie zawiera.

Ta sama lista jest podstawą benchmarku V1/V2/referencja oraz domyślną paletą obu trybów CLI. W UI odznaczone „Bez ograniczeń listą” oznacza dobór wyłącznie z dostępnych farb. Ręczna globalna zmiana w takim projekcie również wymaga koloru z jego palety. Tryb swobodny nadal jest dostępny świadomie; szybki CLI włącza go przez `"palette":null` w ustawieniach.

Po aktualizacji pliku źródłowego uruchom `node scripts/import-picarta.cjs` i `pnpm build`. Importer zachowuje oryginał, waliduje zakres 0–255 i usuwa jedynie identyczne powtórzenia RGB. Własne palety i zapisane projekty pozostają obsługiwane.

## Korzystanie

W ustawieniach zaawansowanych jest **„Fizyczny budżet pól — próbny”**. Utrzymuje minimalną powierzchnię 6,45 mm² przy obu rozdzielczościach. Limit 0 oznacza automatyczne 41 pól/dm² (około 1200 dla 45×65 cm); można wpisać np. 800, 1200 lub 1600. To punkty do porównania, nie zatwierdzony standard produkcyjny. Tryb pokazuje przekroczenie budżetu i mierzy dostępność pędzla dla całego pola. Znana niedostępność ponad 15% powierzchni albo pole poniżej minimum uruchamia dopasowanie i może zablokować eksport, jeśli ochrona uniemożliwia naprawę. Próg 15% jest próbny; przy pędzlu węższym niż 2 px stosowana jest ograniczona siatka pomocnicza. Brak wystarczającej oceny blokuje fizyczny eksport. Domyślnie zachowano dotychczasowy tryb do zakończenia porównań. Stare projekty nie przełączają się automatycznie.

Domyślny profil **Picarta standard** ogranicza dłuższy bok kadru do 1024 px, usuwa pola mniejsze niż 16 pikseli i dobiera maksymalnie 30 kolorów. Próg można zmienić, np. na 14. Profil **Picarta szczegółowy** ustawia 2000 px i 13 pikseli. Oba zaczynają od najmniejszych pól, mają automatyczny limit zależny od płótna i kadru (lub własny limit użytkownika) i nie powiększają mniejszych wejść. Profile opisują rozdzielczość roboczą, niezależną od DPI wydruku.

W tych profilach nie stosujemy wstępnego rozmycia ani usuwania długich cienkich pasków. Po segmentacji dopasowujemy pola do rzeczywistych numerów, z ochroną ważnych granic. Nierozwiązane miejsca blokują eksport. Rozpoznane ważne cechy i ręczna ochrona mogą zachować pole mniejsze od progu. Kolory naszego silnika nadal dobierane są w LAB; **RGB dotyczy ustawienia programu referencyjnego**, nie przełączenia naszego silnika na ten sam algorytm.

Profil **Własny** zachowuje dobór powierzchni do pędzla, rozmiaru numerów i suwaka szczegółowości. Stare projekty bez informacji o profilu otwierają się w tym trybie. Pole „Dokładność konturów” w px/cm dotyczy tylko profilu własnego.

1. Wczytaj zdjęcie, wybierz rozmiar płótna i dopasuj kadr.
2. Wybierz paletę farb lub kolory swobodne, liczbę kolorów, szczegółowość i scenę. Szerokość pędzla podawana jest w mm. Dokładność konturów i DPI eksportu są niezależne.
3. Wygeneruj wzór. Możesz anulować generowanie. Raport informuje o liczbie pól, czytelności numerów, konfliktach i niepewnych detekcjach.
4. Narzędzia edycji: zmiana koloru pola, scalenie dwóch sąsiadów, podział linią, ochrona detalu i przesunięcie numeru. Scalenie/podział/przesunięcie wymagają dwóch kliknięć. Ochrona zaznacza okrąg wokół kliknięcia i działa przy ponownej generacji **tego samego kadru i rozdzielczości**. Cofnij/Ponów obsługują 20 zmian.
5. Zapisz projekt `.pbn`, aby zachować obrazy, kadr, ustawienia, palety, mapy pól, ochronę i historię. Eksport SVG lub PNG służy do druku, nie zastępuje projektu.

Numery mają stałe identyfikatory farb. Usunięcie farby nie renumeruje pozostałych. Podzielenie pola nie dodaje nowej farby do legendy. Nazwy i kody można wczytać w pliku palety JSON; eksport palety pokazuje jej schemat.

## Druk i drobne detale

SVG ma wymiary fizyczne. PNG zachowuje zadane DPI i zapisuje metadane pHYs. Każdy obraz jest eksportowany jako jeden pełny PNG, bez kafli i manifestu. Rozdzielczość nie jest automatycznie zmniejszana. Limit eksportu wynosi 100 mln pikseli oraz 32767 px na bok; po jego przekroczeniu program proponuje niższe DPI lub SVG. Formaty 45 × 55, 45 × 65 i 65 × 65 cm przy 300 DPI mieszczą się w limicie. Dostępna pamięć przeglądarki może dodatkowo ograniczyć eksport.

Druk A4/A3 zapisuje HTML z podziałem na strony, legendą, skalą kontrolną 50 mm bez atlasu i odnośników. Otwórz ten plik, ustaw skalę 100%, wyłącz nagłówki/stopki przeglądarki. Fizycznego pomiaru na drukarce jeszcze nie wykonano.

Numer musi zmieścić się wewnątrz pola z marginesem. Domyślne minimum to 4,5 pt (regulowane 4–12 pt), do sprawdzenia na fizycznym wydruku. Zwykłe pola są automatycznie łączone; podobne odcienie wewnątrz jednego ważnego detalu można uprościć bez usuwania jego widocznej granicy. Ręczna ochrona pozostaje nienaruszona. **Brak krzyżyków i atlasu: nierozwiązane pola blokują SVG, PNG oraz druk A4/A3.** Edytor pokazuje je na czerwono i udostępnia inspektor powiększenia. Po korekcie ustawień użyj „Dopasuj pola do numerów”; operację można cofnąć. Projekt `.pbn` można zapisać niezależnie od gotowości do druku.

Ocena dostępności dla pędzla jest przybliżeniem rastrowym. Gdy pędzel ma mniej niż2 piksele szerokości, program próbuje pomocniczej siatki pomiarowej (do4×, maksymalnie16 mln komórek), bez zmiany obrazu. Jeśli pomiar nadal jest niewystarczający, podaje brak oceny i blokuje eksport w trybie fizycznym. Raport pokazuje zastosowaną skalę. Nie jest to jeszcze potwierdzona badaniem fizycznym miara trudności malowania; szerokość pędzla pozostaje konfigurowalna.

## Rozwój i testy

Node.js 24 i pnpm 11:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm test:browser
pnpm test:exports
pnpm test:semantics
node tests/production-browser.cjs
```

Testy przeglądarkowe domyślnie korzystają z zainstalowanego Edge. Dla Chromium uruchom `pnpm exec playwright install chromium` i ustaw `PBN_BROWSER=chromium`. Test semantyki wymaga dostępu do modeli w sieci. CI buduje HTML, sprawdza jego zgodność ze źródłami i uruchamia testy rdzenia oraz przeglądarki.

CLI podstawowego silnika:

```sh
node scripts/cli.cjs input.jpg output.svg settings.json
node scripts/cli.cjs --batch jobs.json
```

Ustawienia przykładowe: `{"widthCm":45,"heightCm":65,"px":10,"colors":20,"detail":3,"seed":42,"brushMm":1,"maxFacets":1500,"toleranceMm":0.25}`. Batch to tablica `{input,output,settings}`. Obok SVG powstaje raport JSON. CLI używa tego samego rdzenia, ale jego przygotowanie obrazu i pomiar tekstu różnią się od UI; nie uruchamia MediaPipe. Nie należy traktować zwykłego pliku zdjęcia jako identycznego wejścia do obu pełnych przepływów. Mapę semantyczną można przekazać przez `pri`.

Tryb zgodny z pełnym przepływem UI (wymaga Playwright/Edge):

```sh
node scripts/browser-cli.cjs input.jpg output.svg recipe.json
node scripts/browser-cli.cjs --batch jobs.json
```

Przykład przepisu: `{"controls":{"size":"45x45","px":"10","sc":"none","free":true,"seed":42,"nc":20}}`. Klucze odpowiadają identyfikatorom kontrolek aplikacji; opcjonalne `crop`, `palette`, `excluded` odtwarzają pozostałe ustawienia. Dla pliku wejściowego `.pbn` eksportowane są zapisane pola i poprawki. Tryb ten używa tego samego kadrowania, modeli i pomiaru tekstu co UI; test sprawdza zgodność każdego piksela oraz wszystkich etykiet.

## Korpus porównawczy

`benchmark/manifest.json` zawiera 40 zdjęć publicznych, ich źródła, autorów, licencje i SHA-256. Atrybucje: [benchmark/ATTRIBUTION.md](benchmark/ATTRIBUTION.md). Zdjęcia pozostają na własnych licencjach, w tym CC BY-SA; licencja kodu ich nie zastępuje.

```sh
node benchmark/fetch-reference.cjs
node benchmark/run.cjs
node benchmark/import-local.cjs
```

Importer domyślnie czyta `../DodatkoweReferencje` względem katalogu repozytorium. Obsługuje JPG, PNG, WebP i AVIF; można podać inną ścieżkę jako argument. Nowy plik pojawi się przy następnym imporcie. Główny raport to `benchmark/picarta-results.json`, a galeria to `benchmark/picarta-gallery.html`. Historyczny test palety syntetycznej można powtórzyć ustawiając `PBN_PALETTE=synthetic`. Następnie ustaw `PBN_LOCAL=1` i uruchom `node benchmark/run.cjs` lub `node tests/semantics.cjs`. W PowerShell: `$env:PBN_LOCAL='1'`; po testach usuń zmienną przez `Remove-Item Env:PBN_LOCAL`.

Prywatne referencje, ich manifesty, wyniki i zrzuty nie są publikowane w Git. Import nie zmienia oryginałów. W ostatnim imporcie było **8 plików**, więc korpus lokalny liczy łącznie **48 zdjęć**, nie 49.

[Wyniki i ograniczenia](benchmark/REPORT.md) · [Stan realizacji audytu](IMPLEMENTATION-STATUS.md) · [Pierwotny audyt](AUDYT-I-PLAN-ENGINE-V2.md)

Samodzielne numery 6 i 9 mają krótką kreskę pod cyfrą tylko przy obrocie; cyfry ustawione prosto nie mają kreski. Oznaczenie obraca się razem z cyfrą. Kreska jest uwzględniana w dopasowaniu numeru i naprawie pola oraz widoczna w podglądzie, PNG, SVG i wydruku. Oznaczenia wielocyfrowe pozostają bez kreski. Po aktualizacji starego projektu ponowne sprawdzenie może wykazać brak miejsca na powiększone oznaczenie — nie zmniejszamy automatycznie minimalnej czcionki.
