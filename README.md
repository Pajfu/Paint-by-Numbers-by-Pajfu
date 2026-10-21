# Malowanie po numerach

Lokalny generator Paint by Numbers: dobiera farby, tworzy pola i wspólne kontury, dopasowuje numery oraz pozwala poprawić wynik przed drukiem. Podgląd z problemami można zapisać; eksport szablonu wymaga przejścia kontroli jakości.

## Uruchomienie

Wydanie **3.2.0 Final**: pobierz `malowanie-po-numerach.html` lub paczkę ZIP z [wydań projektu](https://github.com/Pajfu/MalowaniePoNumerachCodex/releases/tag/v3.2.0). Do zwykłego generowania wystarczy rozpakować ZIP i otworzyć HTML. Paczka zawiera również opcjonalny łącznik OpenAI, opisany poniżej, oraz dokumenty licencji. Plik `SHA256SUMS.txt` pozwala sprawdzić pobrane pliki. Branch `main` zawiera wersję wydaną; dalsze zmiany rozwijamy na osobnych branchach. Zachowujemy obsługę projektów `.pbn` zapisanych od **3.0.0 Final** (format v3). Zapisz własną paletę także jako osobny JSON do przenoszenia między komputerami.

Otwórz `malowanie-po-numerach.html` w Edge lub Chrome. Serwer nie jest potrzebny. Podstawowy silnik pracuje lokalnie. Detekcja twarzy i zwierząt pobiera bibliotekę, WASM i modele MediaPipe z sieci; sama analiza odbywa się lokalnie. Ręczny przepływ AI jest osobną funkcją wymagającą świadomego użycia.

Przerwy między etapami obliczeń korzystają z kolejki zadań przeglądarki zamiast odświeżania ekranu lub łańcucha timerów. Zmniejsza to podatność na ograniczanie timerów w tle. Chrome nadal może zamrozić lub usunąć nieaktywną kartę, a uśpiony komputer nie wykonuje obliczeń. Jeżeli praca staje po schowaniu okna, sprawdź oszczędzanie pamięci/energii przeglądarki i ustawienia uśpienia; samo wyłączenie obrazu na ekranie nie jest testem zakończenia generacji.

## Przygotowanie obrazu

1. Kliknij **Wybierz obraz**. Zapisany projekt `.pbn` możesz otworzyć przyciskiem w nagłówku.
2. Wybierz fizyczny rozmiar płótna (w tym 55×75 cm), sprawdź proponowaną orientację i ustaw kadr. Kliknij **Zatwierdź kadr**. Obrót i zoom są przy obrazie; dodatkowe narzędzia są zwinięte.
3. Wybierz profil **Standard / Szczegółowy** i poziom trudności. Analiza automatycznie zastosuje rekomendowaną liczbę kolorów (18–29). Nie zmieni już zatwierdzonego kadru. Kolory, paletę i pozostałe opcje znajdziesz pod **Dostosuj ustawienia**.
4. Kliknij duży **Generuj wzór**. Po zakończeniu pojawi się edytor. Sprawdź wygląd i problemy pól; możesz zmienić farbę, scalić/podzielić pole, chronić detal lub przesunąć numer. Dostępne są Cofnij/Ponów (20 zmian). Przyciski **Pola i numery / Ukończony obraz** przełączają podgląd w edytorze, zachowując zoom i przesunięcie. Ukończony obraz pokazuje bieżące kolory bez konturów i numerów; edycja kliknięciem jest w tym widoku wyłączona. Samo przełączenie nie przelicza wzoru ani nie kończy oczekującej serii poprawek.
5. Wybierz **Przejdź do eksportu**. Program zakończy oczekującą serię zmian i sprawdzi wzór. Przy blokadzie pokaże pola do poprawy. Lokalne ostrzeżenie pędzla nie musi blokować eksportu.
6. Na ekranie eksportu wybierz podgląd, DPI i PNG/SVG lub druk A4/A3. **Wróć do edycji** zachowuje powiększenie i przesunięcie obrazu. Projekt `.pbn` zapiszesz przyciskiem w nagłówku.

Analiza porównuje do ośmiu palet w zakresie **18–29 kolorów**, przy niezmienionej wybranej trudności. Cel to około **18 / 20 / 23 / 26 / 29 kolorów** dla poziomów Bardzo łatwy / Łatwy / Standardowy / Trudny / Ekspercki. Wśród wariantów o błędzie kolorów i ważnych detali zbliżonym do najlepszego preferuje liczbę najbliższą celowi, przy remisie mniejszą. Dla wymagającego zdjęcia może odejść od celu w zakresie 18–29, aby zachować jakość. Wyższa trudność daje mniejszą tolerancję dodatkowego błędu. Jest to heurystyka na małej kopii, nie certyfikat wyglądu ani końcowej malowalności. Próg małych pól w próbce jest przeliczany proporcjonalnie do kwadratu rozdzielczości względem pełnego obrazu. Faktyczny wynik może użyć mniej farb niż ustawiony limit, szczególnie gdy dostępna paleta ma mniej niż 18 farb. Ręczny wybór nadal obejmuje 6–38.

Orientacja jest dobierana według proporcji zdjęcia i płótna, tak aby zachować większą część zdjęcia. Przy remisie pozostaje dotychczasowa; program nie gwarantuje tą heurystyką zachowania każdego ważnego obiektu na brzegu kadru. Ręczny wybór orientacji i orientacja zapisanego projektu są respektowane przy kolejnej analizie. **Przelicz rekomendowane ustawienia** ponawia dobór po zmianie kadru lub innych parametrów. Rekomendacje nie uruchamiają generowania. Anulowanie, błąd lub zmiana wejścia w trakcie analizy nie publikuje nowych kolorów. Zatwierdzony kadr nie jest zmieniany podczas analizy.

Górny pasek prowadzi przez cztery etapy: kadr, ustawienia, edycję i eksport. Stały boczny panel zastępują ustawienia kontekstowe i okno opcji dodatkowych. Podczas analizy kadru i generowania widać nazwę etapu oraz przycisk anulowania. Pasek pokazuje zmierzony postęp bieżącego etapu albo oczekiwanie; nie udaje procentu całego zadania. Podsumowanie wzoru oddziela blokady eksportu od uwag. Pełne dane są w zwijanych szczegółach oraz raporcie pól.

**Zaawansowane → Otwórz automatyzację** otwiera przygotowanie folderów zamówień. Program zapamiętuje kategorię w przeglądarce i wraca do niej po ponownym uruchomieniu. **Zwykłe generowanie** zachowuje otwarty obraz/projekt; z edytora można wrócić przyciskiem **Automatyzacja** w nagłówku. Wybór kategorii nie jest częścią projektu `.pbn`. Gdy przeglądarka blokuje preferencje, nadal można przełączać kategorie podczas bieżącej pracy.

Lokalna naprawa kształtu pokazuje liczbę sprawdzonych pól i prób. W trudnym przypadku kończy poszukiwanie po ograniczonej liczbie kosztownych prób i pokazuje podgląd do edycji wraz z powodem zatrzymania. Nierozwiązane problemy nadal blokują eksport szablonu.

Niezapisane poprawki są chronione przy zamykaniu karty, wczytywaniu innego obrazu/projektu i zastępowaniu wzoru nową generacją lub obrazem AI. Zapis `.pbn` albo potwierdzony zapis poprawionej wersji zamówienia kończy ten stan. Przeglądarka może wymagać wcześniejszego kliknięcia w kartę, aby pokazać ostrzeżenie przy zamykaniu. Nie jest to automatyczna kopia zapasowa.

W edytorze użyj kółka myszy lub przycisków +/− (50–800%). **Dopasuj** przywraca widok całego obrazu w obszarze edycji. Przesuwanie działa po włączeniu **Przesuwaj**, z wciśniętym Shift lub środkowym przyciskiem myszy. Powiększenie nie zmienia pól ani plików eksportu. Kliknięcie pola otwiera wybór farby: próbnik jest u góry, najpierw pokazane są kolory bezpośrednio sąsiadujących pól, następnie pozostałe użyte i reszta dostępnej palety. Próbnik może dodać dotąd nieużytą farbę z palety projektu. Edycję można cofnąć.

**Wyklucz kolor z kolejnej generacji** nie przemalowuje obecnego wyniku. Wykluczenia działają przy ponownym generowaniu, zachowują się podczas bieżącej sesji i są zapisywane w projekcie. Wielkość liter RGB nie ma znaczenia. W palecie farb wykluczany jest dokładny RGB; przy kolorach swobodnych odrzucane są również bliskie odcienie. Jeśli nie zostaje żaden dozwolony kolor, generowanie zgłasza błąd. Nad podglądem pojedynczego obrazu znajduje się zwijany panel **Kolory obrazu**. Nagłówek pokazuje liczbę użytych, dostępnych i wykluczonych kolorów. Po rozwinięciu zobaczysz farby obecnego wyniku, listę wykluczeń z przywracaniem pojedynczo lub wszystkich oraz paletę kandydatów do następnej generacji. Wykluczenia mają przekreśloną próbkę i opis; farby wyłączone w palecie mają osobne oznaczenie. Panel jest dostępny w ustawieniach, edycji i eksporcie. Przywracanie pozostaje także w **Dostosuj ustawienia → Lista kolorów**. Przyciski PNG/SVG, druk, paleta i raport są w sekcji **Pobierz wzór**.

Panel wyboru farby pozostaje otwarty podczas edycji i odświeża się po wybraniu kolejnego pola, zmianie koloru oraz Cofnij/Ponów. Przesuń go za nagłówek, a rozmiar zmień dolnym prawym rogiem. Położenie i rozmiar pozostają zachowane podczas pracy. Zamknij przyciskiem × lub Escape; ponowne kliknięcie pola otwiera panel. Przejście do innego widoku albo wczytanie nowego wyniku zamyka panel.

**Kolory edytujesz serią:** przemalowanie jest natychmiastowe, bez ponownego wygładzania i pełnej kontroli po każdym kliknięciu. Wygładzony podgląd zachowuje dotychczasowy podział pól, a numery są robocze; karta pokazuje „Edycja — kontrola końcowa oczekuje”. **Zakończ edycję** przelicza ewentualne scalenia, kontury, numery i ocenę malowalności raz dla całej serii. SVG, PNG, druk i raport uruchomią to automatycznie przed pobraniem; nie wykonują automatycznego przemalowywania ręcznych zmian. Ponowny eksport bez edycji nie powtarza fittingu, ale nadal przechodzi kontrolę eksportu. Anulowanie/błąd przeliczenia zachowuje wszystkie poprawki i pozwala ponowić próbę. Projekt można zapisać także w trakcie serii; otwarcie odtwarza roboczy podział i wygładzenie bez zaufania zapisanym cache. Cofnij/Ponów w bieżącej sesji korzysta z zachowanych widoków. Narzędzia zmiany geometrii (podział, łączenie, przesunięcie numeru, ochrona) najpierw kończą oczekującą serię kolorów.

Detekcja grupowa sprawdza do 25 powiększonych fragmentów, przenosi cechy do pełnego kadru i usuwa duplikaty. Nowe wykrycie z fragmentów wymaga potwierdzenia w dwóch widokach oraz ostrzejszego progu modelu. Bliski pojedynczy portret zachowuje szybką ścieżkę. Modele są pobierane raz na sesję; analiza nadal odbywa się lokalnie. Po aktualizacji odśwież aplikację i wygeneruj obraz ponownie, aby przeliczyć maski.

W trybie automatycznym program porównuje ludzkie siatki twarzy z wykrytymi psami/kotami. Może odrzucić siatkę silnie zawartą w obszarze zwierzęcia, jeśli detektor nie potwierdza tam osoby. Wskazanie sceny z ludźmi zachowuje ludzkie wykrycia. To heurystyka; mieszane sceny z ludźmi i zwierzętami nadal wymagają oceny.

Ta sama ostrożna reguła działa w awaryjnej detekcji twarzy. Odrzucenie fałszywego wykrycia nie usuwa maski zachowanej twarzy w nakładającym się obszarze.

**Ręczne przesuwanie krawędzi — testowe:** w narzędziach edycji wybierz **Przesuń krawędź**, kliknij wnętrze pola, a następnie złap podświetloną wspólną granicę i przeciągnij ją prostopadle. Możesz rozszerzyć lub zwęzić pole kosztem sąsiada. **Promień edycji** (domyślnie 8 mm, zakres 1–30 mm) określa zasięg łagodnego przesunięcia; pojedynczy ruch jest ograniczony do ⅓ promienia. Większą zmianę wykonaj kilkoma ruchami albo większym promieniem. Działa zoom i przesuwanie widoku; Escape anuluje ruch. Jeden zatwierdzony ruch to jedna pozycja Cofnij/Ponów.

Przerywana linia podczas przeciągania jest orientacyjna. Po puszczeniu powstaje roboczy podgląd nowej mapy pól, bez ponownego dopasowywania krzywych po każdym ruchu. **Zakończ edycję** lub przejście do eksportu uruchamia wygładzanie i pełną kontrolę całej serii. Kształt jest zapisywany w `.pbn`, także przed końcową kontrolą; nie jest jedynie przesunięciem linii SVG. Dokładność ruchu ogranicza rozdzielczość mapy wzoru. Program nie przemalowuje ani nie naprawia automatycznie ręcznych zmian. Jeśli po zwężeniu nie mieści się numer lub pole stało się niemalowalne, trzeba poprawić kształt przed eksportem.

Brzeg płótna i węzły kilku granic pozostają nieruchome. Narzędzie odrzuca usunięcie/rozdzielenie pola, zmianę liczby jego otworów oraz naruszenie innych połączeń. Ręcznie chronione pole blokuje przesuwanie każdej jego granicy, także gdy znak ochrony jest daleko od chwytu. Narzędzie **Usuń ochronę pola** odblokowuje całe wskazane pole i również obsługuje Cofnij/Ponów. Automatycznie wykryte cechy nie blokują świadomej ręcznej korekty.

Ręczna ochrona dotyczy całego połączonego pola. Przy ponownym generowaniu wymaga tego samego kadru i rozdzielczości. Automatyczne rozpoznawanie cech jest pomocą, nie gwarancją poprawności każdej twarzy/zwierzęcia.

Ostrzeżenia o utracie rozróżnienia kolorów oka są odświeżane po końcowych naprawach oraz po edycji i wczytaniu projektu, bez ponownej detekcji. To ograniczona kontrola widocznych oczu, nie potwierdzenie zachowania wszystkich ich części. Starszy projekt bez zapisanych danych detekcji nie otrzymuje takiego potwierdzenia.

Jeśli eksport blokuje konkretne pole, rozwiń **Pola wymagające poprawy**. Pod powiększeniem wybierz farbę jednego z sąsiadów, aby przemalować tylko to pole, bez szukania go na głównym obrazie. Możesz poprawić kilka pól; lista z ostatniej kontroli pozostaje oznaczona jako robocza. **Sprawdź poprawki** przygotowuje końcowe kontury, numery i ocenę eksportu. Sama zmiana koloru nie potwierdza usunięcia problemu. Działa **Cofnij/Ponów**.

Poprawne wczytanie nowego zdjęcia rozpoczyna nowy wzór: usuwa poprzedni wynik i historię z bieżącego edytora. Poprzednią pracę można wcześniej zapisać do `.pbn`. Anulowanie wyboru lub nieudane wczytanie zachowują otwartą pracę. Po zmianie kadru lub płótna poprzedni wynik nie może być edytowany, eksportowany ani zapisany jako wynik nowego kadru; projekt zapisuje się wtedy jako przygotowanie do ponownej generacji. Uszkodzony lub nieobsługiwany `.pbn` jest odrzucany bez zmiany otwartej pracy.

## Niewidoczne oznaczenie pochodzenia

Eksportowane PNG, SVG, projekty `.pbn`, palety JSON i raporty zawierają metadane `pbn-export-origin`: nazwę/wersję programu, Mikołaja Pawełka jako licencjodawcę oprogramowania i identyfikator wzoru. SVG zapisuje je w `<metadata>`, a PNG w tekstowym bloku iTXt `PBN-Origin`; piksele, kontury i numery pozostają bez zmian. Plik programu ma również oznaczenie licencjodawcy w metadanych HTML i pełne warunki w zwijanej sekcji licencji.

Wzór otrzymuje losowy UUID, zachowywany przy edycji, Cofnij/Ponów oraz zapisaniu i ponownym otwarciu projektu. Ponowne generowanie tworzy nowy UUID. Ręcznie poprawiane wersje mogą więc mieć wspólny identyfikator, mimo różnych sum plików. Przy zapisie przygotowania bez wygenerowanego wyniku identyfikator jest pusty. Automatyzacja umieszcza oznaczenie także w `wynik.json`, obok istniejących sum SHA-256; oryginalne zdjęcie zamówienia pozostaje bez zmian. Nie zapisujemy w tym oznaczeniu danych klienta, komputera ani ścieżek i nie wysyłamy go do serwera.

Metadane można usunąć lub skopiować. To informacja o pochodzeniu z programu i jego licencji, nie podpis cyfrowy, certyfikat autentyczności ani zastrzeżenie praw do zdjęcia lub obrazu wynikowego. Sam UUID nie potwierdza identyczności plików ani poprawności wzoru.

## Profile, palety i limit pól

- **Standard:** dłuższy bok do 1024 px, próg małych pól 16 px (regulowany).
- **Szczegółowy:** do 2000 px, próg 13 px. Mniejsze obrazy nie są powiększane.
- **Własny:** rozdzielczość robocza w px/cm i szczegółowość; DPI eksportu jest niezależne od siatki roboczej.

Progi pól są etapem segmentacji, nie gwarancją malowalności. Końcowe przygotowanie dodatkowo sprawdza mikropola, numery i geometrię.

Przed końcowymi naprawami program może również scalić drobne, mało kontrastowe zwykłe pola, które już mieszczą numer. Wymaga małej zmiany względem zdjęcia i słabej granicy źródłowej; ponownie sprawdza numer i geometrię scalenia. Ważne cechy i ręcznie chronione pola są wyłączone z tego dodatkowego porządkowania. Samo ostrzeżenie o małej powierzchni nie wymusza scalenia.

Fabrycznie używana jest **Paleta podstawowa — 150 kolorów** (`palettes/default.json`). To niezależnie generowany zestaw roboczy w CIELAB: 18 szarości, 120 odcieni z 12 rodzin barwnych i 12 dodatkowych odcieni ziemistych. Kolory ekranowe nie są pomiarami ani katalogiem farb producenta. Program dobiera kolory w LAB; rekomendowaną liczbę wyznacza analiza trudności, a wynik może użyć mniej farb. Własną paletę można wczytać bez generowania obrazu przez **Palety kolorów → Importuj paletę JSON** i wybrać jako domyślną. Numery farb pozostają stabilne w zapisanym projekcie.

**Palety kolorów** w nagłówku aplikacji (także **Palety kolorów** w górnym pasku automatyzacji) otwierają wspólną bibliotekę. Można zmieniać nazwy palet, RGB/HEX, nazwy i kody farb, włączać/usuwać/dodawać kolory, tworzyć własne palety i kopie oraz wskazać domyślną. Po edycji wybierz **Zapisz paletę**. Domyślny wybór i cała biblioteka wracają po restarcie w tej samej przeglądarce; zmiana nazwy nie gubi wyboru. Domyślna paleta jest używana przy starcie zwykłego generatora i w nowych generacjach zamówień. W **Liście kolorów** można wybrać inną do zwykłego generatora. W automatyzacji pole **Paleta** w panelu zaznaczonego zdjęcia pozwala wybrać inną dla tej jednej pozycji albo pozostawić **Domyślna: nazwa palety**. Gotowy obraz i otwarty `.pbn` zachowują własne kolory; otwarcie projektu nie nadpisuje biblioteki ani jej domyślnego wyboru. **Dodaj z bieżącej palety generatora** pozwala zachować paletę z otwartego projektu w bibliotece. Paletę podstawową można edytować lub przywrócić fabrycznie. Domyślna paleta musi mieć przynajmniej jeden włączony kolor. Preferencje nie przenoszą się automatycznie między przeglądarkami/komputerami; do przenoszenia kolorów służy JSON palety.

Prywatne palety nie powinny trafiać do `palettes/default.json` ani kodu. Import RGB z pliku tekstowego: `node scripts/import-palette.cjs INPUT.txt [OUTPUT.json]`; bez wskazania wyjścia wynik trafia do ignorowanego `benchmark/outputs/local-palettes/palette.json`. Odtworzenie niezależnego fabrycznego zestawu: `node scripts/generate-default-palette.cjs`. Istniejące lokalne biblioteki i ich wybrany default są zachowywane, a fabryczna paleta jest dodawana do nich, jeśli jest miejsce. Historyczne wyniki benchmarków opisują zestawy użyte w chwili pomiaru, nie są wynikami dla obecnych 150 kolorów.

**Poziom trudności / szczegółowość** steruje uproszczeniem słabo kontrastujących podziałów, a także automatycznym limitem pól zależnym od powierzchni płótna i kadru. Przed budżetem i późniejszymi naprawami niższe poziomy mogą scalać również pola z czytelnym numerem, jeśli zmiana daje niewielki błąd względem zdjęcia. Standardowy upraszcza ostrożnie; Ekspercki pomija ten dodatkowy etap, zachowując dotychczasowe podziały. Oczy i inne oznaczone cechy anatomiczne, skóra oraz ręcznie chronione pola nie podlegają temu dodatkowemu uproszczeniu. Nie łączy ono osobnych większych części przez nowy mostek. Wielkość fragmentów jest oceniana w mm²; wspólne limity zmian źródła i końcowa kontrola numerów/malowalności nadal obowiązują.

Bardzo łatwy używa 60% limitu, Łatwy 80%, Standardowy 100%, Trudny 125%, a Ekspercki 150%. Nominalny limit jest zaokrąglany do 50 pól, w zakresie 200–9000. To limit, nie zadana liczba: program nie dodaje sztucznie pól. Dwa poziomy mogą nadal dać identyczny wynik, gdy brak bezpiecznych, mało istotnych podziałów do usunięcia. W profilu Własnym poziom zmienia też dotychczasową szczegółowość bazowej segmentacji. Liczba kolorów, rozdzielczość, minimalny numer i pędzel pozostają osobnymi ustawieniami. Progi uproszczenia i mnożniki są kalibracją produktu, nie potwierdzoną skalą trudności malowania.

Jeśli jedynym problemem gotowego obrazu jest przekroczenie **automatycznego limitu**, program zachowuje wygląd i automatycznie ustawia poziom **Ekspercki**. Wyjaśnienie jest widoczne przy wyniku, a użyty poziom i pierwotny wybór są zapisywane w projekcie. Nie trzeba ponownie generować obrazu. Jeśli nawet nominalny limit ekspercki jest za niski, zostaje jawnie dopasowany do tego obrazu, z zaokrągleniem w górę do 50 pól. To wyjątek dla wyniku, który przeszedł kontrolę numerów, mikropól i malowalności; pozostałe blokady eksportu nadal obowiązują.

W zaawansowanych ustawieniach **Własny limit** przyjmuje 1–10000 i zastępuje limit z poziomu trudności. Pozostaje wiążący: nieosiągnięcie własnego limitu nadal wymaga zmiany ustawienia. Zmiana ustawień działa przy ponownym generowaniu. Wyższy poziom nie omija kontroli numerów, malowalności ani ręcznej ochrony.

Przy ograniczaniu liczby pól program uwzględnia również miejsce na numer: mierzy cyfry dla wybranego minimum fontu i rozmiaru płótna, a następnie preferuje usuwanie pól bez potwierdzonego miejsca na taką obwiednię. Uwzględnia też różnicę względem obrazu źródłowego, geometrię i ważne cechy. Ta wczesna ocena pomaga wybrać scalenie; ostateczną czytelność nadal sprawdza kontrola rzeczywistych numerów w końcowych konturach.

Przy przekroczeniu budżetu może też sprawdzić wariant wykorzystujący obwiednie konkretnych numerów farb. Wybiera go tylko po potwierdzeniu mniejszej liczby brakujących numerów, bez zwiększenia średniego błędu koloru względem źródła, nowych ostrzeżeń semantycznych ani utraty czytelności ważnych/ręcznie chronionych pól. W przeciwnym razie zachowuje dotychczasowy wynik. Ten dodatkowy wybór kosztuje czas; nie jest gwarancją usunięcia potrzeby późniejszych napraw.

Zmiana aktywnych farb lub ich RGB oznacza wcześniejszy wynik zamówienia jako nieaktualny. Sama zmiana nazwy palety/koloru nie zmienia używanych farb. Nowe wyniki zapisują odcisk zawartości palety; starsze pliki pozostają dostępne, ale bez potwierdzenia zgodności z bieżącą biblioteką. Brak wybranej palety blokuje pozycję już podczas przygotowania kolejki.

## Kontury, numery i eksport

Opcja **Powtarzaj numer w dużych częściach połączonego pola — testowe** jest domyślnie wyłączona. Po włączeniu i ponownym wygenerowaniu dodaje ten sam numer w dużych częściach oddzielonych wąskim połączeniem, jeśli numer mieści się w końcowym konturze. Dotyczy podglądu, PNG, SVG i druku; zapisuje się w projekcie. Wyłącza końcową, opcjonalną naprawę samych przewężeń. Nie usuwa ostrzeżeń pędzla ani nie zastępuje kontroli brakujących numerów; pozostałe naprawy produkcyjne nadal działają.

Domyślne wygładzanie: **Adaptacyjne krzywe**, tolerancja **1,2 mm**. Zapisane projekty zachowują swój tryb i tolerancję. Dostępne są łagodniejsze warianty i testowe „Dłuższe odcinki”. Tolerancja ogranicza uproszczenie konturu; ważne granice i miejsca na numery mają zabezpieczenia. Wygładzanie nie usuwa topologicznych przewężeń pola.

Przy większej liczbie granic dopasowywanie adaptacyjnych krzywych automatycznie wykorzystuje do czterech wątków obliczeniowych, zależnie od możliwości przeglądarki i komputera. Małe zadania pozostają jednowątkowe. Kontrola bezpieczeństwa zachowuje dotychczasową kolejność i pełny zakres; błąd dodatkowego wątku uruchamia ponowne dopasowanie dotychczasową metodą. Anulowanie zamyka wszystkie wątki danego zadania. Nie trzeba niczego instalować ani włączać.

**Adaptacyjne krzywe** dopasowują wspólne proste i krzywe w fizycznej tolerancji 0–1,2 mm. Większa tolerancja pozwala na większe uproszczenie; nie wymusza większego zaokrąglenia. Wybierz ten tryb przed generowaniem albo użyj **Testuj nowe kontury na bieżącym obrazie**, aby porównać kontury bez ponownej segmentacji. Obliczenia działają lokalnie w tle i można je anulować; mogą potrwać kilka minut. Etap kontroli pokazuje liczbę sprawdzonych granic, a potem osobno końcową walidację. Zmiana niespełniająca kontroli geometrii lub numerów zachowuje bazową granicę. Podgląd, PNG, SVG i druk używają tych samych krzywych. Zmiana koloru, scalenie, podział, przesunięcie numeru oraz Cofnij/Ponów automatycznie odświeżają adaptacyjne kontury z wybraną tolerancją. Do zakończenia kontroli widoczny jest poprzedni obraz; anulowanie lub błąd pozostawia go bez zmian. Program nie uruchamia przy tym automatycznych napraw przemalowujących ręczną edycję. Jeśli geometria i numery pozostają identyczne, wykorzystuje już sprawdzone krzywe. Projekt zapisuje wybór trybu i gotowe krzywe. Po wczytaniu geometria jest niezależnie sprawdzana; zgodny zapis pozwala pominąć ponowne dopasowywanie. Małe pole może otrzymać krzywe, jeśli kontrolowana obwiednia numeru zapewnia miejsce na pędzel; ręczna ochrona pozostaje bezwarunkowa. Silnik uwzględnia numery podczas dopasowania, a pętle stykające się z innymi granicami zachowują nieruchomy punkt styku. Jeśli szerokie wygładzenie nie jest możliwe, próbuje lokalnie wygładzić pozostałą granicę; nieudana kontrola zachowuje poprzedni kontur. Końcowa kontrola pędzla ocenia również rzeczywiste krzywe i zachowuje bazowe kontury w razie potwierdzonego nowego pogorszenia dostępności. Takie zachowanie jest lokalne; cała geometria po zmianie jest ponownie walidowana.

Domyślne minimum numeru to **4,5 pt**, pędzel referencyjny **1 mm**. Samodzielne 6 i 9 mają kreskę tylko po obrocie; jest uwzględniana w dopasowaniu. Brak krzyżyków i atlasu zastępującego numery. Pomiar pędzla jest przybliżeniem geometrycznym; obejrzyj wynik w docelowej skali.

Przed uznaniem całego pola za zbyt wąskie program dodatkowo sprawdza, czy rzeczywiście mieści ono pędzel. Niepewny pomiar jest zgłaszany osobno i wymaga sprawdzenia przed eksportem; sam nie powoduje automatycznego przemalowania pola. Potwierdzenie miejsca na pędzel nie usuwa uwag o trudniejszych fragmentach pola.

Jeżeli detekcja dostarczy wiarygodnych pikseli, program kontroluje również kontrast między częściami oka oraz kontrast brwi, ust, nosa, zębów i okularów z otoczeniem. Dla zwierząt sprawdza zmierzone oczy i nos. Ta kontrola pomaga zachować cechę podczas scalania; nie wymaga zachowania każdej tonalnej plamki. Brak pewnych danych pozostaje jawnym ograniczeniem.

Długie cienkie wypustki i paski są oddzielnymi uwagami dotyczącymi pędzla. Program może skrócić zwykłą wypustkę, jeśli poprawia to dostępność bez utraty numerów, ważnych cech lub ręcznej ochrony. Same uwagi nie blokują eksportu. Raport pól zawiera bieżące rozliczenie zmiany względem zdjęcia i czasy etapów; odsetek zmienionych pikseli sam w sobie nie oznacza pogorszenia obrazu.

Po adaptacyjnym wygładzeniu program dodatkowo sprawdza **miejsce na pędzel w finalnym konturze**. Potwierdza, czy pole mieści dysk o średnicy wybranego pędzla; wynik graniczny zgłasza jako niepewny. Oddzielna analiza finalnych krzywych ocenia cienkie fragmenty, przewężenia i zakres powierzchni niedostępnej dla takiego dysku. To model referencyjny: końcówka spiczastego pędzla może pomalować więcej. Wyniki graniczne nie stają się automatycznie problemami produkcyjnymi. Sam brak takiego potwierdzenia nie wprowadza nowej blokady eksportu. Wynik jest widoczny w podsumowaniu, raporcie pól i metadanych SVG.

SVG ma fizyczne wymiary. PNG to jeden pełny plik z metadanymi DPI, z limitem 100 mln pikseli i 32767 px na bok; dostępna pamięć może dodatkowo ograniczać eksport. Program nie obniża po cichu DPI. Druk A4/A3 zawiera legendę i skalę 50 mm: drukuj w 100%, bez nagłówków/stopki przeglądarki.

Projekt `.pbn` przechowuje obrazy, kadr, ustawienia, palety, mapy pól, numery, ochronę i historię edycji. Aktualny format **v3** kompresuje mapy i historię oraz zapisuje identyczny obraz roboczy i oryginał tylko raz. Starsze wersje projektu nie są obsługiwane; próba ich otwarcia pozostawia bieżący projekt bez zmian. Eksport PNG/SVG nie zastępuje projektu. Plik projektu zawiera prywatne zdjęcia — nie dodawaj go do Git. Podsumowanie pokazuje czas ostatniego pełnego generowania; projekt i raport pól zachowują też czasy przygotowania, konturów i podglądu. Sam czas rdzenia nie oznacza czasu całego procesu.

Nowy zapis zawiera także lekki podgląd PNG, wyświetlany podczas otwierania. Edycja i eksport są dostępne po zakończeniu kontroli. Gotowy wynik adaptacyjny zapisuje również krzywe i pozycje numerów: przy zgodnej wersji silnika i identycznych danych można pominąć ponowne dopasowywanie krzywych. Program nadal odbudowuje mapę i numery, mierzy font oraz niezależnie sprawdza wspólne granice, ręczną ochronę, fizyczną tolerancję i miejsce na pędzel. Zapisane sumy kontrolne nie zastępują tych zabezpieczeń. Nieaktualny lub uszkodzony cache powoduje pełne przeliczenie; nie zmienia kryteriów jakości. Starszy plik v3 trzeba raz otworzyć i zapisać ponownie, aby skorzystać z przyspieszenia. Oczekująca seria edycji zapisuje podgląd, ale finalne krzywe przygotowuje dopiero po zakończeniu edycji. Dodatkowe dane zwiększają rozmiar projektu i koszt zapisywania.

## Foldery zamówień

Panel pokazuje karty zdjęć z rzeczywistym statusem. Filtry **Do kadru / Do generowania / Do oceny / Do poprawy / Zatwierdzone** zawężają listę. Kliknięcie zdjęcia otwiera jego ustawienia w prawym panelu; na mniejszym ekranie panel znajduje się nad kartami. Główne działanie na karcie prowadzi do kolejnego kroku: ustawień, kadrowania, generowania lub oceny. Przełącznik **Jasny / Ciemny** zapamiętuje motyw panelu w przeglądarce, niezależnie od projektu i zwykłego edytora.

Po pierwszym wskazaniu folderu program zapamiętuje jego uchwyt w tej przeglądarce. Przy kolejnym wejściu do automatyzacji (także po restarcie) odczytuje ostatni folder automatycznie, jeżeli dostęp nadal jest przyznany. Jeśli potrzebna jest zgoda, wybierz **Otwórz ostatni folder**; nie trzeba szukać katalogu od nowa. **Wybierz folder zamówień** pozwala zmienić katalog. **Zapomnij folder** usuwa wyłącznie zapamiętany wybór, bez kasowania plików i bez zamykania obecnej listy. Brak dostępu, usunięty folder lub niedostępna pamięć przeglądarki nie blokują ręcznego wyboru. Powrót w tej samej sesji zachowuje niezapisane ustawienia; ponowny odczyt jest dostępny osobno. Automatyczne otwarcie nie generuje obrazów i nie zapisuje zamówień.

W kategorii **Automatyzacja** wybierz folder nadrzędny z podfolderami nazwanymi numerami zamówień:

```text
Zamowienia/
  1001/
    zdjecie.jpg
    drugie.png
  1002/
    portret.jpg
```

Zdjęcia mają być bezpośrednio w folderze zamówienia. Zdjęcia w katalogu nadrzędnym są zgłaszane jako pominięte; podfoldery wyników wewnątrz zamówienia nie są skanowane jako wejścia. Obsługiwane wejścia: JPG/JPEG, PNG, WebP, AVIF, BMP, GIF i SVG; odczyt podglądu zależy od dekodera przeglądarki.

Każdemu zdjęciu przypisz płótno, orientację, profil przygotowania, trudność oraz opcjonalnie paletę. Wybór **Paleta** jest zapisywany razem z ustawieniami zdjęcia i nie zmienia palety domyślnej ani pozostałych zdjęć. Zmiana palety nie kasuje kadru; wcześniejszy wynik staje się nieaktualny, ale jego pliki pozostają zachowane. Wybór odwołuje się do lokalnej biblioteki: po usunięciu palety lub przeniesieniu zamówienia na komputer bez niej trzeba wskazać dostępną paletę. Przycisk **Ustaw kadr** otwiera osobne okno: przesuń zdjęcie, ustaw powiększenie, obrót, odbicie lub prostowanie i kliknij **Zatwierdź kadr**. Złota ramka pokazuje front płótna. Orientacja **Zaproponuj** dobiera ułożenie według proporcji zdjęcia po obrocie; jawnie wybrana pionowa/pozioma ma pierwszeństwo. Można zmienić tę decyzję w oknie kadru. **Anuluj** lub Escape zachowuje poprzedni kadr.

Następnie kliknij **Zapisz ustawienia**. Poprawne zdjęcia są zapisywane niezależnie: nieczytelne zdjęcie tego samego zamówienia zostaje pominięte z komunikatem, a jego dotychczasowy rekord i niezapisane poprawki pozostają zachowane. Zapis tworzy `.pbn-zamowienie.json` (format `pbn-order-preparation`, wersja 1) w każdym zmienionym zamówieniu. Dane zawierają SHA-256 źródła, ustawienia i opcjonalny zatwierdzony kadr: proporcje płótna, rozstrzygniętą orientację, wymiary zdjęcia, pełny transform, powiększenie/przesunięcie oraz kolor tła. Po ponownym wybraniu folderu wracają indywidualne kadry. Zmiana źródła, płótna lub orientacji wymaga nowego zatwierdzenia; profil i trudność nie zmieniają kadru. Kadrowanie zamówień korzysta z tych samych obliczeń co zwykły generator i nie podmienia otwartego projektu ani jego niezapisanych poprawek. Przeglądarka poprosi o dostęp do odczytu i zapisu wybranego katalogu. Wymagany desktopowy Edge lub Chrome obsługujący wybór folderu z zapisem.

Po zatwierdzeniu kadru przy zdjęciu pojawia się przycisk **Generuj**. Przetwarza tę jedną pozycję pełnym generatorem: analiza dobiera kolory do trudności, następnie powstają pola, wygładzone kontury i kontrola jakości. Zatwierdzony kadr i orientacja pozostają zachowane. Używana jest paleta wybrana dla zdjęcia albo bieżąca paleta domyślna z biblioteki (fabrycznie 150 kolorów podstawowych) i domyślne parametry generatora; otwarty projekt, jego wykluczenia kolorów, palety i poprawki pozostają niezależne.

Każde uruchomienie tworzy nowy podfolder w `wyniki/` danego zamówienia. Nowe nazwy mają postać `Sigma-2026-10-19-09-02-14-portret-v002`: nazwa zamówienia, lokalna data i godzina rozpoczęcia zadania, nazwa źródłowego obrazu bez rozszerzenia oraz numer jego wersji. Każdy plik źródłowy ma osobną numerację: pierwsze wyniki trzech zdjęć otrzymają `v001`, a poprawka jednego z nich `v002`. Licznik jest związany z pełną nazwą źródłowego pliku w zamówieniu (w tym rozszerzeniem), trwa między sesjami i dniami; zmiana zawartości pliku pod tą samą nazwą kontynuuje licznik, a zmiana nazwy rozpoczyna osobną serię. Nazwy folderów są bezpiecznie upraszczane; gdy nazwy zdjęć po uproszczeniu się pokrywają, program zachowuje dla nich odrębne oznaczenia. Przerwane zadania mogą pozostawić luki w numeracji. Lokalny plik `.pbn-version-lock` przechowuje indeks liczników i zabezpiecza równoległy zapis; nie usuwaj ani nie edytuj go ręcznie. Przy pierwszym użyciu starszego folderu program liczy wcześniejsze wyniki osobno dla każdego zdjęcia na podstawie `wynik.json`. Wcześniejsze katalogi i powiązania historii nie są przenoszone ani przemianowywane. Uszkodzony indeks lub nieczytelna historia powodują jawny błąd zamiast ryzyka nadpisania wyników. Poprawny wynik zawiera oryginał, `ukonczony.png`, `ponumerowany.png`, `szablon.png` (pełne obrazy, domyślnie 300 DPI), odpowiadające im trzy SVG, `paleta.png`, `paleta.json`, `projekt.pbn`, `podglad.png`, `raport.json` i `wynik.json`. Szybki podgląd pokazuje ukończony obraz. Raport zapisuje ustawienia, QA i czasy analizy/generacji/etapów; manifest wiąże pliki z kadrem, źródłem i sumami kontrolnymi. Gdy QA blokuje eksport, powstają wyłącznie oryginał, edytowalny projekt, podgląd, paleta JSON i raport/manifest z oznaczeniem **Do poprawy**.

Przycisk **Generuj nową wersję** wymaga potwierdzenia i zachowuje poprzednie wyniki oraz ręcznie poprawione pliki. Postęp i **Anuluj zadanie** są widoczne podczas pracy. Błąd lub anulowanie przed publikacją nie oznacza nowej wersji jako ukończonej; oddzielny niepełny folder może pozostać do sprawdzenia. Pliki są odczytywane i weryfikowane po zapisie, a znacznik wyniku zapisywany na końcu.

**Przejrzyj i uruchom kolejkę** pokazuje podsumowanie wszystkich pozycji z wybranego folderu. Domyślnie zaznacza nowe zdjęcia z aktualnym zatwierdzonym kadrem. Wcześniejsze wyniki — aktualne, nieaktualne i **Do poprawy** — wymagają osobnego zaznaczenia, jeśli chcesz utworzyć nową wersję. Brak kadru lub problem danych blokuje daną pozycję. Możesz odznaczyć dowolne nowe zdjęcie przed rozpoczęciem.

Kolejka zapisuje przygotowanie wybranych zdjęć, a potem przetwarza je z pełną dotychczasową kontrolą jakości. Domyślnie działa po jednym zdjęciu. W **Ustawieniach automatyzacji → Generuj dwa obrazy jednocześnie** możesz włączyć dwa równoległe zadania; zarówno włączenie, jak i wyłączenie wraca po ponownym uruchomieniu w tej samej przeglądarce. Każde aktywne zdjęcie ma własny komunikat postępu. Przy ograniczonych zasobach program może pracować pojedynczo. Duże eksporty i zmiany danych jednego zamówienia są zapisywane kolejno, bez zmiany kolorów, konturów ani wymagań jakościowych. Opcja dotyczy kolejki zamówień. Błąd jednej pozycji nie przerywa pozostałych; podsumowanie rozróżnia wygenerowane, do poprawy, błędne i niewykonane. **Anuluj zadanie** zatrzymuje wszystkie aktywne i kolejne pozycje, zachowując już opublikowane wyniki. Po ponownym wybraniu folderu, także po restarcie przeglądarki, uruchom listę jeszcze raz: ukończone wyniki pozostaną odznaczone, a pozostałe nowe zdjęcia będą gotowe do wznowienia. Ponawianie wcześniejszych wyników wymaga ponownego świadomego zaznaczenia. Ustawienia nieprzetworzonych zdjęć, których zapis został przerwany lub odrzucony, pozostają oznaczone jako niezapisane — zapisz je przed zamknięciem aplikacji.

Przycisk **Podgląd wyniku** otwiera zapisany obraz bez zastępowania bieżącego projektu. Szersze okno przeznacza większość miejsca na obraz. **Informacje o wyniku i wersje** są domyślnie zwinięte; komunikaty o blokadzie jakości pozostają widoczne. Podgląd przybliżysz i oddalisz przyciskami +/− lub kółkiem myszy, a powiększony obraz przesuniesz przeciągnięciem. **Dopasuj podgląd** pokazuje cały obraz; 100% oznacza dopasowanie do okna, dostępny zakres to 25–800% tej skali. Możesz przełączać między szybkim podglądem, pełnym ukończonym obrazem, obrazem z numerami i szablonem (jeśli zostały wygenerowane). Podsumowanie pokazuje płótno, profil, rzeczywiście użyte kolory i trudność, ewentualne podniesienie poziomu oraz stan QA z raportu. **Zatwierdź wygląd** zapisuje datę akceptacji; oznaczenie wraca po ponownym wybraniu folderu, także po restarcie. Wynik **Do poprawy** można obejrzeć i edytować, ale nie zatwierdzić.

**Edytuj .pbn w nowej karcie** otwiera niezależny edytor z pełną kontrolą projektu. Otwarty projekt i jego niezapisane zmiany pozostają zachowane. Jeśli przeglądarka blokuje nową kartę, użyj **Pobierz .pbn**.

W edytorze uruchomionym z aktualnego zamówienia przycisk **Zapisz nową wersję zamówienia** kończy oczekującą serię poprawek, sprawdza wzór i zapisuje kolejny pełny zestaw do nowego folderu `wyniki/`. Zachowuje ręczne kolory i wygładzone kontury; nie uruchamia ponownie analizy ani generowania. Poprzednie pliki i ich akceptacja pozostają nienaruszone. Manifest i raport wskazują wersję macierzystą oraz sumy kontrolne jej manifestu i projektu. Nowa wersja wymaga własnej oceny wyglądu. Gdy QA nadal blokuje eksport, zapisuje się **Do poprawy** z projektem i podglądem, bez produkcyjnych PNG/SVG.

Zachowaj kartę z listą zamówień otwartą podczas edycji i zapisu. Zmiana zdjęcia, kadru lub płótna w edytorze, nieaktualna wersja po zapisie z innej karty, zmienione źródło/pliki lub konflikt danych blokują publikację. Anulowanie przed zatwierdzeniem metadanych pozostawia poprzedni wynik; niepełny folder może pozostać na dysku. Spóźnione anulowanie nie cofa już ukończonego zapisu. Przy utracie połączenia odczytaj folder ponownie, aby potwierdzić stan. **Zapisz projekt** pozwala pobrać kopię `.pbn`, również przed zakończeniem serii edycji. Manifest kolejnej wersji zachowuje poprzedni znacznik wyniku wraz z datą jego akceptacji; nowa wersja nie dziedziczy tej zgody.

Aby wrócić do korekty po zamknięciu kart lub restarcie przeglądarki, wybierz ponownie folder zamówień i **Podgląd wyniku → Informacje o wyniku i wersje → Wybierz zapisaną korektę .pbn → Wznów wybraną korektę**. Program otworzy osobny edytor, sprawdzi projekt oraz porówna rzeczywiste piksele zdjęcia, źródło robocze, dane ochrony automatycznych cech i fizyczny kadr z aktualnym wynikiem. Można zmieniać kolory, mapę pól, numery, ręczną ochronę i kontury; nie można podmienić zdjęcia, płótna, rozdzielczości ani obniżyć wymagań dla numerów/pędzla. Po wczytaniu kliknij **Zapisz nową wersję zamówienia**. Import i zapis nie uruchamiają ponownie analizy ani generowania.

Nowe `.pbn` zamówień zawierają oznaczenie publikacji; pobrane korekty pamiętają sumę projektu bazowego. Pochodzenie jest zachowywane także przy zwykłym otwarciu i zapisie projektu w aktualnej aplikacji. Samo oznaczenie ani zgodna nazwa/rozmiar nie wystarczają do przypisania pliku. Korekta ze starszej wersji zamówienia jest odrzucana; dokładny bieżący opublikowany `.pbn` można otworzyć jako bazę. Starsze ręcznie zmienione pliki bez oznaczenia pochodzenia nadal można otworzyć w zwykłym generatorze, lecz nie są automatycznie przypisywane do zamówienia. Starsze wyniki bez przypiętego manifestu wymagają nowej generacji z listy przed publikacją korekt.

Panel odróżnia **Kadr zatwierdzony**, **Wygenerowane**, **Do poprawy** i **Zatwierdzone**. Zmiana zdjęcia, ustawień lub kadru oznacza **Wynik nieaktualny**, brak plików jest zgłaszany osobno. Przed podglądem i zatwierdzeniem program sprawdza źródło, manifest oraz sumy kontrolne całego zestawu. Wykryta zmiana plików uniemożliwia zatwierdzenie i jest zgłaszana na karcie zdjęcia; wcześniejszy zapis akceptacji nie jest nadpisywany. Starsze wyniki bez sumy manifestu zapisanej w danych zamówienia można obejrzeć/edytować, ale zatwierdzenie wymaga nowej generacji. Akceptacja dotyczy wyglądu, nie zastępuje QA; ponowne otwarcie i eksport nadal wymagają kontroli projektu. Samo wyświetlenie oznaczenia na karcie zdjęcia nie oznacza ponownego przeliczenia QA.

W **Podglądzie wyniku → Informacje o wyniku i wersje → Wersja wyniku** możesz wybrać wcześniejszą opublikowaną wersję. Lista pokazuje datę zapisu i zachowaną akceptację; pliki wybranej wersji przechodzą sprawdzenie sum kontrolnych przed wyświetleniem. Historia jest tylko do odczytu: nie zmienia bieżącego wyniku ani projektu operatora, nie pozwala zatwierdzać dawnego wyniku lub publikować z niego korekty. Projekt historyczny można pobrać. Dawny raport dotyczy ówczesnego zdjęcia, kadru i ustawień, nie aktualnego QA. Powrót do **Bieżącego wyniku** przywraca zwykłe działania. Uszkodzenie dawnego pliku nie oznacza uszkodzenia obecnego zestawu.

Historia podąża wyłącznie za zapisanymi powiązaniami wersji, bez skanowania przypadkowych katalogów wyników po przerwanych zapisach. Przy brakującym lub zmienionym manifeście dalsza historia jest niedostępna. Najstarsze wyniki sprzed zapisywania powiązań mogą nie mieć pełnej historii; program nie odtwarza nieznanych dat akceptacji. Jednorazowo odczytuje do 128 powiązanych wersji i jawnie zgłasza przerwanie dłuższej listy.

Oryginały, wyniki i ręczne poprawki nie są nadpisywane. Uszkodzony lub nieobsługiwany plik danych zamówienia blokuje zapis tego zamówienia. Nieczytelne zdjęcie można pominąć w kolejce; poprawne pozycje są zapisywane niezależnie, z zachowaniem danych pozostałych zdjęć. Zmiana danych przez drugą sesję lub zmiana zdjęcia na dysku od czasu odczytu wymaga ponownego odczytania folderu. Błąd zapisu jest jawny i nie jest przedstawiany jako powodzenie. Sam odczyt/zapis przygotowania nie uruchamia analizy ani generatora.

Modele detekcji są współdzielone między aktywnymi generatorami zamówień i przez 90 sekund bezczynności. Każde zdjęcie zachowuje osobne wykrycia, maski i ustawienia; palety oraz stan zwykłego edytora są odizolowane. Zestaw eksportów korzysta ze wspólnej sprawdzonej kopii obrazu.

## Opcjonalne przygotowanie zdjęcia przez OpenAI

Opcjonalna funkcja dostępna od wydania 3.2.0. Nie wymaga klucza do zwykłego generowania. W ustawieniach zdjęcia zamówienia wybierz **Źródłowy**, **Przygotowany przez AI** albo **Oba**. Wybór sam niczego nie wysyła; przygotowanie zaczyna się dopiero po uruchomieniu generowania lub kolejki. API jest osobno płatne; nie korzysta z limitu abonamentu ChatGPT.

AI otrzymuje wyłącznie zatwierdzony kadr PNG bez metadanych EXIF i nazw zamówień. Preset `pbn-natural-v1` ma poprawiać naturalne barwy, światło i czytelność kształtów, ograniczając przypadkową teksturę. Zachowuje w instrukcji oryginalny styl zdjęcia lub ilustracji. Poleca zachować tożsamość, oczy, brwi i charakterystyczne detale oraz nie dodawać numerów, konturów ani docelowej palety. Model generatywny nie gwarantuje zachowania każdego szczegółu — porównaj gotowe PBN. Każdy wariant przechodzi zwykłą analizę, generowanie i pełne QA.

Kadr AI ma dłuższy bok około 1536 px, oba wymiary są dopasowane do wielokrotności 16 wymaganej przez API. Profil Szczegółowy jest limitem 2000 px, nie poleceniem sztucznego powiększania mniejszego zdjęcia. Docelowy kompromis rozdzielczość/jakość/koszt przygotowania AI wymaga przyszłej oceny na rzeczywistym API.

Po uzyskaniu klucza API:

1. Zainstaluj Node.js 24 i pnpm 11. W rozpakowanym ZIP (albo repozytorium) wykonaj `pnpm install --prod --frozen-lockfile`. Łącznik wymaga zależności `sharp`; nie jest ona potrzebna do otwarcia samego HTML. Do prac programistycznych instaluj także zależności deweloperskie, zgodnie z sekcją Build i testy.
2. Uruchom **Uruchom-AI.cmd**. Wpisz klucz w lokalnym, ukrytym polu konsoli. Możesz zostawić pole puste albo wcześniej ustawić `OPENAI_API_KEY` w środowisku procesu. Klucza nie wpisuj do plików projektu ani repozytorium.
3. Otworzy się aplikacja pod `http://127.0.0.1:43127`. Łącznik działa tylko na komputerze lokalnym; pozostaw jego okno otwarte. Zatrzymanie: Ctrl+C. Alternatywa z już ustawionym kluczem: `pnpm ai:bridge` i otwarcie wyświetlonego adresu.
4. Przy pierwszym przejściu z pliku HTML na lokalny adres zaimportuj własną paletę i wybierz folder zamówień. Przeglądarka przechowuje preferencje i uprawnienia osobno dla obu adresów.
5. W **Ustawienia automatyzacji → OpenAI** sprawdź połączenie (bez płatnego generowania), limit prób i ewentualnie wpisz orientacyjną cenę obrazu do szacowania kolejki. Domyślnie 5 prób na sesję łącznika; restart rozpoczyna nową sesję. Limit jest limitem liczby prób, nie gwarantowaną kwotą USD.

Klucz pozostaje w pamięci łącznika, nie w HTML, przeglądarce, `.pbn` ani danych zamówienia. Aplikacja korzysta z jednego lokalnego adresu i stałego endpointu OpenAI; nie udostępnia arbitralnego proxy. Model i jakość są wybierane przy zdjęciu. Ich dostępność na konkretnym koncie wymaga przyszłej próby rzeczywistego API.

Przygotowany obraz i kadr wejściowy trafiają do `.pbn-ai/` w folderze zamówienia. Pamięć łącznika znajduje się w ignorowanym `.pbn-local/ai-cache/` repozytorium. Ponowne generowanie z inną paletą lub trudnością wykorzystuje ten sam obraz AI; zmiana zdjęcia, kadru, modelu, jakości lub numeru próby wymaga osobnego przygotowania. **Nowa próba AI przy następnym generowaniu** świadomie dopuszcza nowe płatne żądanie. Po niepewnym wyniku lub błędzie nie ma automatycznych ponowień, także po restarcie. Anulowanie oczekiwania w aplikacji nie gwarantuje anulowania opłaty po stronie OpenAI; ukończona odpowiedź może pozostać w pamięci łącznika do ponownego wykorzystania.

Wynik AI ma osobny folder z członem `-ai-`, własne v001/v002, historię i zatwierdzenie. Nazwy oraz numeracja wariantu źródłowego zachowują zgodność z dotychczasowymi wynikami. Każdy komplet AI zawiera również `zrodlo-ai.png`, `wejscie-ai.png` i dane przygotowania w raporcie. Oryginał pozostaje nienaruszony. W **Oceń wynik** przełączysz warianty, zachowując powiększenie i przesunięcie. Błąd jednego wariantu nie usuwa ukończonego drugiego.

Integracja została sprawdzona z imitacją odpowiedzi API i syntetycznym obrazem; te testy nie wykonują płatnych wywołań i nie dowodzą jakości rzeczywistych edycji AI. Brak klucza nie przeszkadza w testach ani w dotychczasowej pracy źródłowej. Test łącznika: `node --test tests/ai-bridge.test.cjs tests/order-variants.test.cjs`; pełny test integracji: `node tests/ai-variants-browser.cjs`.

Oficjalne źródła: [edycja obrazów](https://developers.openai.com/api/reference/resources/images/methods/edit), [klucze API](https://developers.openai.com/api/reference/overview#authentication), [dane API](https://developers.openai.com/api/docs/guides/your-data), [cennik](https://developers.openai.com/api/docs/pricing).

## Build i testy

Pełne źródła i testy pobierz z repozytorium GitHub; paczka wydania zawiera aplikację i pliki uruchomieniowe łącznika, bez narzędzi build/test. Źródła są w `src/`; nie edytuj wygenerowanego HTML. Node.js 24 i pnpm 11:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test                         # wszystkie testy jednostkowe
pnpm test:browser                 # podstawowe regresje, ten sam zestaw co CI
pnpm test:browser:extended        # pozostałe regresje funkcjonalne
pnpm test:browser:all             # core + extended, przed wydaniem
node scripts/test-browser.cjs all --list
```

Jedyną listą skryptów przeglądarkowych jest `tests/suites.json`: `core` (38), `extended` (19), `live` (1). Runner sprawdza, czy każdy skrypt jest przypisany dokładnie raz, i zatrzymuje się na pierwszym błędzie. Testy jednostkowe są odkrywane przez `*.test.cjs`; fixtures nie są osobnymi testami. Testy przeglądarkowe domyślnie korzystają z Edge; dla Chromium ustaw `PBN_BROWSER=chromium` po `pnpm exec playwright install chromium`.

`pnpm test:browser:live` wymaga sieci/modeli i sprawdza rzeczywistą inferencję, dlatego nie jest częścią `all` ani zwykłego CI. `pnpm benchmark:semantics` to opcjonalny benchmark zdjęć (może generować podglądy), nie bramka testowa. Historyczne wyniki benchmarków pozostają zachowane. Bieżące ograniczenia, invariants i jeden następny task: [PROJECT-STATE.md](PROJECT-STATE.md).

## CLI

```sh
node scripts/cli.cjs input.jpg output.svg settings.json
node scripts/cli.cjs --batch jobs.json
node scripts/browser-cli.cjs input.jpg output.svg recipe.json
```

Szybki CLI rdzenia używa uproszczonego przygotowania obrazu i pomiaru fontu, bez MediaPipe; jego ustawienia nie są kontrolkami UI. Przykład: `{"widthCm":45,"heightCm":65,"px":10,"colors":20,"detail":3,"seed":42,"brushMm":1,"maxFacets":1500,"toleranceMm":0.25}`. Batch to tablica `{input,output,settings}`. Obok SVG powstaje raport JSON.

`browser-cli` uruchamia pełny przepływ UI przez Playwright. Przepis: `{"controls":{"size":"45x55","production-profile":"1024","field-budget-mode":"auto","nc":30,"seed":42}}`. Opcjonalne `crop`, `palette`, `excluded` ustawiają pozostałe wejścia; `.pbn` eksportuje zapisany projekt.

## Dane porównawcze

`benchmark/manifest.json` zawiera 40 publicznych zdjęć, źródła, licencje i SHA-256. [Atrybucje](benchmark/ATTRIBUTION.md) pozostają obowiązujące niezależnie od licencji kodu. `baseline/` zachowuje historyczny silnik; JSON-y i skrypty benchmarkowe służą reprodukcji, a wyniki historyczne nie są oceną bieżącego generatora. [Wybrane ograniczenia dowodów](benchmark/REPORT.md).

```sh
node benchmark/fetch-reference.cjs
node benchmark/import-local.cjs
node benchmark/run.cjs
```

Importer domyślnie czyta `DodatkoweReferencje` w katalogu nadrzędnym repo i nie zmienia oryginałów. Prywatne referencje i lokalne wyniki pozostają ignorowane przez Git. Pełny benchmark/galerię uruchamiaj celowo, nie jako rutynowy test każdej zmiany dokumentacji.

Pomiar kolejki: `node benchmark/order-parallel-review.cjs PRIVATE_CONFIG` kopiuje referencje do osobnych testowych zamówień i wykonuje natywne OPFS A/B/B/A (pojedynczo/równolegle). Konfiguracja oraz zdjęcia, projekty, podglądy i wyniki plikowe pozostają w ignorowanym `benchmark/outputs/`. Raportuje czas paczki i faz, szczyt pamięci procesów przeglądarki oraz zgodność map/palet/numerów/krzywych/podglądów. Kopiowanie wyników na dysk jest poza czasem kolejki; wybór zewnętrznego folderu przez systemowy picker pozostaje osobną próbą operatora.


## Prawa i zasady korzystania

Program ma charakter własnościowy. Uprawniony do części własnej, w zakresie przysługujących mu praw: **Mikołaj Pawełek** (osoba fizyczna). Nie udzielamy ogólnej licencji publicznej. Korzystanie przez inne osoby, w tym zarobkowe, wymaga indywidualnej zgody o odpowiednim zakresie. Dostęp do pliku lub repozytorium sam nie jest takim upoważnieniem. Zgoda na używanie nie przenosi praw majątkowych i domyślnie nie pozwala na dalsze udostępnianie programu.

Pełne warunki zawiera [LICENSE](LICENSE). Biblioteki, modele, generator referencyjny i zdjęcia benchmarkowe zachowują odrębne licencje: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), [licenses/](licenses/) oraz [atrybucje zdjęć](benchmark/ATTRIBUTION.md). Nie zastrzegamy wyłączności na cudzy kod, zdjęcia klientów, wszystkie wyniki ani samą ideę PBN. Zastrzeżenie nie tworzy praw do treści niepodlegających ochronie, w tym fragmentów wygenerowanych wyłącznie przez AI.

Build osadza pełne warunki i dołączone teksty licencji także w samodzielnym HTML, w zwijanej sekcji **Licencja i składniki zewnętrzne**. Aktualizuj dokumenty źródłowe, a następnie wykonaj build. Nie jest to techniczna blokada kopiowania ani zmiana prywatności repozytorium. Przy publicznym udostępnieniu obowiązują również uprawnienia wynikające z zasad platformy. Do dystrybucji narzędzi Node/binariów potrzebna jest ponadto kontrola ich zależności przechodnich i obowiązków właściwych licencji.

Dokumenty stanowią przygotowany projekt zasad korzystania; nie są opinią prawną ani potwierdzeniem kompletnego łańcucha praw do każdej historycznej części kodu. Przed użyciem jako umowy dla odbiorców lub komercyjną dystrybucją zalecana jest weryfikacja przez prawnika.
