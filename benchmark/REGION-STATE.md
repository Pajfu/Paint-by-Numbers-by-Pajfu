# Aktualny stan regionów i numeracja — 2026-10-08

Etap po 0995046. Cel: usunąć potwierdzone E/W z DESIGN-AUDIT-PBN i bezpiecznie domknąć pierwszą propozycję N. Nie jest to wdrożenie docelowej wczesnej konsolidacji PBN.

## Zmiany

- `reduce/absorb` aktualizuje a.id dla każdego przeniesionego piksela, bbox, compactness oraz istniejący graph kontaktów. Wcześniej ID wskazywało nieaktywne źródło.
- Radius union nie jest maksimum radius składników. Po merge jest jawnie nieaktualny (`null`). Jeżeli dana ścieżka korzysta z radius, przed decyzją oblicza dystans na lokalnym bbox aktualnego componentu. Area-only Picarta nie płaci kosztu pomiaru, którego nie wykorzystuje. Progi nie zostały podniesione.
- Odbiorca ręcznie chroniony jako cały component jest uwzględniany także podczas sprawdzania pośredniego połączenia z sąsiadem o tej samej farbie. Nie wystarcza sprawdzenie protect w jednym pikselu brzegu.
- `initialLabelNumbers`: ranking korzyści z krótkiego numeru jest tylko propozycją. Weryfikacja mierzy wszystkie faktyczne numery i przyjmuje propozycję jedynie przy spadku unresolved bez utraty wcześniej czytelnego pola. Remis/regresja zostawia dotychczasowe numery. Działa tylko przy tworzeniu nowych numerów, bez ręcznych label overrides. Saved projects i następne rf nie renumerują.

## Testy

75 testów jednostkowych PASS. Nowy test instrumentuje reducer bez dodawania publicznego debug API i sprawdza po każdej absorpcji area, ownership, bbox, perimeter i sąsiedztwo; każdy użyty radius porównuje z pełnym rebuild facets. Osobno manual bridge, poprawa numeracji, odrzucenie regresji rzeczywistych cyfr i stabilność rf/reload.

Synthetic repro dawnych połówek20×20: przed zmianą200 pikseli miało stary ID; teraz0. Dawny radius4.5 zastąpiony jawnie nieobliczonym, a zmierzony union ma9.5. Test nie myli braku pomiaru z zerową szerokością. Szachownica nadal daje400 singletonów po quantize: problem fundamentalnej kwantyzacji/region consolidation pozostaje otwarty.

## Ograniczenia i kolejność dalej

## Kontrola integracyjna i mały pomiar

PASS: production-browser (1024/2000, deterministyczność, manual conflicts), paintability-worker, exports. Małe A/B user-65: identyczne hashe przygotowanego rastra i maski, 3175 pól →3175, unresolved553→553, hard0→0, źródłowe ΔE8.232848773→8.232848773. Propozycja numeracji nie została przyjęta; nie ma podstaw do ogłaszania poprawy na tym zdjęciu. To baseline przed production repair, nie finalny output. Dane: `region-state-summary.json`.

Próby kota przerwano po długim obliczaniu w obu wersjach; nie ma wyniku ani wniosków o jego jakości. Nie generowano galerii. Przed szerszym benchmarkiem należy profilować koszt wyszukiwania/semantyki; nie zwiększać liczby pełnych prób bez potrzeby. Formatowanie pliku probe podczas uruchomienia ujawniło dodatkowy problem provenance: runner teraz hashuje raz uchwycony tekst rzeczywiście wstrzyknięty do przeglądarki, zamiast odczytywać zmienny plik na końcu. Ograniczenie bieżącego probeHash opisano w JSON; nie dotyczy hashy build/input/mask.

Numeracja jest ostrożną propozycją, nie optymalnym przypisaniem farb do numerów. CLI ma inny model pomiaru czcionki i nie otrzymało tej optymalizacji numeracji. Nie deklarujemy parytetu jego cyfr z UI.

Kolejny większy etap: wspólny evaluateRegionChange z source fidelity i source-edge evidence, potem early label-aware region consolidation. Aktualny evaluateMerge pozostaje częściowym kontraktem dopuszczalności, a zachowanie semantyki nadal wymaga poprawy confidence/feature level. W tym etapie nie zmieniano budżetów fidelity ani brush/font, nie generowano galerii.
