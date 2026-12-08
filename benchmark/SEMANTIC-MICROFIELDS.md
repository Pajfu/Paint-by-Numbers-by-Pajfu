# Semantic microfields — 2026-10-07

## Wynik

Na pięciu zdjęciach: 929 singletonów → 0; hard microfields 1986 → 0, również po pełnym prepareProduction. Nie było ręcznych blokad w zdjęciach benchmarkowych. Nadal pozostają większe pola bez czytelnego numeru — to nie jest deklaracja pełnej gotowości produkcyjnej.

## Implementacja

- Manual protection = HARD. Automatyczna semantyka = SOFT + feature preservation.
- Wspólny resolver w anulowalnym Workerze przed dalszą naprawą, w obu trybach UI; CLI korzysta z tego samego resolvera. Końcowy invariant sprawdzany ponownie po prepareProduction oraz przed eksportem, także starych/edytowanych projektów.
- Connected components maski tworzą minimalne instancje cech. Klasy7/12/15 należą do wspólnej instancji oka; pozostałe klasy grupowane są przestrzennie oddzielnie. Największe reprezentowane pole każdej składowej jest jej głównym reprezentantem. Kot/pies z klasą14 ma instancję oka, ale bez dokładnej anotacji iris/pupil. To heurystyka, nie nowy detektor anatomii.
- Izolowany, zbyt mały fragment maski nie jest automatycznie uznawany za dowód całej cechy. Pozostałe odcienie można scalić przez granice tagów i przy wysokim kontraście. Odbiorca zwykłego singletona jest wybierany według kontaktu, kosztu oryginalnego koloru, zwartości i deterministycznego ID; nie wymaga3 zgodnych sąsiadów.
- growSemanticMicrofield dodaje lokalny prostokątny obszar pod rzeczywisty numer. Chroni reprezentantów sąsiednich części oraz ręcznie chronione komponenty. Kandydat przechodzi pełną geometrię, pomiar glifów, brush QA, kontrolę donorów (brak rozbicia i nowych hard-micro pól), ogonów i dotychczas czytelnych numerów. Limit dodatków12 mm² i kosztu500 ΔE·mm² jest eksperymentalny. Sprawdza maksymalnie15 lokalnych kandydatów. Nie ma jeszcze ogólnego reshape ani dowodu zachowania każdego drobnego refleksu.
- Jeśli nie można bezpiecznie powiększyć rozpoznanego głównego komponentu, generowanie kończy się jawnym błędem i nie akceptuje tego wyniku. Nie zamieniamy automatycznej ochrony w udawaną ręczną blokadę i nie nazywamy pozostawionego singletona poprawnym. Konflikt z rzeczywistą ręczną blokadą pozostaje jawny. Nie ma gwarancji znalezienia rozwiązania dla każdej możliwej maski.
- Merge całych komponentów nie tworzy odłączonych wysp. Grow sprawdza donorów i pełne QA. Terminal-tip ma już dolny próg zachowanej powierzchni; końcowa kontrola nie pozwala zaakceptować ponownie wprowadzonych mikropól. Test pełnego prepareProduction wstrzykuje automatyczny singleton i wymaga0 na końcu.
- Pędzel1 mm, minimum fontu4,5 pt i hard minimum2,75 mm² bez zmian. Nie robiono smoothingu.

## Metryki zdjęć

Before to wynik poprzedniego cleanupu BEZ późniejszej naprawy numerów. After to sam nowy resolver. Final to prepareProduction z domyślną naprawą legacy; wyniki Physical są osobno w JSON.

|Próbka|Singletony przed → po / semantyczne przed|Hard micro przed → po|Semantyczne merge (operacje)|Grow / reshape / manual|Bez numeru przed → po → final|
|---|---:|---:|---:|---:|---:|
|portraits-01|496 → 0 / 452|1115 → 0|977|0 / 0 / 0|3714 → 2545 → 289|
|dogs-01|0 → 0 / 0|0 → 0|0|0 / 0 / 0|3086 → 3086 → 198|
|cats-01|66 → 0 / 65|148 → 0|128|0 / 0 / 0|2982 → 2833 → 138|
|picarta-7|114 → 0 / 107|209 → 0|188|0 / 0 / 0|1529 → 1319 → 47|
|picarta-10|253 → 0 / 240|514 → 0|461|0 / 0 / 0|2144 → 1633 → 126|

|Próbka|Pola przed → po → final|Pokrycie numerami przed → po|Thin tails przed → po|Brush warnings przed → po|Blokady przed → po|
|---|---:|---:|---:|---:|---:|
|portraits-01|5049 → 3910 → 1588|26.441% → 34.910%|790 → 698|4238 → 3082|3714 → 2545|
|dogs-01|5566 → 5566 → 2569|44.556% → 44.556%|607 → 607|3778 → 3778|3086 → 3086|
|cats-01|4974 → 4828 → 2059|40.048% → 41.321%|602 → 595|3642 → 3495|2982 → 2833|
|picarta-7|2536 → 2330 → 1014|39.708% → 43.391%|654 → 634|1684 → 1475|1529 → 1319|
|picarta-10|3412 → 2905 → 1377|37.163% → 43.787%|732 → 688|2581 → 2066|2144 → 1633|

|Próbka|ΔE76 przed → po|Semantyczne ΔE76 (waga4) przed → po|Zmienione piksele cleanupu|
|---|---:|---:|---:|
|portraits-01|9.7497 → 9.7639|9.2993 → 9.3432|0.305%|
|dogs-01|11.2442 → 11.2442|11.2442 → 11.2442|0.000%|
|cats-01|9.2533 → 9.2564|10.0838 → 10.0922|0.034%|
|picarta-7|10.2263 → 10.2307|10.2290 → 10.2457|0.050%|
|picarta-10|9.4296 → 9.4380|9.4871 → 9.5171|0.122%|

Na zdjęciach wszystkie konflikty rozwiązano merge; grow=0 i reshape=0 są rzeczywistymi wynikami, nie brakującymi danymi. Grow działa w testach źrenicy i tęczówki, przy skali1×/2× oraz z rzeczywistą czcionką w Workerze: źrenica1px → pole z numerem, iris i sclera pozostają. Ręcznie zablokowany singleton pozostaje i jest liczony jako manualConflict.

## Ocena wizualna

Obejrzano pięć obrazów after, powiększenia oczu portretu/kota/Picarta7/Picarta10 oraz końcowe portrety po naprawie numerów. Nie zauważono zniknięcia całej źrenicy, tęczówki, białka ani brwi względem baseline. UWAGA: w Picarta7 zniknął mały jasny refleks w oku po lewej stronie obrazu; spojrzenie jest nieco mniej błyszczące. Pozostałe małe refleksy i cieniowanie również mogą zostać uproszczone. Nie twierdzimy więc, że wygląd jest identyczny. Zachowanie takich refleksów jako większych, malowalnych kształtów wymaga osobnego strojenia. W benchmarku psa nie było już mikropól na wejściu, więc ten etap nie zmienił jego obrazu.

Końcowa naprawa numerów bardziej upraszcza włosy, ubrania i tło niż sam nowy cleanup. Większe nadal nierozwiązane pola blokują eksport. Ocena fizycznego wydruku i większy zbiór oczu nie zostały wykonane.

## Testy i reprodukcja

58 unit PASS. browser, exports, production-browser, paintability-worker i semantic-worker uruchomione; końcowe logi w outputs/semantic-*.log. Test produkcyjny odróżnia automatyczny singleton (usuń) od ręcznie chronionego (zachowaj, blokuj brak numeru). Nie jest to walidacja wszystkich zdjęć1024/2000; zgodność fizycznej decyzji grow1×/2× ma test syntetyczny.

node scripts/build.cjs

node benchmark/semantic-microfield-browser.cjs

node tests/semantic-worker.cjs

node benchmark/summarize-semantic-microfields.cjs

PBN_IDS wybiera zdjęcia; PBN_REPAIR_MODE=physical uruchamia końcową naprawę Physical do osobnego folderu. Galeria: outputs/semantic-microfield/gallery.html; powiększenia: eye-comparison.png; syntetyczne oko: synthetic-eye-before.png i synthetic-eye-after.png. Prywatne obrazy i ścieżki wejściowe są ignorowane przez Git. Zapisany JSON zawiera wyłącznie metryki i identyfikatory próbek.
