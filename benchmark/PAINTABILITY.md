# Paintability Budget — checkpoint 2026-10-06

Uruchomienie: `node benchmark/paintability.cjs`. Wynik: `paintability-smoke.json`; obrazy porównawcze w ignorowanym `benchmark/outputs/paintability/`. Skrypt zapisuje raport po każdym przebiegu; `complete: true` oznacza ukończenie wszystkich 20 prób.

Baza: `production-readable-fields` / `55620b8d35e775e2b42f2a2bc4daca37af7a4439`, odczytywana bezpośrednio przez `git show`. Bieżący rdzeń identyfikuje SHA-256 zapisany w raporcie. Identyczne dane wejściowe dla obu wersji, Picarta, 30 kolorów, seed42, płótno45×65cm, pędzel1mm. Dwa publiczne zdjęcia (portret i pies), przeskalowane do obu siatek. Jest to kontrolowany test wpływu rastra, NIE pozyskanie nowego szczegółu ze źródła. Brak MediaPipe, ręcznej ochrony i końcowego dopasowania pól do etykiet. Ocena numerów wspólnym miernikiem0,7em/4,5pt. Nie traktować jako pełnego benchmarku produkcyjnego.

Średnie z dwóch obrazów:

| Raster | Budżet | Pola | ΔE76 | Brak numeru | Niedostępna powierzchnia pędzla |
|---|---:|---:|---:|---:|---:|
|1024|baza|5118,5|10,132|2213|nieznana|
|1024|800|696|11,164|1|nieznana|
|1024|1200|1034,5|10,950|13,5|nieznana|
|1024|1600|1368|10,791|34|nieznana|
|1024|auto|1034|10,950|13,5|nieznana|
|2000|baza|24665,5|9,317|23843|37,26%|
|2000|800|727|11,075|16,5|8,78%|
|2000|1200|1086|10,872|79,5|10,24%|
|2000|1600|1443,5|10,734|210|11,43%|
|2000|auto|1086|10,872|79,5|10,24%|

Minimum fizyczne: dokładny odpowiednik16px przy1024, czyli6,446838mm²; przy2000 jest to61,035156px. Baza2000 używała13px. Średnia liczba pól poniżej3mm² spadła przy2000 z13127,5 do0; przy1024 już baza nie miała takich pól. Przy budżecie1200 liczba pól zwiększa się między rozdzielczościami o około5%, zamiast około382% w bazie. Cena: wyższy błąd koloru. Żaden wynik nie stanowi gwarancji jakości oczu, ponieważ ten eksperyment nie uruchamia detektora.

Przy1024 pędzel1mm ma tylko1,58px, dlatego dostępność jest `null`, nie0. Ocena przy2000 pozostaje przybliżeniem chamfer. Progu15% trudnego pola nie skalibrowano fizycznym malowaniem. Liczba brakujących etykiet nadal rośnie przy wyższej rozdzielczości — niezależność całej trudności od rastra nie jest jeszcze osiągnięta.

Kontury przy1200: średnia liczba punktów1024 spadła224416→126634, a2000:741617→242330. To skutek mniejszej liczby pól, NIE nowego wygładzania. Nadal występują liczne krótkie segmenty i poszarpane brzegi. Maksymalne odchylenie nowego smoothingu oraz konflikty semantyczne oznaczono `null`, ponieważ w tym etapie nie zmierzono ich. Pełne metryki powierzchni, zwartości, segmentów poniżej0,5mm i obwód/powierzchnia są w JSON.

## Następne pomiary

1. Rozszerzyć porównanie na cały publiczny korpus i prywatne pary Picarta przez lokalny importer.
2. Uruchomić pełny pipeline z detektorami i końcową kontrolą numerów; osobno policzyć zachowanie granic ważnych cech.
3. Podłączyć koszt dostępności całego pola do wyboru sąsiada w reducerze; obecnie kieruje naprawą problemów dopiero po segmentacji.
4. Rozwinąć wspólne kontury z fizycznym ograniczeniem odchylenia i testami narożników/otworów/przecięć. Nie zwiększać tolerancji0,45px bez walidacji topologii.
5. Wykonać ocenę wizualną i wydruk na45×55/45×65; dopiero potem wybrać domyślny budżet i włączyć nowy tryb domyślnie.
