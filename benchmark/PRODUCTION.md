# Picarta — ustawienia pracy użytkowniczki

Ustalenia z 2026-10-05: referencja RGB, limit 30 kolorów (wynik może używać mniej), 1024 × 1024 / próg 16 pikseli (czasem 14) albo 2000 × 2000 / próg 13, najmniejsze pola najpierw, maksimum 100 000. Wymiary oznaczają ograniczenie z zachowaniem proporcji i bez powiększania.

Nowy importer rozdziela 18 wejść i 17 gotowych wyników w `DodatkoweReferencje/ReferencjePicarta`. `1.jpg` nie ma pary; `19.jpg` i `19b.png` mają różne proporcje. Manifest zapisuje sumy SHA-256, wymiary i ostrzeżenia. Zdjęcia, manifest z lokalnymi ścieżkami, wyniki pośrednie i galeria pozostają ignorowane przez Git. Nie publikujemy materiałów prywatnych.

## Odtworzenie

```
node benchmark/import-pairs.cjs
node benchmark/fetch-reference.cjs
node benchmark/production.cjs standard
node benchmark/production.cjs detailed picarta-7 picarta-10
node benchmark/production-gallery.cjs
```

Próba semantyki: `PBN_PAIRS=1 PBN_IDS=picarta-7,picarta-10,picarta-18,picarta-21 node tests/semantics.cjs` (zmienne środowiskowe ustaw odpowiednio dla powłoki). Galeria: `benchmark/local-production-gallery.html`.

## Co mierzymy

Wyniki zakończonego przebiegu: **18 wejść × 2 silniki przy 1024 px oraz 2 wejścia × 2 silniki przy 2000 px = 40 prób**. 38 zakończyło się wynikiem, dwie referencje przekroczyły 180 sekund (17 przy 1024 i 10 przy 2000). Agregat bez danych prywatnych: `production-summary.json`.

| Profil / pełne pary | Silnik | Średni ΔE76 ↓ | Średnia liczba pól | Użyte kolory |
|---|---|---:|---:|---:|
| 1024/16, 17 par | V2 | 9,8689 | 3567,53 | 30,00 |
| 1024/16, 17 par | Referencja RGB | 11,3043 | 3420,47 | 23,94 |
| 2000/13, 1 para | V2 | 10,1581 | 6385 | 30 |
| 2000/13, 1 para | Referencja RGB | 11,0958 | 5356 | 21 |

W standardzie średni błąd koloru spadł o **12,70%**, przy **4,30% większej liczbie pól** i większej liczbie wykorzystanych farb w tym samym limicie 30. Nie jest to eksperyment z identyczną faktyczną liczbą farb. Wszystkie ukończone wyniki mieszczą się w palecie Picarta. Jednej ukończonej pary 2000 px nie uogólniamy na cały zbiór. Przekroczeń czasu nie wliczamy do przewagi jakościowej.

Oba rdzenie dostają ten sam raster wejściowy po orientacji i zmniejszeniu przez Sharp, bez rozmycia, tę samą listę 117 RGB, limit 30 i seed 42. Referencja używa RGB oraz trzech przejść czyszczenia pasków i redukcji. Nasz silnik zachowuje dobór w LAB, w trybie pikselowym pomija czyszczenie pasków i później koryguje kolor całych pól. Są to różnice algorytmów, jawnie pozostawione w porównaniu.

ΔE76 mierzy wierność koloru względem wejścia, nie podobieństwo do gotowego wyniku narzeczonej ani jakość anatomii. Gotowe wyniki służą do oceny wizualnej: nie znamy dokładnych ustawień wszystkich z nich, nie rejestrujemy automatycznie kadrów. Porównanie rdzeni nie uruchamia detekcji twarzy. Osobne próby pełnego UI obejmują cztery portrety i zachowują proporcje wybranego płótna, co może dodać marginesy.

Nie porównujemy czasu całego UI z czasem rdzenia referencji: referencja w adapterze dodatkowo buduje kontury i etykiety; czasy obejmują również zapis i ocenę. Każdy proces ma limit 180 sekund. Błąd lub przekroczenie czasu zapisuje się jawnie; takich rekordów nie wolno zaliczać jako wygranej drugiego silnika. Dwa szczegółowe portrety nie zastępują pełnego badania 2000 px.

## Ochrona detali i granice

W profilu pikselowym długi pasek włosów nie jest usuwany tylko dlatego, że jest wąski. Pole dokładnie 16-pikselowe pozostaje przy progu 16; mniejsze jest kandydatem do scalenia. Rozpoznane brwi i inne ważne cechy oraz ochrona ręczna mają pierwszeństwo przed progiem. Wykrywanie brwi nadal zależy od landmarków i kontrastu obrazu; nie jest pełną segmentacją włosów.

W pełnym UI wykryto odpowiednio 1 / 3 / 1 / 4 twarze w referencjach 7 / 10 / 18 / 21 i niepuste maski brwi. To test działania, nie automatyczna ocena poprawności każdej maski. Między 72% a 79% pól tych szczegółowych portretów wymagało atlasu zamiast numeru wewnątrz pola. Zachowanie detali poprawia wierność, ale nadal wymaga pracy nad praktyczną czytelnością i oceny użytkowniczki. Cały audyt nie jest zamknięty.
