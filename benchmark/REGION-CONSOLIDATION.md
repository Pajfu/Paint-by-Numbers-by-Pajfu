# Region objective i wcześniejsza konsolidacja — 2026-10-08

Etap po686df5f. **Nie jest to certyfikacja produkcyjności.** Pozostały4 braki numerów w jednym zmierzonym zdjęciu; ręczna ocena wyglądu i szerszy zestaw pozostają otwarte.

## Architektura

Przygotowany raster → quantize → bazowe components/reduce/refine/noise/microfield → przypisanie numerów i realny glyph QA → **consolidateRegions** → baseline → końcowy Paintability Repair → QA/SVG.

To konsolidacja przed końcową naprawą, nadal po bazowym reducerze. Nie usunięto wszystkich wcześniejszych heurystyk ani nie przeniesiono całego celu PBN do samego quantize. Rekomendacje i coarse seed probes z `build(..., ov)` pomijają kosztowną konsolidację; ich wynik nie jest finalną oceną produkcyjną. CLI używa tej samej konsolidacji z dotychczasowym przybliżonym pomiarem fontu, więc nie obiecujemy identycznego układu cyfr z przeglądarką.

`consolidateRegions` wywołuje istniejące `repairBatch/evaluateLocalMerge/validateBatch`. Nie ma osobnej polityki wyboru sąsiada ani dodatkowego budżetu zmian. Najpierw usuwa pozostałe hard microfields, potem porządkuje kandydatów z unresolved/hard przed końcowym brush repair. Po każdej partii przebudowuje geometrie i sprawdza cały wynik.

Różnica względem final repair: dopuszcza union nadal bez numeru, jeżeli ubywa problematycznych pól i nie powstaje blocker w żadnym wcześniej dobrym regionie. Umożliwia to sekwencje kilku scaleń. Test:4 pasma po1×16 pikseli na tle z ręczną blokadą. Żadna para nie mieści numeru, więc strict repair nie wykonuje kroku. Consolidation scala3 razy, uzyskując jedno pole z rzeczywistym numerem i nie zmieniając chronionego tła. Liczba blockerów po zaakceptowanej partii musi ściśle maleć; brak poprawy zatrzymuje etap. Emergency cap512 jest jawnie raportowany.

Reference map i wykorzystany budżet przechodzą do końcowej naprawy, bez zerowania limitów. Stop reasons rozróżniają complete, noAdmissibleConsolidation, unknownBrush i emergencyCap. Docelowo należy rozszerzyć ocenę na zbędne regiony również wtedy, gdy mają numer, ale nie dają korzyści wizualnej; ta wersja nie próbuje scalać wszystkich takich pól.

## Wspólna ocena i źródło

`evaluateRegionChange` jest używany przez microfield cleanup i local merge; `evaluateMerge` pozostaje aliasem zgodności. Sprawdza manual lock, zachowanie cechy, spadek blockerów lub dopuszczalną poprawę geometrii. Warning wpływa na score, nie automatyczny reject.

Nowy `regionSourceEvidence` mierzy na przygotowanym RGB:
- przyrost średniego błędu LAB zmienianych pikseli;
- średni kontrast LAB usuwanej wspólnej granicy i liczbę jej odcinków.

Source score używa dodatniej części przyrostu błędu i kontrastu usuwanej granicy; uzupełniają go dotychczasowe koszty semantyki, ostrzeżeń oraz korzyści miejsca na numer/geometrii. To pierwsza polityka przetestowana syntetycznie, nie skalibrowany model percepcyjny. Nie traktujemy gradientu jako pewnego rozpoznania ważnej cechy. Globalne budżety pozostają liczone względem mapy farb, więc wspólna ocena nie jest jeszcze pełnym globalnym source-fidelity objective. Zachowano istniejące progi koloru/piksela/fontu/pędzla.

Test kontrolowany: identyczna mapa farb, różne rzeczywiste RGB po lewej/prawej. Cleanup zmienia wybranego odbiorcę zgodnie ze słabszą granicą, zamiast widzieć tylko ΔE palety. Manual zawsze blokuje, również gdy score jest korzystny.

Nowe wyniki zachowują `sourceRGB` (3 bajty/piksel), kopiowane do Workera bez transferu żywego bufora. Projekt przechowuje bezstratne base64 (4 znaki/piksel), z walidacją długości i formatu. Starsze projekty bez źródła nadal działają z jawnym `sourceEvidence.available=false` i dotychczasowym kosztem palety; nie rekonstruujemy rzekomego źródła z farb. Przykładowo2000×2000 dodaje około16 MB do nieskompresowanego JSON. Plik projektu nadal zawiera prywatny obraz — nie commitować takich projektów.

## Dodatkowa korekta glyph search

Filtr centrów uwzględnia późniejsze przesunięcie pół piksela (maksymalnie√0.5), aby nie odrzucać przedwcześnie poprawnego położenia w parzystej szerokości regionu. Końcowy `labelFits` nadal wymaga pełnego poligonu z otworami, font4.5pt i margines0.15mm. Nic nie jest uznawane za czytelne na podstawie samego filtra.

Po konsolidacji normalnego build ponownie liczony jest istniejący semantic structure warning. Nie jest to pełna anatomiczna walidacja po całym final repair — ten punkt audytu nadal pozostaje otwarty.

## Wynik jednego realnego porównania

user-65:65×65cm,26 kolorów,detail4,Picarta1024,Auto,seed42. Hashe przygotowanego rastra i semantic mask zgodne przed/po. Szczegółowe provenance i metryki: `consolidation-summary.json`. To porównanie pełnego pipeline, nie mieszanie raw baseline i final. Nie utożsamiać z dokładnym projektem starego zrzutu1904/306.

| Metryka final | Przed | Po |
|---|---:|---:|
| pola |2587|2611|
| unresolved / blocking |4|4|
| singleton / hard microfields |0 / 0|0 / 0|
| whole-field brush blocker |0|0|
| label coverage |99.845%|99.847%|
| średnie ΔE |8.29216|8.28580|
| semantic weighted ΔE |8.57290|8.56630|
| source-edge recall proxy |.55602|.55833|
| below6.45mm² warning |54|58|
| thin-tail warning |620|623|
| brush inaccessible warning |1315|1342|
| label margin min / p10 / mean mm |0 / .00781 / .59279|0 / .00781 / .58570|
| final repair passes |18|4|

Wczesna konsolidacja:523→52 blockerów,458 zaakceptowanych scaleń,18 przebiegów, `noAdmissibleConsolidation`. Final:4 blockery, `noAdmissibleRepair`. Razem nowy pipeline ma18+4 przebiegi, więc nie deklarujemy przyspieszenia tylko dlatego, że final repair ma4. Ostrzeżeń miejscami jest więcej, średni margines niższy. To nie jest jednoznaczna poprawa wszystkich wymiarów ani potwierdzenie wyglądu. Changed pixel fraction i rzeczywista rozpoznawalność nie zostały tu zmierzone; nie zastępować ich ΔE.

## Walidacja i dalej

82 unit PASS; production-browser i exports PASS; worker parity/cancellation PASS, rozszerzony także o consolidation. Testy obejmują chain merge, manual impasse, source edge, RGB/project roundtrip i compatibility. Dużej galerii nie generowano.

Następnie: ręczna ocena wyglądu na znanym portrecie/zwierzęciu, analiza4 pozostałych blockerów (w tym numeracji), stabilna kalibracja source score, rozszerzenie region objective na wizualnie zbędne pola i soft confidence-aware feature semantics. Nie rozluźniać arbitralnie limitów, nie zmniejszać brush/font i nie maskować pozostałych blockerów.
