# Semantic-aware microfield cleanup — checkpoint 2026-10-07

Implementacja wspólna dla profili, przed label QA i Paintability Repair. Nie cofnięto brancha ani lokalnych zmian. Nadal pozostają mikropola i brakujące numery: to częściowa poprawa, nie gotowość produkcyjna.

## Co zmieniono

- Sekwencyjne czyszczenie tonalnego szumu/wypustek: trzech sąsiadów tego samego koloru, ta sama klasa semantyczna, ΔE do oryginału ≤8. Nie usuwa dwustronnych cienkich linii jak dawne cleanStrips. Ręczna blokada obejmuje całe pole.
- Osobny smallest-first microfieldCleanup: próbne minimum 2,75 mm² (porównano 2,5 / 2,75 / 3). Aktualizuje graf kontaktów, obwód i powierzchnię po każdym scaleniu; scala również wszystkie połączone komponenty farby odbiorcy. Test porównuje te dane z pełnym przeliczeniem po każdym merge.
- Wysoki automatyczny priority nie jest sam w sobie blokadą: można scalać odcienie w obrębie tej samej klasy. Klasy są dostępne jako kody priority, nie dokładne instancje źrenic/tęczówek. Mieszane klasy i brak bezpiecznego sąsiada nadal zostawiają konflikt, zamiast usuwać ważną strukturę.
- Sąsiad: zgodność klasy → średni ΔE względem originalCM → kontakt → zwartość. Oceniany jest pełny geometryczny union wszystkich dotykających pól farby odbiorcy. Limit średniego ΔE: 18 w semantyce, 32 poza nią; to również parametry eksperymentalne. Nie ma gwarancji limitu dla każdego pojedynczego piksela.
- Dodatkowo usuwa skrajne nitki: obwód/powierzchnia ≥1,8 w jednostkach rastra, od 4 px do 8× hard minimum, pod warunkiem poprawy proporcji po scaleniu. To wykrywanie ekstremalnych nitek, nie kompletny pomiar wszystkich szyjek/ogonów.
- originalCM jest zapisywane bezpośrednio po kwantyzacji, przed jakimkolwiek czyszczeniem.
- QA rozróżnia blocking i warning. Brak numeru blokuje. Z modelu pędzla blokuje jedynie niemal całkowita niedostępność (≥99% oraz brak miejsca na referencyjny pędzel); 15% niedostępnych fragmentów, mały ogon i sama powierzchnia <6,45 mm² są ostrzeżeniami. Nie zmieniono pędzla 1 mm ani fontu 4,5 pt. Model pędzla nadal jest przybliżeniem, nie gwarancją braku false positives.

## Ważny wynik eksperymentu umiejscowienia

Pierwsza implementacja była bezpośrednio przed dotychczasowym reducerem. Na psie pogorszyła brakujące numery 3216 →3556. Dlatego końcowy etap działa PO bazowym reducerze i korekcie kolorów, ale PRZED jakąkolwiek QA/naprawą numerów. Używa tej samej palety i oryginalnej mapy kwantyzacji. Pipeline: kwantyzacja → dotychczasowa bazowa segmentacja → semantic noise → mandatory microfield pass → QA → ewentualna naprawa. To celowe odstępstwo od wstępnego schematu, uzasadnione kontrolowanym wynikiem. Nie rozwijano nowego Physical ani smoothingu.

## BEFORE/AFTER samego cleanupu

45×55 cm, raster maks.1024 (838×1024), 30 żądanych kolorów Picarta, seed42. Numery mierzone prawdziwą czcionką przeglądarki. Bez prepareProduction i bez naprawy numerów po obu stronach. Dlatego surowe liczby są większe niż w poprzednich raportach lokalnej naprawy. Przy tej gęstości 16 px to około4,62 mm²; 6,45 mm² jest osobnym raportowanym progiem, nie hard minimum.

|Próbka|Pola przed → po|<1 mm²|<2 mm²|<3 mm²|<6,45 mm²|Bez numeru|Pokrycie numerami|
|---|---:|---:|---:|---:|---:|---:|---:|
|portraits-01|15623 → 5049|9933 → 817|11237 → 1024|11792 → 1159|13137 → 2403|14449 → 3714|7.51% → 26.44%|
|dogs-01|5673 → 5566|0 → 0|0 → 0|0 → 1|1530 → 1487|3216 → 3086|43.31% → 44.56%|
|cats-01|5408 → 4974|465 → 118|500 → 133|518 → 155|1855 → 1469|3444 → 2982|36.32% → 40.05%|
|picarta-7|3310 → 2536|779 → 166|849 → 193|887 → 217|1374 → 643|2289 → 1529|30.85% → 39.71%|
|picarta-10|4993 → 3412|1735 → 404|1915 → 480|2007 → 526|2748 → 1202|3698 → 2144|25.94% → 37.16%|

|Próbka|Ostrzeżenia dostępności|Ogonki|ΔE76 przed → po|Semantyczne ΔE76 (waga4)|Zmienione piksele|
|---|---:|---:|---:|---:|---:|
|portraits-01|14958 → 4238|1236 → 790|9.681 → 9.750|9.127 → 9.299|2.35%|
|dogs-01|3970 → 3778|744 → 607|11.229 → 11.244|11.229 → 11.244|0.45%|
|cats-01|4143 → 3642|683 → 602|9.244 → 9.253|10.070 → 10.084|0.32%|
|picarta-7|2526 → 1684|829 → 654|10.216 → 10.226|10.210 → 10.229|0.63%|
|picarta-10|4211 → 2581|863 → 732|9.414 → 9.430|9.460 → 9.487|0.68%|

ΔE liczone względem przygotowanego zdjęcia wejściowego, changed fraction względem baseline. Liczby ogonków dotyczą wyłącznie dostępnego detektora jednopikselowych końcówek. Nie mierzą wszystkich narrow necks. Ostrzeżenia nie są liczbą blokad eksportu.

## Progi i stary cleanup

|Próbka|Bez numeru: 2,5 / 2,75 / 3 mm²|Bez numeru: stare 0 / 1 / 2 / 3 pass|
|---|---:|---:|
|portraits-01|3768 / 3714 / 3688|14449 / 13535 / 12735 / 12410|
|dogs-01|3086 / 3086 / 3085|3216 / 2982 / 2878 / 2937|
|cats-01|2983 / 2982 / 2979|3444 / 3332 / 3336 / 3302|
|picarta-7|1531 / 1529 / 1524|2289 / 2029 / 1963 / 1927|
|picarta-10|2150 / 2144 / 2142|3698 / 3130 / 2940 / 2835|

2,75 mm² pozostaje środkiem testowanego zakresu, nie udowodnionym optimum. 3 mm² usuwa nieco więcej pól, ale różnice nie uzasadniają jeszcze uznania go za standard fizyczny. Stary cleanup pomaga psu bardziej niż nowy; nowy silniej usuwa semantyczne wyspy w portretach. Nie przywrócono automatycznie starych dwóch przebiegów w Picarta.

## Historia i kontrolowana ablacja

9edc95f rzeczywiście używa dwóch cleanStrips i area+radius/label. 4eed865 wyłącza oba mechanizmy w pixelMode. Dodatkowo stare minimum powierzchni pochodzi z detail×px², więc różnica nie ogranicza się do samego radius. W 9edc95f ochrona odbiorcy zaczynała się od priority9, w 4eed865 od8; obecny reducer blokuje całe źródła i odbiorców od7.

Historyczne funkcje reduce uruchomiono bez checkoutu, na IDENTYCZNEJ aktualnej mapie kwantyzacji i maskach, z ich historycznym domyślnym strip cleanup. Nie jest to pełny historyczny generator. Tabela pokazuje też kontrolowane włączenie pojedynczych mechanizmów w obecnym reducerze, przed refinement. Procent oznacza spadek liczby pól <3 mm² względem obecnego reducera; nie sumuje się do100%.

|Próbka|Pola: 9edc95f / 4eed865 / current reducer|Wpływ 2× cleanup na <3 mm²|Wpływ radius na <3 mm²|Wyłączenie auto-semantyki: <3 mm²|
|---|---:|---:|---:|---:|
|portraits-01|1429 / 6853 / 15946|11.98%|0.08%|0|
|dogs-01|115 / 6464 / 6464|n/d (0 bazowo)|n/d (0 bazowo)|0|
|cats-01|260 / 5189 / 5587|-0.39%|1.16%|0|
|picarta-7|312 / 3006 / 3529|24.92%|0.23%|0|
|picarta-10|645 / 4251 / 5289|27.20%|0.20%|0|

Wniosek: w tej próbce chronione mikropola wynikają przede wszystkim z twardej ochrony semantycznej w obecnym reducerze. Samo przywrócenie radius niemal ich nie rusza, ponieważ blokada priority pozostaje. Area-only ma silny wpływ na liczbę większych, wąskich pól: przy wyłączonej semantyce przywrócenie radius potrafi zostawić zaledwie79–211 pól i grozi nadmiernym uproszczeniem. Nie jest to rozwiązanie. Pełnych procentowych udziałów całej historycznej regresji (włącznie ze zmienioną kwantyzacją i detektorami) te testy nie identyfikują; przypisanie im sumy100% byłoby nieuzasadnione.

## Ocena wyglądu i ograniczenia

Obejrzano wszystkie pięć par w pełnej rozdzielczości. Sylwetki, oczy i główne pasma włosów pozostają rozpoznawalne; znikają drobne odcienie skóry i sierści. W Picarta7 zmieniają się niektóre plamy przy nosie i ustach, więc ostateczna ocena estetyczna użytkownika nadal jest potrzebna. Nie przeprowadzono walidacji każdej instancji źrenicy/iris/sclera z ręcznymi maskami ani prób malowania wydruku.

Nadal pozostają hard-micro konflikty: portret1115, pies0, kot148, Picarta7 209, Picarta10 514. Nie ukrywamy ich przez krzyżyki ani zmniejszanie fontu. Etap nie gwarantuje usunięcia każdego małego pola: potrzebne są lepsze maski struktur oraz ostrożne poszerzanie/zmiana granic dla przypadków, których scalenie zniszczyłoby cechę. Brakujące numery pozostają blokadą eksportu. Nie zaczynano tego większego etapu przed pokazaniem wyniku.

## Reprodukcja i pliki

node scripts/build.cjs

node benchmark/microfield-browser.cjs

node benchmark/microfield-ablation.cjs

node benchmark/summarize-microfield.cjs

Pełne metryki bez prywatnych zdjęć: microfield-summary.json. Lokalne obrazy: outputs/microfield/gallery.html. Prywatne obrazy i ścieżki wejściowe nie trafiają do Git. Poprzednia nieudana lokalizacja etapu: outputs/microfield-before-reducer; jej metryki zachowane w summary.

Walidacja: 52 testy unit; browser, exports i worker przeszły. Test produkcyjny po końcowych zmianach: wynik w lokalnym microfield-production-final.log. Nie przedstawiać testów syntetycznych jako gwarancji produkcyjnej jakości zdjęć.
