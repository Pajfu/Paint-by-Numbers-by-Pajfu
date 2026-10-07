# Lokalna naprawa malowalności — 2026-10-07

## Architektura i status

UI korzysta z identycznej segmentacji, korekty kolorów i bazowej naprawy numerów w obu trybach. Dopiero potem tryb lokalny wykonuje fizyczną QA i lokalne zmiany. Przełącznik nie przestawia limitu pól, rastra, rozmycia ani czyszczenia. `fieldsPerDm2` jest informacją. Jawny limit pola nadal należy do ustawień generatora bazowego; nowa naprawa nie scala dobrych pól dla osiągnięcia tego limitu.

Stary `reduceGeometry` pozostaje w rdzeniu jako eksperyment porównawczy, ale UI i CLI nie kierują do niego nowej fizycznej generacji. Nie wykonywano wygładzania konturów. Wynik z konfliktami nadal nie jest produkcyjny.

## Wspólna QA i naprawa

`src/engine/paintability.js` nadaje polom nakładające się powody. Raport zawiera liczbę unikalnych problematycznych pól, liczniki powodów i ich kombinacje. `mixedSemanticField` jest opisem problematycznego pola, a nie samodzielną blokadą scalenia. Manualna ochrona blokuje całe połączone pole, również jako odbiorcę zmiany.

Scalenie sprawdza numer docelowej farby za pomocą tego samego `labels`/`labelFits`, miar tekstu, konturów, marginesu i obrotów co eksport. Po przebiegu UI ponownie sprawdza pełne kontury: wycofuje kandydatów, których numer przestał się mieścić po uwzględnieniu rzeczywistych węzłów konturu. Nie wystarcza sam wzrost powierzchni. `fitMarginMm` to dodatkowy margines ponad wymagane 0,15 mm dla minimalnej czcionki w znalezionym położeniu; nie jest globalnym optimum wszystkich położeń.

Drugą operacją jest skrócenie terminalnej, jednopikselowej końcówki. Pełna QA musi potwierdzić zmniejszenie niedostępnej powierzchni bez zwiększenia liczby pól, problemów lub utraty wcześniej mieszczącego się numeru. Nie jest to ogólne rozpoznawanie wszystkich szyjek, pasm włosów ani szkieletów. `thinNeck` nie jest raportowany, ponieważ nie jest mierzony.

Automatyczna semantyka pozwala scalać podobne odcienie wewnątrz struktur. Nie wolno zlikwidować istniejącej granicy dwóch różnych klas semantycznych. To nadal konserwatywne przy słabych/mieszanych maskach; brakuje modelu przesuwania ważnej granicy z zachowaniem całego kształtu oka.

## Model pędzla

Referencja pozostaje **1,0 mm**, minimalna czcionka **4,5 pt**. Pomiar jest geometrycznym przybliżeniem, nie zwalidowanym testem malowania prawdziwym pędzlem.

Pomiar sprawdza otwarcie kołowym pędzlem w metryce chamfer. Przy mniej niż 2 próbkach na średnicę używa pomocniczej siatki ×2–×4 (do 16 mln komórek), bez zmiany rastra wyjściowego. Brak dostatecznej siatki daje UNKNOWN i blokuje eksport fizyczny, a nie automatyczne „dobrze”/„źle”.

Skorygowano błąd fazy rastra: dystans podczas odtwarzania pokrycia uwzględnia pół komórki pomiarowej. Bez tego niecałkowity promień oznaczał całe proste brzegi prostokąta jako niedostępne. Jest to poprawka dyskretyzacji, nie zmiana średnicy pędzla. Testy obejmują promienie niecałkowite i ten sam kształt przy 1024/2000.

Próg udziału niedostępnej powierzchni pozostaje 15%; nie obniżono wymagań przez zmianę tego progu. Osobno wykrywane są jednopikselowe terminalne ogony węższe niż pędzel i dłuższe niż dwie jego średnice, również gdy stanowią mały procent dużego pola. Krótkie narożniki nie dowodzą niemalowalności całego pola. Parametry klasyfikatora wymagają jeszcze próby na płótnie; nie zakładamy, że rzeczywisty okrągły pędzel zachowuje się jak idealny sztywny dysk.

## Koszt i blokady

Każda zaakceptowana operacja zapisuje problem przed/po, koszt koloru, koszt semantyczny i poprawę geometrii. Obowiązują równocześnie:

- odniesienie do dobrego baseline oraz przyrost błędu względem `originalCM` podczas scalania;
- lokalny limit ΔE76: 8 dla semantyki, 12 dla pozostałych obszarów;
- koszt pojedynczej operacji / liczba pikseli obrazu ≤ 0,01;
- suma kosztów / liczba pikseli ≤ 0,25;
- suma semantyczna (waga 4) / liczba pikseli ≤ 0,04;
- awaryjny limit 8% przemalowań, zachowywany pomiędzy ponownymi naprawami i zapisem projektu.

To konserwatywne ograniczenia eksperymentalne, nie dowód braku widocznej różnicy. `changeBudgetExceeded` oznacza, że limit odrzucił rozważanego kandydata; nie dowodzi, że budżet był jedyną przeszkodą. `noSafeMerge` może występować jednocześnie. Takiego wyniku nie wolno opisywać jako liczby pól rozwiązywalnych wyłącznie przez zwiększenie limitu.

## Reprodukcja

`node benchmark/local-repair-browser.cjs` tworzy lokalną galerię A/B/C i szczegółowy JSON w ignorowanym `benchmark/outputs/local-repair`. A to wynik bazowy oceniony tą samą QA, B to historyczna architektura globalnego Physical oceniona obecną QA, C to naprawa A. B nie jest bitowo identycznym zrzutem starej aplikacji: wykorzystuje wspólne aktualne miary pędzla dla porównywalności. Numeracja A/C jest zachowana. Zdjęcia prywatne pozostają lokalne. Można ograniczyć przypadki zmienną `PBN_IDS`.

Badanie portretu porównuje też czyszczenie 0/1/2/3 i wyłączoną korektę kolorów. Dotychczasowy `cleanStrips` chroni piksele semantyczne, ale nie jest pełnym modelem struktur. Nie włączono dodatkowych przebiegów domyślnie na podstawie jednego zdjęcia. Należy porównać włosy, futro i małe oczy na całym zbiorze przed taką zmianą.

Nie znamy nazwy pliku użytkownika dającego 600/50 i 564/404. Wiadomo: Picarta Standard, prawdopodobnie 45×55 cm. Liczb tych nie traktujemy jako odtworzonego testu.
