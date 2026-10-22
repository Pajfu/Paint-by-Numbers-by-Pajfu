# Project State

## Working rules
- Zachowuj nieznane lokalne zmiany; przed pracą sprawdź Git. Edytuj źródła `src/`, nie wygenerowany HTML.
- Nie commituj prywatnych zdjęć, projektów, geometrii, palet użytkownika ani lokalnych ścieżek. Dowody wizualne pozostają w ignorowanym `benchmark/outputs/`.
- Nie merge'uj do main ani nie zmieniaj opublikowanych tagów/wydań bez polecenia. Kandydat 3.2.1 trafił na main na polecenie użytkownika, ale publikację następnie zatrzymano. Nowy release wymaga ponownego polecenia; starsze wydania pozostają niezmienione.
- Po zmianach uruchamiaj właściwy build/testy. Porównania zdjęć wykonuj po istotnych etapach; zapisuj wygląd oraz czas całości i faz. Bez rutynowych dużych galerii.
- Nie twórz HANDOFF/AGENTS ani kolejnych plików statusowych. Ten dokument opisuje bieżący stan; README używanie programu. Historia pozostaje w Git i wynikach benchmarków.
- Zachowuj zgodność `.pbn` v3 z 3.0.0 Final i opublikowanych wyników automatyzacji. Nieaktualny cache ma pełny bezpieczny fallback; nie nadpisuj starych plików. Zgodność formatów sprzed Final nie jest wymagana.
- Własny kod: zasady własnościowe Mikołaja Pawełka w LICENSE. Nie zmieniaj licencji/widoczności repo bez polecenia; zachowuj prawa składników zewnętrznych i atrybucje. Dokumenty nie są certyfikatem wyłączności do AI ani cudzego kodu.

## Verified revision
- Branch: `color-popup-exclusions`; baza `89cba82d9c409821443b0f8e1489fa800efc5479`; aktualizacja: 2026-10-22. Main nadal zawiera kandydat `ed9547b` 3.2.1. Publikacja zatrzymana przez użytkownika przed tagiem/release; ostatnie wydanie `v3.2.0`. Helpery publikacji mają marker stop. Nowe wydanie wymaga ponownego polecenia i świeżych paczek zawierających te poprawki.
- Build, 507 unit i cztery browser PASS: korekty zamówień, workflow, wznowienie korekt, AI variants. Dowód: `benchmark/order-editor-regeneration-results.json`. Generuj ponownie działa też w przypisanym edytorze automatyzacji: popup i pasek narzędzi, bieżące ustawienia/wykluczenia, ten sam pipeline i pełne QA; wynik jest lokalnym draftem. Zapis nowej wersji korzysta ze wspólnego append-only publishera, tego samego zdjęcia/wariantu i przypiętego parenta. Zwykły zapis ręcznych edycji nadal nie regeneruje.
- Regresje: faktyczne usunięcie wykluczonego RGB, niezapisany nowy draft, zachowane pochodzenie projektu, odmowa/błąd/anulowanie bez utraty obrazu, zapis/fresh import/restart, niezmienione pliki starej zatwierdzonej wersji, historia oraz nadrzędny projekt i niezapisane ustawienia innego zdjęcia. Ochrona minimum fontu/pędzla przy akceptacji nowego wyniku; stale editor, brak listy i inny kadr nadal blokują przypisanie/zapis. Raport rozróżnia `editor-regeneration` i `manual-edit` oraz zapisuje czasy i wykluczenia.
- Przykłady lokalne: `benchmark/outputs/optimization-review/order-edit/order-regenerate-popup.png`, `regenerated-editor.png` i `timings.json`. Syntetyczna integracja; bez twierdzeń o szybkości lub wyglądzie zdjęć. Poprzedni dowód stałego statusu/stopki i przewijania popupu: `benchmark/popup-exclusion-results.json`.
- Historia: `benchmark/palette-export-results.json` (10 browser), `benchmark/release-3.2.1-results.json` (wstrzymany kandydat), `benchmark/release-3.2.0-results.json` (wydanie z pełnymi 57 browser/CI i zgodnością Final). Inventory 39 core + 19 extended; pełnych 58/live nie ponawiano przy tym etapie. Historyczne raporty zachowują własny zakres/revision.
- OpenAI sprawdzane wyłącznie z atrapą płatnego API/modeli, przy rzeczywistym generatorze/QA/eksporcie. Ponowne generowanie edytora używa źródła z otwartego projektu, nie przygotowuje nowego zdjęcia przez API. Zero płatnych prób; rzeczywista jakość/dostęp konta niezweryfikowane.

## Product goal
Rozpoznawalny obraz z sensownymi, wygodnymi polami i czytelnym numerem w każdym polu na docelowym płótnie. Zachowywać ważną strukturę bez utrwalania każdej tonalnej wyspy; bez krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil/trudność → detekcja human/pet i sparse contrast evidence → ważona paleta i assignment LAB → bazowa redukcja z oceną źródła/geometrii/numeru → korekta kolorów → semantic noise i smallest-first microfield cleanup → ograniczone scalanie tekstury i poziomowe uproszczenie → budżet pól/per-number ze wspólnym evaluatorem → konsolidacja i local repair → opcjonalny neck repair oraz ograniczony tail pass → transakcyjna końcowa redukcja do limitu → geometria/numery/QA → adaptive shared contours w Workerach → pełna walidacja grafu/numerów → vector disk-opening z lokalnym fallback → vector brush core → końcowa semantyka/source account → publikacja.

Automatyzacja może przygotować zatwierdzony kadr przez opcjonalny lokalny łącznik OpenAI, a następnie uruchamia ten sam pipeline niezależnie dla źródła i AI. Domyślnie wariant źródłowy, bez API.

Edycja kolorów/kształtu publikuje jawny draft. Zakończenie edycji lub eksport przygotowują rzeczywistą geometrię/numery i pełne QA bez automatycznego przemalowania ręcznej mapy. Zestaw eksportów zamówienia korzysta następnie z jednej świeżo sprawdzonej, prywatnej kopii rysunku.

## Verified working
- **Segmentacja i detale:** regresje singletonów/hard microfields, numerów, ręcznej ochrony i mierzonego kontrastu; source ledger wspólny dla opcjonalnych zmian i późniejszych napraw. Diagnoza rozróżnia blocking i lokalne warningi. To nie certyfikat anatomii/malowalności wszystkich wejść.
- **Kontury:** adaptive 1,2 mm zaakceptowany przez użytkownika. Wspólna geometria, nieruchome junctions/manual, pełne kontrole tolerancji/przecięć/numerów/pędzla i bezpieczne fallbacki. Równoległy fitting zachowuje wynik; GPU nie jest używane do fittingu.
- **Trudność/rekomendacje:** analiza po wyborze poziomu automatycznie stosuje ustawienia; cele kolorów 18/20/23/26/29, automatyczny zakres 18–29, ręczny 6–38. Analiza uwzględnia obraz, poziom i orientację; kadr można poprawić. Budżet pól zależy od płótna/kadru/poziomu. Poprawny finał przekraczający automatyczny limit może jawnie przejść na Ekspercki; własny limit i pozostałe QA pozostają wiążące.
- **Edycja:** zoom, stały przesuwany panel kolorów, najpierw sąsiedzi, próbnik, Undo/Redo i transakcyjne przesuwanie wspólnej granicy. Zwijany panel Kolory obrazu w ustawieniach/edycji/eksporcie rozróżnia farby użyte, dostępne, wyłączone i wykluczone; przywracanie pojedynczo/wszystkich, stan z projektu/sesji, tryb free i blokada zmian podczas zadania mają regresję. Samo wykluczenie nie przemalowuje bieżącej mapy. Przycisk Generuj ponownie stosuje je bez wracania do ustawień, zastępując wynik po potwierdzeniu niezapisanych edycji; Przywróć zmianę nadal oznacza Redo. Ponowna generacja działa także w przypisanym edytorze korekty zamówienia; aktualizuje powiązanie dopiero po sprawdzeniu źródła/kadru i parametrów ochrony. Zapis kolejnej wersji pozostaje osobnym krokiem. Seria edycji kolorów odracza kosztowne przygotowanie do finalizacji/eksportu. Anulowanie/błąd zachowują dotychczasową pracę.
- **Ochrona pracy/import:** niezapisane poprawki chronione przy zamykaniu i zastępowaniu obrazu/projektu/generacji/AI, także po Undo/Redo. Save point tylko dla faktycznie zapisanego wyniku. To ostrzeżenie, nie autosave. `.pbn` wymaga zgodności mapy/px/cm/płótna/orientacji, poprawnych parametrów i odrębnych numerów różnych farb; niepoprawny import odrzucany atomowo. Clean/draft Final zachowują mapę, manual mask i UUID.
- **AI i palety:** spóźnione wyniki wiązane ze źródłem/kadrem/zadaniem/kolejnością; oba importery palet walidują przed publikacją. Zmiany aktywnych farb/RGB/kolejności identyfikowane SHA-256; zmiana samej nazwy nie unieważnia używanych farb. Brak palety blokuje kolejkę przed startem. Stare wyniki pozostają czytelne z jawnym brakiem potwierdzenia zawartości palety.
- **Automatyzacja:** foldery zamówień, zatwierdzanie kadru, paleta zdjęcia, kolejka/anulowanie, opcjonalne dwa obrazy jednocześnie, niezależne wersje źródłowego zdjęcia, komplet PNG/SVG/.pbn/raport, ocena i poprawione wersje. Oryginały/wyniki nie są nadpisywane. Transakcje zapisów i konflikty drugiej sesji mają regresje. Poczta nie jest podłączona.
- **Opcjonalne OpenAI w automatyzacji:** źródłowy/AI/oba, odrębne wersje i akceptacja, porównanie z zachowaniem zoomu, edycja AI i zgodna linia pochodzenia projektu. Zatwierdzony kadr PNG bez EXIF/nazw, receptura pbn-natural-v1. Łącznik tylko loopback, klucz wyłącznie w środowisku procesu, capability+same-origin, limit prób. Trwały cache/deduplikacja i brak automatycznego ponowienia niepewnego żądania; wynik zapisany w zamówieniu działa bez łącznika. Zmiana palety/trudności ponownie używa przygotowania. Spóźniona odpowiedź/anulowanie/błąd zachowują źródło. Testy z atrapą płatnego API, bez oceny rzeczywistej jakości.
- **Eksport:** wzornik do 10 próbek w rzędzie z numerem/RGB; osobny arkusz `ponumerowany-paleta.png` z białym marginesem i legendą pod obrazem, do 150 DPI, bez zmiany pozostałych DPI. Dodatkowy plik powstaje także przy poprawkach zamówień; odczyt dawnych zestawów bez niego pozostaje poprawny. Świeże QA raz na zestaw automatyzacji, prywatne ścieżki/etykiety/paleta zamiast pełnej kopii fitting graph. SVG i PNG używają tych samych rendererów co zwykły eksport. Metadane pochodzenia obejmują deterministyczny build ID.
- **Pamięć/start:** Undo zachowuje 20 skompresowanych wpisów; przyspieszające widoki mają szacowany budżet 64 MiB, po usunięciu przechodzą pełne odtworzenie/QA. Kodowanie nieruchomych obrazów współdzielone, canvas nie jest cache'owany. Zapis i odczyt mają zgodny limit 250 MiB. Inspektor zamówienia tworzony dopiero po wyborze zdjęcia (regresja 500 kart).
- **Modele:** izolowane generatory współdzielą runtime modeli podczas aktywnych zadań i 90 s bezczynności, nie maski/wyniki zdjęć. Testy lease/cancel/retry/zwolnienia oraz rzeczywista inferencja na portrecie, okularach, kocie i psie: dokładnie te same wyniki i maski.
- **Optymalizacje bez zmiany polityki jakości:** report-only source ledger bez kopii/proposal buffers; dokładnie te same raporty RGB/LAB/no-source. Ponowne użycie właśnie obliczonych facets przy ręcznej edycji. Zawężony revision kandydatów konturów nie omija pełnej bieżącej walidacji.
- **Bieżące porównanie:** jeden pies, identyczne ustawienia/fabryczna paleta: 1020 pól, zero braków, dokładnie ta sama mapa/geometria/etykiety/SVG (bez zmiennych metadanych) i piksele trzech PNG. Zestaw 3 SVG + 3 PNG przy 72 DPI: średnio 1167,3 → 871,4 ms (−25,35%; dwie naprzemienne próbki po rozgrzaniu; pomiar zawiera dekodowanie/hash pikseli). Diagnoza/micro/semantyka 6/6/9 → 1/1/1. Pełna generacja ma tylko po jednej zimnej obserwacji, bez deklaracji ogólnego speedupu. Lokalne obrazy i czasy: `benchmark/outputs/optimization-review/audit-fixes-final-2026-10-20/`.

## Open P0
Brak potwierdzonego otwartego P0 w sprawdzonym zakresie. Nie oznacza to przebadania wszystkich wejść; dawne zgłoszenie stress input bez pełnego snapshotu pozostaje niezweryfikowane.

## Open P1
- **NOT VERIFIED — rzeczywiste OpenAI:** użytkownik nie ma jeszcze klucza. Brak potwierdzenia dostępu do modeli na jego koncie, kosztów, czasu i zachowania tożsamości/detali. Przyszły mały pilotaż porównujący źródło i AI, także obraz ilustracyjny oraz profil Szczegółowy. Testy mock nie dowodzą poprawy wyglądu. API osobno płatne; nie obiecuj kosztu ani anulowania opłaty.
- **NOT VERIFIED — odbiór operatora:** ręczna edycja krawędzi ma regresje transakcji/topologii/QA, ale precyzję chwytu, promień i detale po adaptive trzeba ocenić na rzeczywistym wzorze. Zwężenie może prawidłowo utworzyć blocker wymagający korekty; nie omijać QA.
- **NOT VERIFIED — fizyczne farby/wydruk:** fabryczne 150 kolorów ma walidację i regresje, nie zgodność z zapasem operatora ani pełny odbiór fotograficzny. Pilotaż na rzeczywistej lokalnej palecie. Font 4,5 pt bez fizycznej próby; użytkownik obecnie nie może drukować. SVG korzysta z ogólnego sans-serif bez osadzonego fontu.
- **PARTIALLY FIXED / NOT VERIFIED — Chrome w tle:** międzyfazowe timery zastąpione kolejką zadań, ale brak wiarygodnej próby hidden/freeze w docelowym zminimalizowanym Chrome. Energy Saver/throttling i sen systemu pozostają niezależne. Użytkownik odłożył ręczny test.
- **PARTIALLY VERIFIED — jakość heurystyk:** analiza na małej kopii, poziomy trudności, sparse contrast evidence oraz tail/neck/brush wymagają szerszej kalibracji. Modele pędzla to referencyjny dysk, nie spiczasta końcówka. Brak warningu nie dowodzi braku bottleneck; nie wszystkie części zwierzęcego oka są osobno rozpoznawane. `preventNarrowBridges` off/testowe; repeated lobe numbers opt-in.
- **PARTIALLY OPTIMIZED — pozostały koszt:** trudna inicjalizacja eye repair, pełne zaakceptowane refresh i contour guard/opening nadal kosztowne. Dalsze zmiany wymagają świeżego profilu i równoważności; nie obcinać QA ani search dla czasu. Historyczne skrajne wall times (739/1266 s) mają niepotwierdzony udział snu/hibernacji, nie dowód bieżącego błędu fittingu.
- **PARTIALLY FIXED — niższy poziom trudnego obrazu:** niektóre zdjęcia nie osiągają Standardu bez naruszenia źródła/detali. Automatyczny Ekspercki rozwiązuje sam konflikt limitu, nie dowodzi lepszego uproszczenia. Nie wymuszać liczby pól stratą jakości; szerszy planner dopiero po wykazaniu celu produktowego.
- **NOT VERIFIED — prawa przed zewnętrzną dystrybucją:** dokumenty własnościowe nie certyfikują zakresu ochrony wkładu człowieka/AI ani historycznego łańcucha praw. Brak pełnego audytu wszystkich przechodnich zależności/binariów/modeli; respektować ich licencje i notices.

## P2 / later
Po pilotażu: dalsze optymalizacje wyłącznie według pomiarów (lokalna przebudowa geometrii, delta historii, alokacje fitting/repair). GPU dopuszczone po wykazaniu zysku i równoważności; brak zweryfikowanego backendu. Integracja poczty pozostaje przyszłym etapem. Przygotowanie OpenAI jest opcjonalną funkcją wydania 3.2.0; kalibracja jakości/kosztu wymaga pilotażu z rzeczywistym API.

## Important invariants
- Manual = hard lock całego komponentu/granicy; automatic semantics = soft preservation struktury.
- Font domyślny minimum 4,5 pt, margines 0,15 mm, reference brush 1 mm. Nie zmniejszaj dla pozornego sukcesu.
- Zero zaakceptowanych non-manual singletonów/hard microfields; hard minimum 2,75 mm² eksperymentalne. Manual conflict jawny; 6,45 mm² jest progiem ostrzegania, nie bezwarunkowego usuwania.
- Adaptive default 1,2 mm nie zmienia mapy/palety/numerów/topologii; granice dokładnie shared, junctions/manual nieruchome, dwukierunkowa tolerancja w mm z niepewnością. Pełne baseline/final QA także po fallback.
- Brak numeru, hard microfield, potwierdzona niemalowalność całego pola, niewiarygodny pomiar i jawny konflikt wymagają reakcji. Lokalny brush/tail/neck warning nie wymusza naprawy i sam nie blokuje eksportu. Extra labels nie zawyżają coverage.
- Draft nie jest certyfikatem QA. Finalizacja edycji nie przemalowuje ręcznej mapy ani nie uruchamia region repair. Smoothing nie naprawia topologii regionu.
- Source ledger liczy dodatni wzrost źródłowego ΔE względem original quantization w bieżącej palecie; poprawa innych pikseli nie kasuje szkody. Opcjonalne mean loss 2,4 / semantic mean loss 1,2; tag 3 waga 1, ≥4 waga 4. Obowiązkowe hard cleanup może przekroczyć limit, ale nadal jest rozliczane; późniejsze etapy nie dostają nowego konta. Changed fraction to diagnostyka, nie samodzielne veto.
- OpenAI opt-in: wybór wariantu nie wysyła zdjęcia; dopiero generowanie. Nigdy nie zapisuj klucza API w HTML/przeglądarce/PBN/zamówieniu. Oryginał i istniejące wyniki pozostają nienaruszone; warianty mają odrębne liczniki. Timeout/anulowanie nie uprawniają do automatycznego powtórzenia płatnego żądania. Limit prób nie jest limitem USD.
- Zapisane krzywe są kandydatem do pełnej bieżącej walidacji; hash/build ID/podgląd/metadane UUID nie uprawniają do eksportu ani nie uwierzytelniają licencji. Nie umieszczaj kluczy prywatnych w repo/HTML.

## Useful test commands
```sh
pnpm build
pnpm test
pnpm test:browser                 # 39 core, CI
pnpm test:browser:extended        # 19 dodatkowych
pnpm test:browser:all             # komplet 58 bez live
pnpm test:browser:live            # modele/sieć, 4 publiczne zdjęcia
node scripts/test-browser.cjs all --list
node tests/audit-fixes-browser.cjs
node --test tests/ai-bridge.test.cjs tests/order-variants.test.cjs
node tests/ai-variants-browser.cjs
pnpm benchmark:semantics         # opcjonalny corpus zdjęć, nie CI
```
Benchmarki wymagające prywatnych snapshotów nie są domyślnymi testami. Porównania: te same wejścia/paleta/ustawienia, rozgrzanie i naprzemienne A/B, czas całości oraz faz; osobno cold/warm modeli. Nie wyciągać procentu całej generacji z pomiaru jednej fazy.

## Next single task
**Odbiór ponownej generacji w edytorze automatyzacji.** Po zapisaniu ewentualnych poprawek odświeżyć główną aplikację i ponownie otworzyć edycję wyniku. Sprawdzić wykluczenie → Generuj ponownie → ocenę podglądu → Zapisz nową wersję zamówienia. Ukończenie: potwierdzona wygoda obsługi. Publikacja pozostaje wstrzymana do nowego polecenia. Realne OpenAI, wydruk i zminimalizowany Chrome nadal otwarte w P1.
