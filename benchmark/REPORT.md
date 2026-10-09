# Wybrane dowody i granice interpretacji benchmarków

Ten raport przechowuje obserwacje wizualne i ograniczenia eksperymentów, których same liczniki/testy nie wyjaśniają. Nie opisuje bieżącego planu ani stanu implementacji; ten jest w PROJECT-STATE.md. Wyniki liczbowe i provenance pozostają w istniejących JSON-ach.

## Kolor nie zastępuje oceny wyglądu

W próbie source-fidelity z 2026-10-08 lokalne scalenia usunęły wyspy koloru ust, ale również małe jasne refleksy oczu. Użytkownik zaakceptował usta i odrzucił jakość oczu. Globalne ΔE niemal nie odróżniało wersji usuwającej refleksy od późniejszej korekty zachowującej je. To dowód ograniczenia metryki, nie zalecenie powrotu do tamtego kodu. Dane: source-fidelity-summary.json i eye-highlight-summary.json. Liczby zmienionych pikseli w frozen-map repair nie mierzą całego pipeline.

W starszym semantic-microfield benchmarku oglądano pięć obrazów i powiększenia. W Picarta7 zniknął mały refleks po lewej stronie obrazu, mimo zachowanej rozpoznawalności głównych części oka. Nie można utożsamiać zachowania instancji klasy z zachowaniem każdego ważnego akcentu wizualnego.

## Smoothing

W kontrolnym Picarta22 porównanie long ze strong na już naprawionej mapie zmieniało jedynie kontury. Obejrzany pojedynczy crop miał łagodniejsze powtarzalne schodki, ale chronione narożniki pozostawały. Wcześniejsza próba zmieniała tolerancję po repair i porównywała niegotowe mapy; nie stanowi dowodu efektu samego smoothingu. Dane poprawnej próby: smoothing-long-summary.json. Brak testu fizycznego wydruku i dokładnej wektorowej dostępności pędzla.

## Automatyczny budżet

W końcowych porównaniach 2026-10-09 redukcja dogs-01 dotyczyła głównie ziemi/tła i faktury, a portraits-01 głównie skóry. Główne sylwetki oraz oczy/brwi/usta portretu pozostały rozpoznawalne w oglądanych pełnych obrazach. To ocena agenta, nie akceptacja użytkownika ani walidacja całego korpusu. Dogs-01 nie miał maski semantycznej w próbie animals-mode, więc nie dowodzi skuteczności ochrony semantycznej. Dane i początkowa odrzucona kalibracja: field-budget-summary.json.

Niższa początkowa gęstość 44 dawała limit poniżej bezpiecznie osiągniętej liczby pól psa; gęstość 60 pozostawiła zapas bez rozluźniania bramek strat. Nie jest to fizycznie potwierdzony standard. Pojedyncze czasy before/after zawierają cold/warm i obciążenie komputera. Kontrolowany syntetyczny pomiar diagnosis-reuse w consolidation-timing-summary.json dotyczy tylko tej operacji, nie całego generowania zdjęcia.

## Historyczne porównania z referencją

picarta-results.json i picarta-matched-fields.json używały 256 px, 20 kolorów oraz referencji LAB z redukcją od największych. Nie odtwarzają workflow RGB/30/1024–16 albo 2000–13/smallest-first. production-summary.json jest osobną próbą bliższą temu workflow; więcej użytych farb przy identycznym limicie nie oznacza identycznego budżetu kolorów. Timeouty referencji nie są zwycięstwami jakościowymi. Żaden z tych wyników nie dowodzi ogólnej przewagi w wygodzie malowania.

## Historyczny audyt

Wybrane unikalne ablacje z audytu architektury zachowano w DESIGN-AUDIT-PBN.md. Reszta dawnych opisów etapów ma odpowiedniki w JSON-ach, testach i historii Git. Nie odczytuj historycznej liczby blockerów jako wyniku bieżącej aplikacji.
