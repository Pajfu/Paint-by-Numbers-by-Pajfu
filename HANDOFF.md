## Aktualny checkpoint: automatyczny limit pól (2026-10-09)

Branch: region-aware-segmentation. Automatyczny limit według płótna i kadru jest domyślny; opcja Własny 1–10000. Redukcja przed konsolidacją, ograniczenia utraty jakości i ręczna ochrona. Przekroczenie limitu jawnie blokuje eksport. Czytaj benchmark/FIELD-BUDGET.md i field-budget-summary.json. To zastępuje historyczne informacje poniżej o limicie 100000 i niewdrożonym budżecie. Kalibracja wstępna, nie cały audyt. Smoothing strong/0.4 mm bez zmian. Zachowaj lokalne zmiany, nie merge do main.

Latest: consolidation reuses a diagnosis only within a synchronous pass; public APIs remain fresh. Added per-stage consolidation timings and alternating benchmark against 8c143ee. Median synthetic 17.94 -> 12.23 ms, identical pixels/labels; not a photo speedup. Smart automatic/custom field budget is next, not implemented yet.

Checkpoint: early region reduction remains opt-in (regionAwareReduction:true), not enabled in UI. Two photos unchanged; no proven speedup. validateBatch reuses already refreshed facets internally; public micro QA remains fresh. Approved next step is consolidation optimization, then automatic scene/canvas field budget plus custom setting. See benchmark/EARLY-REGIONS.md.

## Aktualny etap: wcześniejsza ocena wąskich regionów (2026-10-09)

Użytkownik zlecił następny etap segmentacji i dopuścił nowy branch. Praca na region-aware-segmentation, od f8ebb73; nie merge'ować main. Smoothing pozostaje bez zmian: strong / 0.4 mm domyślnie, long opcjonalnie. Dokumentacja bieżącej zmiany: benchmark/EARLY-REGIONS.md. Historyczne polecenia branchy i zakazy poniżej nie zastępują aktualnej prośby użytkownika.

## Najnowszy etap: pierwsza wersja smoothingu (2026-10-08)

Użytkownik zlecił nowy branch i smoothing: shared-contour-smoothing od2da96fe. Zastępuje wcześniejsze „czekaj” i „bez smoothingu”. Czytaj benchmark/SMOOTHING.md. Nowa opcja w zaawansowanych: dotychczasowy kontur(default) / łagodne zaokrąglenie(próbne). Jeden bounded pass na wspólnych raw chains (.24px/coordinate, limit tolerance), stałe junction/exterior, manual i priority≥9. Brak zmiany cm/palety. Projekty zapisują smoothing, stare defaultoff.

rf porównuje rzeczywiste glify z baseline, zamraża granice pól tracących numer i ponawia do4razy; potem globalny fallback. Wąskie pola blokowane z zapasem na przemieszczenie konturu. Brush QA nadal raster proxy, nie deklarować exactvector malowalności wszystkich szyjek. Renderer/SVG/print wspólna geometria; CLI jeszcze bez tej opcji.97unit, production-browser, worker, exports i dedicated smoothing-browserPASS. Test project roundtrip i oldlegacyoffPASS.

Mały pomiar Picarta22 po przygotowaniu frozenmap:2553pola,0→0unresolved,0zmienionych pikseli;60pól zachowało starykontur;points143730→149565. Jeden crop outputs/smoothing/comparison.png, brak dużej galerii. Wygląd i siła smoothingu wymagają oceny użytkownika. Nie włączać mocniejszego/przesuwać dalej granic bez rozszerzenia walidacji. Pełny audyt nadal otwarty.

## Poprzedni etap: Picarta22 — zaakceptowany wygląd (2026-10-08)

Użytkownik sprawdził generowanie i zaakceptował wygląd. Polecił commit/push i CZEKAĆ na instrukcje; nie rozpoczynać smoothingu ani dalszej pracy automatycznie.

Dodano repairUnreadableFields jako końcowy fallback po wyczerpaniu bezpiecznych scaleń, wspólny dla Worker/UI/CLI. Rozszerza ograniczoną korektę kształtu używaną dla refleksów na inne pola bez numerów. Wykorzystuje istniejące lokalne/globalne limity, manual lock, anchory cech, pełne kontury i realne glify. Istniejące częściowe ostrzeżenie pędzla/cienki ogon nie blokuje poprawnego miejsca na numer; nowe blockery, podział dawcy, nowe mikropola nadal odrzucają zmianę. Brak zwiększania progów koloru i zmniejszania fontu/pędzla. CLI zachowuje referencję i budżet z micro repair.

Picarta22,29kolorów,detail3,Picarta1024,Auto,seed42,45×65poziomo. Dwa zamrożone warianty kadru:4→0blockerów/20zmienionychpx i5→0/23px, liczba pól bez zmian. Pełne generowanie również0braków; benchmark/picarta22-summary.json zawiera metryki/provenance. Nie twierdzić że dokładnie odtworzono screenshot2586/2; użytkownik wyraźnie preferuje usunięcie problemów zamiast gonienia identycznych liczb. Private photos/crops pozostają ignored.

93unitPASS; production-browser, exports, paintability-worker i eye-highlight-browserPASS (także pattern fallback w realnym Workerze). Próba CLI smoke nie wystartowała z powodu brakującego prywatnego settings.json; nie traktować jako PASS CLI. Pełny audyt NIE zakończony: confidence-aware semantyka, pełne region objective, final feature QA i szersza walidacja nadal otwarte. Smoothing nie wykonany.

## Poprzednia mała zmiana: jeden tryb generowania (2026-10-08)

Na prośbę użytkownika usunięto widoczny wybór „Dotychczasowe ustawienia”/„Lokalna naprawa malowalności”. rf zawsze stosuje pełną QA, także dla legacy/missing mode w starych projektach; niewiarygodny pomiar pędzla blokuje eksport szablonu. Stare flagi nie przełączają algorytmu. Hidden input paintability-mode=physical utrzymuje kompatybilność skryptów, openProject ignoruje historyczny wybór, recommendation cache nie zależy od tej flagi. Nie zmieniać tego z powrotem w osobne algorytmy.

Sekcja „Zaawansowane: malowalność i kontury”, etykiety „Próg ostrzegania o małych polach (mm²)” i „Pędzel referencyjny (mm)”. Cel pól/dm² ukryty, usunięty z głównego raportu; pole kompatybilności zostaje wewnętrznie. Raport nazywa ostrzeżenia uwagami bez blokady. Brush1/font4.5/area6.45 pozostają. Nie było zmian segmentacji ani smoothingu; wcześniejsze projekty zachowują zapisane mapy, ale dostają wspólną kontrolę jakości.91unit i eye-highlight-browser PASS; sprawdzono odczyt projektu z jawnym legacy oraz ukrycie przełącznika. Test produkcyjny aktualizuje oczekiwania na wspólne QA. Ocena wyglądu refleksów przez użytkownika nadal otwarta.

Production-browser PASS (1024/2000, determinism, project roundtrip, unknown-brush export gate); osobny smoke z jawnym legacy również PASS. Brak nowego benchmarku zdjęć przy tej małej zmianie UI/QA.

## Poprzedni etap: zachowanie refleksów oczu (2026-10-08)

Po d961c5f użytkownik zaakceptował usta, odrzucił pogorszenie oczu i zatwierdził lokalną korektę kształtu refleksów. Przeczytaj benchmark/EYE-HIGHLIGHTS.md i eye-highlight-summary.json. Heurystyka isEyeHighlight bierze większość iris/pupil12/15 oraz kontrast otoczenia, nie sam max priority. Merge nie może zgasić takiego refleksu. Bounded labelRepair rozszerza istniejące grow: minimalny wymiar glifu, obroty, offsets, opcjonalny trim≤25%, porządkowanie nowych mikropól dawcy z ochroną anchorów. Manual HARD (również pośrednie połączenie), pełne contours/glyph/geometry QA i budżet zmian pozostają. Marginalny brush warning dawcy nie jest blockerem, rzeczywisty whole-field/brak numeru jest. Nie ma smoothingu.

Frozen stary final user-65:2611→2608pól,4→0braków,92px zmienione; oczy15 i4px. Oba refleksy zachowane, powiększone/bardziej regularne, usta jak zaakceptowana poprawa. Lokalny obraz outputs/remaining-fields-before/eye-warnings-report.json.png, prywatny/ignored. Użytkownik musi teraz ocenić wygląd; nie zakładać zgody. Osobne pełne generowanie:2608pól,100%num,0singleton/hard/whole-field,stopcomplete,matching raster/mask hashes.92px NIE dotyczy fullpipeline.91unitPASS, production/exports/workerPASS, nowy eye-highlight-browserPASS: actual font, Worker, budżet i repeated prepare. Mikro-worker przekazuje repairReferenceCM i stan budżetu żeby grow nie znikał z rozliczeń.

Pozostałe ograniczenia: to heurystyka refleksów, nie model anatomiczny; złożony przypadek może być kosztowny (dedup i preflight odrzucają część kandydatów). Nie wszystkie zdjęcia zwalidowane. Nieudany grow pozostawia refleks i jawny unresolved zamiast gasić go dla100%. Smoothing wspólnych krawędzi dopiero po ocenie tego etapu. Prywatnych fotografii nie commitować, main nie merge'ować.

## Poprzedni etap: domknięcie czterech braków numerów (2026-10-08)

Po9f353d4. Użytkownik zaakceptował wygląd psa na zrzucie45×55,30kolorów,detail3,Picarta1024,seed42 (1030pól/100%). Dopuszcza bezpieczne scalenia, smoothing ma być kolejnym etapem, NIE wykonano go teraz. Portret grupowy i wcześniejszy pies nadal zgłaszały odpowiednio5/1 braków; kontrolowany user-65 reprodukuje4, nie twierdzić że dokładnie odtworzono oba zrzuty.

Przeczytaj benchmark/SOURCE-FIDELITY.md i source-fidelity-summary.json. Wszystkie4 brakujące pola blokował palette-distance gate przed geometry/semantic QA. Z sourceRGB gate teraz mierzy positive source-loss RMS względem baseline ORAZ current, normalizowany istniejącymi24/64; dodatkowy peak64. Poprawy nie anulują strat. To zmiana polityki percepcyjnej, nie równoważny stary limit. BezsourceRGB legacy gate zachowany. Manual/feature checks/global budgets/font4.5/brush1 bez zmian.

Frozen final map2611→2606 pól,4→0 braków,106 zmienionych pikseli(0.010109%),0singleton/hard/whole-field blockers. Osobno pełny pipeline z pasującymi raster/mask hashes2611→2606,4→0,ΔE8.285799→8.288237,semΔE8.566297→8.571321; stopcomplete.106px NIE jest pomiarem całego pipeline.86unit,production-browser,paintability-worker,exports PASS. Zbudowano HTML.

Wizualny kompromis: cztery lokalne cropy pokazują usunięcie drobnych różowych wysepek ust i jasnych refleksów oczu. Oczy rozpoznawalne, ale użytkownik musi jeszcze ocenić tę zmianę. Nie powołuj się na zgodę na psa jako zgodę na utratę refleksów. Brak dużej galerii; prywatne outputs/remaining-fields-before/source-loss-report.json.png. Nie deklarować uniwersalnego0blokad ani pełnej produkcyjności. Kolejno ręczna ocena portretu, ponowny pies użytkownika; następnie decyzja o smoothingu wspólnych konturów z ponownym QA. Nie automatycznie zmieniaj kolejne mechanizmy przed oceną.

## Poprzedni etap: source-aware objective + early consolidation (2026-10-08)

Przeczytaj benchmark/REGION-CONSOLIDATION.md i consolidation-summary.json. Zmiany po686df5f: sourceRGB przechodzi z process przez pipeline/Worker i zapis base64 projektu (legacy bez źródła ma fallback). Wspólny evaluateRegionChange ocenia realny przyrost błędu RGB/LAB i usuwaną granicę; microfield i local repair korzystają z niego. Parametry score są wstępne, nie skalibrowane percepcyjnie. Manual hard, brush1mm/font4.5pt bez zmian.

Normalny build(!ov) ma teraz konsolidację PRZED zwróceniem baseline. Wykorzystuje te same repairBatch/evaluateLocalMerge/validateBatch oraz budżety co final repair. Dopuszcza pośredni union nadal bez numeru tylko przy spadku blockerów i braku regresji wcześniej dobrych pól. Test4 wąskich pasm wymaga3 kolejnych scaleń i przechodzi. Coarse recommendation/seed probes nadal omijają ten koszt (nie są certyfikatem jakości). CLI korzysta z tego samego etapu, ale mierzy font przybliżeniem0.7em.

82 unit PASS; production-browser/exports/worker parity + consolidation PASS. Testy RGB roundtrip, old projects i manual conflict. Poprawiono filtr kandydatów glyph search o możliwość półpikselowego przesunięcia; końcowe geometry checks bez rozluźnienia. Dużej galerii nie tworzono.

Jeden realny final A/B (zgodne raster/mask hashes): user-65,65×65,26 kolorów,detail4,Picarta1024,Auto,seed42. Final2587→2611 pól,4→4 unresolved,0→0 singleton/hard/whole-field blockers; ΔE8.29216→8.28580; sourceedge proxy.55602→.55833. Wczesny etap523→52 blockerów,458 scaleń,18 przebiegów; final repair18→4 przebiegi. NIE twierdzić, że jest przyspieszenie: nowy total obejmuje18+4. Stop final noAdmissibleRepair, nadal NIE production-ready. Ręczna ocena wyglądu pozostaje do wykonania.

Kolejno: ręczna ocena portretu/zwierzęcia, powody4 pozostałych braków, kalibracja objective, dalsze usuwanie wizualnie zbędnych (także czytelnych) regionów oraz soft confidence-aware semantyka. Bazowy reducer/refine nadal ma starsze funkcje celu; nie ogłaszać całej architektury ujednoliconej. Nie resetuj nowszych lokalnych zmian. Małe pomiary zdjęć dozwolone; duża galeria tylko na prośbę/po uzgodnieniu użytkownika.

## Kontynuacja: aktualny graf regionów i initial numbering (2026-10-08)

Nowsze niż checkpoint0995046. Naprawiono `reduce/absorb`: ownership a.id, bbox, compactness i graf kontaktów są aktualizowane po każdym union. Promień union jest invalidated=null; w trybie korzystającym z radius jest dokładnie przeliczany na lokalnym bbox przed kolejną decyzją, a Picarta area-only nie używa tej wartości. Stałe anchory cech nadal odnoszą się do pierwotnej struktury; to nie jest jeszcze confidence-aware model anatomiczny. Ręcznie chroniony component nie może zostać pośrednio powiększony przez kontakt w niechronionym pikselu brzegu.

Nowa initialLabelNumbers: tylko nowy projekt, bez overrides. Propozycja krótkich numerów bazuje na realnym fit1/22, następnie rzeczywiste cyfry są mierzone. Akceptacja wyłącznie przy mniejszej liczbie unresolved i bez utraty żadnego wcześniej czytelnego pola. Saved numberById i powtórne rf pozostają stabilne. Nie jest to globalne optimum ani zmiana liczby farb.

Testy syntetyczne: zgodność aktualnego graph/ownership/area/perimeter/bbox po setkach union, radius z pełnym facets, manual bridge, real-digit rejection i saved-project numbering. Nadrzędny problem wcześniejszej label-aware consolidation nadal OTWARTY: te poprawki stabilizują dane wejściowe wspólnego region objective, nie zastępują tego etapu.

Preferencja użytkownika: małe porównania zdjęć do optymalizacji są dozwolone; nie generować dużych galerii bez poproszenia/uzgodnienia. Można poprosić użytkownika o ręczną ocenę wyglądu. Próg brush1mm/font4.5pt bez zmian. Aktualne wyniki i testy: benchmark/REGION-STATE.md.

## Najnowsze zadanie: architecture audit + truthful labels (2026-10-08)

Nadrzędna instrukcja użytkownika: audyt przed dalszym rozwojem. Przeczytaj `benchmark/DESIGN-AUDIT-PBN.md`. Nie rozwijaj nowych funkcji/UI/GPU/smoothingu. Branch `paintability-budget`, bez merge do main; nie resetuj lokalnych zmian.

Zidentyfikowano lokalne zdjęcie ze zrzutu. Faktyczne ustawienia zrzutu: 65×65 cm, 26 kolorów, detail 4, Picarta Standard, Auto, 5 twarzy. Nie 45×55. Historyczny snapshot d05 w benchmarku daje 1830/306, zrzut 1904/306 — NIE twierdzić, że dokładna reprodukcja jest zakończona. Seed testowy42; pełny projekt użytkownika nieznany. Prywatnego wejścia nie dodawać do repo; runner przyjmuje PBN_USER_INPUT z otoczenia.

Nowe pliki audytu odróżniają potwierdzone mechanizmy od hipotez. Potwierdzone: stale radius i facet ownership w bazowym reducerze; brak source-edge cost; ograniczony label search; rozbieżne cele etapów. Te przyczyny NIE zostały jeszcze wszystkie naprawione. Wcześniejsze lokalne zmiany unified repair, soft feature handling, batch validation i diagnostics zachowano. Nie uznawać checkpointu za production-ready.

Nowa zmiana Phase1: po dotychczasowym label search szerszy fallback128 punktów, principal axis i dodatkowe kąty; dokładny test poligonu z otworami. Font4.5pt/pad0.15mm bez zmian, fitMargin liczone w poprawnie obróconym układzie. Na zamrożonej historycznej mapie:306→210, zero zmienionych pikseli. Detektor5 twarzy. Próba innej numeracji dała307, więc jej nie wdrożono. To nie jest wynik finalnego nowego production repair.

Walidacja:70 unit PASS, exports PASS, paintability-worker PASS, production-browser PASS. Wyniki prywatne `outputs/design-audit*`; provenance w JSON. Ostatnia kosmetyczna formatyzacja zmienia hash pliku bez zmiany algorytmu. Raport podaje dokładne hashe zmierzonych wersji.

Kolejne kroki: domknąć Phase1 numeracji z bramką braku regresji i pomiarami, E/W/H/O (aktualny region graph + wspólna ocena + źródłowe LAB/edges), potem early label-aware consolidation, confidence/feature-level semantics. Testy 5–10 finalnych obrazów i ocena wizualna po większym checkpointcie. Nie sumować zysków numeracji i placement ani nie porównywać baseline z finalem. Nadal wymagane zero rzeczywistych blockerów przed uznaniem produkcyjności.

## Najnowsza korekta: MERGE-FIRST (2026-10-07)

Przeczytaj benchmark/MERGE-FIRST.md. Użytkownik odwołał grow-first/abort: semantyczne mikropola mają przede wszystkim być scalane. Singleton zawsze merge bez grow; wyjątkowy grow dla wielopikselowego, unikalnego iris/pupil po sprawdzeniu sąsiadów i tonalnych odpowiedników. Porażka grow wraca do merge. Brak odbiorcy zostawia QA i obraz; nie rzuca błędu przygotowania. Eksport nadal kontrolowany. Poprzednie wpisy o odrzucaniu obrazu są historyczne.

62 unit; test dokładnego komunikatu o2mikropolach na kontrolowanym przypadku starego resolvera oraz brak abortu w nowym. Zdjęcie użytkownika nie zostało wskazane mimo pytania — nie twierdzić, że dokładnie odtworzono jego wejście. Pięć benchmarków nadal0singletonów/hard micro;15PNG identycznych z poprzednim checkpointem. Logi merge-first-*.log, summary i galeria zapisane. Nie resetuj lokalnych zmian, nie merge do main.

## Najnowszy checkpoint — semantic singleton invariant (2026-10-07)

Użytkownik zatwierdził kontynuację po prośbie o zatrzymanie i wyjaśnienie planu (odpowiedź: Wykonać). Bieżące zadanie: zachowanie feature zamiast automatycznego zamrażania mikropól. Raport: benchmark/SEMANTIC-MICROFIELDS.md, liczby: benchmark/semantic-microfield-summary.json. Ten wpis zastępuje dawne instrukcje odraczające growUnreadable.

Dodano microfieldMetrics, minimalne featureInstances (wspólna rodzina7/12/15), growSemanticMicrofield i wspólny resolveMicrofields w Workerze oraz CLI. Automatyczny tag/kontrast nie blokuje mandatory merge. Ważny główny komponent dostaje najpierw lokalną próbę wzrostu z pełnym QA. Brak bezpiecznego rozwiązania kończy się jawnym błędem, nie akceptacją automatycznie chronionego singletona. Ręczne blokady są osobno raportowane. Nie ma ogólnego reshape; licznik0 jest celowy.

Pięć zdjęć1024,45x55: singletony929→0, hard micro1986→0; zero również po prepareProduction. Na realnych zdjęciach grow0, bo główne struktury były już większe, a scalono tonalne odpryski. Grow źrenicy i tęczówki zweryfikowany syntetycznie, także2×gęstość i realny font przeglądarki/Worker. Pozostały większe pola bez numeru: portret289, pies198, kot138, Picarta7 47, Picarta10 126 po legacy; Physical Picarta7 43. Nie nazywać programu w pełni gotowym produkcyjnie.

Wizualnie: oczy/brwi zachowane; Picarta7 straciła drobny refleks w jednym oku — jawnie odnotowane ograniczenie. Galeria lokalna benchmark/outputs/semantic-microfield/gallery.html; eye-comparison.png pokazuje powiększenia. Prywatnych obrazów NIE commitować. Stan sprawdź git status/log, nie resetuj. Gałąź paintability-budget, bez main merge.

Walidacja:58 unit, browser, exports, production-browser, paintability-worker, semantic-worker. Logi outputs/semantic-*.log. Kontrola końcowa nie akceptuje nowych hard-micro pól po naprawie; kontrola readableSeeds odrzuca pogorszenie wcześniej czytelnych sąsiadów po merge. Przywrócenie sesji nie oznacza automatycznej zgody na smoothing. Najbliższa praca dotyczy większych pól bez numeru i estetyki zachowania refleksów, z oceną zdjęć i bez obniżania1mm/4,5pt.

## Najnowszy checkpoint: microfield cleanup (2026-10-07)

Ten wpis zastępuje plan growUnreadable poniżej. Najnowsza prośba użytkownika: usunąć mikropola u źródła segmentacji, zmierzyć sam cleanup, pokazać BEFORE/AFTER, commit i push paintability-budget; nie merge do main i nie zaczynać dużego kolejnego etapu przed oceną.

Przeczytaj benchmark/MICROFIELD-CLEANUP.md i benchmark/microfield-summary.json. Zaimplementowano wspólny semanticNoiseCleanup + smallest-first microfieldCleanup w core, próbne 2,75 mm², blokady ręczne, scala odcienie w jednej klasie automatycznej. Początkowe umieszczenie przed reducerem pogorszyło psa; finalnie cleanup jest po bazowym reducerze/refinement, przed QA i naprawą. Porównano 2,5/2,75/3 mm² i stare 0/1/2/3 cleanStrips na5 zdjęciach. Historia 9edc95f/4eed865 zbadana bez checkoutu; kontrolowana ablacja 2×2×2 używa tej samej mapy i masek.

Bez późniejszej naprawy: brak numeru portret14449→3714, pies3216→3086, kot3444→2982, Picarta7 2289→1529, Picarta10 3698→2144. To surowy baseline przed naprawą; NIE porównywać bezpośrednio z wcześniejszymi liczbami po prepareProduction. Zmiana0,32–2,35% pikseli. Nadal pozostają hard-micro konflikty i dużo brakujących numerów; NIE deklarować pełnego sukcesu ani produkcyjności. Zachowane obrazy lokalnie benchmark/outputs/microfield/gallery.html, prywatnych zdjęć nie commitować.

QA: belowMinArea6,45, lokalne ogony i >15% niedostępności to warning, nie automatyczna blokada eksportu. Blocking: brak numeru lub prawie całkowita niedostępność przy zbyt małej szerokości (modelowe ≥99%). Pędzel1mm i font4,5pt bez zmian. Naprawa całych pól wybiera blocking; metryki ostrzeżeń pozostają widoczne.

Walidacja:52 unit, browser, exports, worker i końcowy production-browser PASS. Wcześniejsze lokalne zmiany Workera/naprawy zostały zachowane i są częścią checkpointu. Następny krok dopiero po ocenie galerii: rozwiązać pozostałe ważne mikrostruktury/mieszane maski i większe pola bez miejsca na numer, bez powrotu do globalnego agresywnego reducera. Aktualny HEAD odczytaj z Git.

## Przejęcie po zmianie konta — najnowsze ustalenia 2026-10-07

Użytkownik potwierdził, że po zmianie konta historia tego czatu pozostaje na tym samym komputerze. Prośba „Kontynuuj pracę” oznacza dalszą pracę nad poniższym celem, a nie ponowny audyt od zera. Jest też `AGENTS.md`, żeby nowy czat odnalazł instrukcje. Gałąź nadal `paintability-budget`, draft PR #2; nie merge do main. Stabilny pierwszy etap został wypchnięty w `460b78f`; nowszy etap jest opisany w bieżącym HEAD/logu.

**Cel NIE jest jeszcze osiągnięty:** zostało wiele problematycznych pól. Nie nazywać generatora gotowym produkcyjnie. Użytkownik ponownie podkreślił, że chce wyeliminować wszystkie niemalowalne pola i porównuje z drakarah/paintbynumbersgenerator.

**NOWE ZEZWOLENIE:** ważne automatycznie wykryte detale mogą zostać zmienione, także powiększone/poszerzone i z przesuniętą granicą, jeżeli zachowają rozpoznawalność i dobry wygląd oraz znikną problemy malowania. Obecny kod nadal zachowuje wiele granic zbyt konserwatywnie. Ręczna ochrona nadal twarda. Nie zmniejszać pędzla 1 mm/czcionki 4,5 pt. Brak zgody na krzyżyki/atlas. Nie robić smoothingu.

### Najważniejsze następne zadanie — JESZCZE NIE ZAIMPLEMENTOWANE

Kontrolowany wzrost pola pod prawdziwy prostokąt numeru: zostawić istniejące piksele źrenicy/małego pola i dodać niewielki lokalny obszar, zamiast usuwać cały detal. Ocena ma uwzględniać wygląd oka/twarzy, zachowanie sąsiadujących struktur, budżet wizualny i rzeczywistą czytelność donorów. Sprawdzać, czy nie usunięto tęczówki/białka, nie rozbito sąsiada, nie powstały nowe problemy pędzla. Zaplanowano operację `growUnreadable`, ale **nie napisano jej**. Zacząć od testowego małego ważnego pola, którego nie można bezpiecznie scalić, a można lekko powiększyć. Następnie prywatne Picarta 7/10 i galeria przed/po; zmiany ważnych detali wymagają oceny wizualnej.

### Referencja — ustalenie z kodu, pomiar zdjęć nadal do zrobienia

Lokalny adapter `benchmark/reference.cjs` i pobrany `benchmark/reference/main.js` są dostępne. W upstream `createSVG` około linii 2985 font to `fontSize / nrOfDigits`, następnie skaluje się wraz z `labelBounds` w zagnieżdżonym SVG o viewBox 100×100; użyto również `overflow=visible`. Brak zgłoszenia problemu nie dowodzi minimum 4,5 pt ani zgodności z naszym QA. **Nie wykonano jeszcze nowego pomiaru tego samego rastra referencji ze wspólną QA ani rozkładu rzeczywistego fontu.** To trzeba zrobić, a nie twierdzić z góry, że referencja jest gorsza. Ustawienia użytkownika: RGB, 30 kolorów Picarta, 1024/16 lub 2000/13, smallest-first, max 100000.

### Zapisane wyniki i walidacja

`benchmark/local-repair-summary.json` zawiera 5 porównań 1024 oraz Picarta 7/2000; brak prywatnych zdjęć. Lokalna galeria: `benchmark/outputs/local-repair/gallery.html`. 1024: problemy baseline → nowa naprawa: portret 3678→3225, pies 1210→785, kot 1151→893, Picarta 7 732→587, Picarta 10 1167→936. 2000 Picarta 7: 678→497. Liczby bez numeru poprawiają się mniej, szczególnie w ważnych detalach — to priorytet. Metryki 2000 są sprzed końcowej poprawki kontekstu kandydatów; JSON ma jawną uwagę. Nie przedstawiać tej próbki jako pełnej walidacji całego zbioru ani odtworzenia zgłoszenia 600/50 użytkownika (nazwa jego pliku nadal nieznana).

Nowe rzeczy po pierwszym checkpointcie: kontekst wszystkich kolorów w hipotetycznej geometrii, wycofywanie tylko napraw szkodzących czytelności sąsiadów, zachowanie skumulowanego budżetu i referencji w projektach, rozróżnienie limitu wyszukiwania/limitów przebiegów, kosztowne lokalne naprawy przeniesione do anulowalnego Workera z OffscreenCanvas i rzeczywistym pomiarem fontu. Test `tests/paintability-worker.cjs` potwierdza zgodność pomiaru z głównym wątkiem, zachowanie buforów i anulowanie. Rdzeń: 44 testy przeszły. Pełne browser/exports/production testy również przechodziły; sprawdź końcowy log `benchmark/outputs/production-handoff.log` i commit walidacji.

Benchmarky są zakończone; nie trzeba wznawiać starych identyfikatorów procesów. `PBN_REUSE_OLD=1` używa historycznego B, `PBN_RESOLUTION=2000` zmienia profil, `PBN_IDS` wybiera przypadki. Wyniki prywatne ignorowane. Nie podmieniaj automatycznie dobrego baseline na wieloprzebiegowe czyszczenie: eksperyment 0/1/2/3 na jednym portrecie jest obiecujący, ale nie ma jeszcze pełnej oceny włosów/oczu całego zbioru.

## Aktualny kierunek: lokalna naprawa (2026-10-07, wcześniejszy wpis)

Nowe instrukcje zastępują wcześniejszy globalny budżet Physical. UI/CLI zachowują dobry baseline, a potem lokalnie naprawiają problemy. Szczegóły, progi, ograniczenia i reprodukcja: [benchmark/LOCAL-REPAIR.md](benchmark/LOCAL-REPAIR.md). Stary globalny reducer pozostaje tylko do porównań. Nie wykonywać smoothingu przed rozwiązaniem jakości segmentacji. Nie deklarować produkcyjności przy konfliktach.

Zachowano i rozszerzono pomocniczą siatkę pędzla. Nowy moduł: src/engine/paintability.js. Raporty i prywatna galeria: benchmark/outputs/local-repair (ignorowane). Pełna walidacja końcowego etapu i podsumowanie wyników są wykonywane w bieżącej sesji; wcześniejsze liczby poniżej dotyczą historycznych checkpointów.
# Przejęcie pracy — 2026-10-06

## Zacznij tutaj — aktualny stan

### Najnowszy etap — pomocnicza siatka pędzla (po 0b7c7dc)

Ostatni wysłany checkpoint reducera: `0b7c7dc`. Aktualny HEAD odczytaj `git rev-parse HEAD`. Ten wpis ma pierwszeństwo przed historycznymi ograniczeniami pomiaru poniżej.

DONE: quality() dla pędzla poniżej2px próbuje siatki pomocniczej ze skalą ceil(2/widthPixels), maksymalnie4× i16 mln komórek. To próbkowanie tych samych komórek geometrycznych, nie dodatkowy detal zdjęcia. Raport zawiera brushSamplingScale, brushEvaluationWidthPixels i brushMetricMethod. Przy przekroczeniu limitów wynik pozostaje unknown/null. Fizyczny eksport UI/CLI w takim przypadku jest blokowany, nawet jeśli wszystkie etykiety mieszczą się w polach. Legacy nie otrzymało dodatkowej blokady. Parametry1mm/6,45mm²/41pól na dm²/15% pozostają próbne.

DONE: lokalna ocena kandydatów reducera stosuje tę samą siatkę pomocniczą co raport. Test identycznego fizycznego cienkiego ogona na siatce1× i2× uzyskuje tę samą niedostępną frakcję. Dziesięć nieregularnych map sprawdza metryki po KAŻDYM merge względem pełnego przeliczenia, w tym pięć przy pomocniczym próbkowaniu. Są to testy modelu geometrii, nie fizycznej pracy pędzla ani dowód równoważności różnych segmentacji1024/2000.

NOT DONE: smoothing, pełny benchmark zdjęć oraz strojenie pozostają do wykonania. Zmiana oceny pędzla może zwiększyć liczbę scaleń przy1024; potrzebne nowe porównanie wizualne, w tym prywatne pary. Dotychczasowy paintability-smoke.json identyfikuje STARY rdzeń swoim hashem i nie dowodzi jakości obecnej wersji. Portret2000/112s i551 pól opisany poniżej dotyczy poprzedniego checkpointu0b7c7dc, nie pomiaru tego etapu.

Dokładny następny krok: odtworzyć pełne UI na wybranym portrecie Picarta45×65 przy1024 i2000 (tryb physical,30kolorów,seed42,budżet1200). Zapisać lokalne obrazy przed/po i jakość: brakujące numery, powierzchnie, niedostępność, granice oka/brwi oraz czas. Zbadać ewentualne nadmierne scalanie przed szerokim benchmarkiem i smoothingiem. Nie podwyższać progu15% ani limitu koloru tylko dla lepszego wyniku testów.

Stan limitów w trakcie etapu:91% okna5h,14% tygodnia; stabilny checkpoint ma pierwszeństwo przed rozpoczynaniem dużego smoothingu. Odtworzenie baseline zostało wykonane na aaf202f i jest opisane niżej.

### Kontynuacja od aaf202f — reducer geometrii i miękka semantyka

HEAD wejściowy po fetch/pull: `aaf202f894ccdac6bc792368f125a9b3a96c3d7f`. Gałąź bez zmian: `paintability-budget`; nie zmieniono main ani PR #2. Ta sekcja zastępuje poniższy opis stanu implementacji; wymagania soft semantics nadal obowiązują.

DONE: fizyczny `reduce()` deleguje do `reduceGeometry()`. Kolejność kandydatów uwzględnia aktualny deficyt powierzchni i niedostępność pędzla. Każdy kandydat ocenia wynikową geometrię, poprawę kosztu, niedostępną powierzchnię, kontakt, obwód i różnicę koloru. Pomiar obejmuje wszystkie komponenty farby odbiorcy, które po zmianie stają się połączone. Znane pogorszenie dostępności odrzuca merge. Obszar zmiany z marginesem zależnym od pędzla jest przeliczany przed decyzją; aktualizowane są identyfikatory pikseli, graf kontaktów i metryki odbiorcy. Promień wpisany NIE służy do dalszych decyzji reducera; po zmianie jest unieważniany (null), a pełny raport/numery mierzą go od nowa.

DONE: ręczna ochrona blokuje całe pole. Jednorodne automatyczne klasy >=3 mogą scalać podobne odcienie wewnątrz tej samej klasy, bez likwidowania widocznych granic różnych klas. Pola obejmujące różne klasy pozostają konserwatywnie zablokowane jako źródła; to nadal może pozostawiać konflikty. Maksymalny dryf względem oryginalnej mapy kwantyzacji: próbne ΔE24 w semantyce,32 poza nią. `originalCM` przechodzi przez UI, warianty, CLI i zapis projektu; stare projekty zakotwiczają mapę przy otwarciu. Fizyczny tryb pomija dawną końcową korektę kolorów, która mogłaby obejść ten limit. Kwantyzacji i Picarty nie zmieniano. Naprawa numerów w trybie fizycznym używa tego samego reducera; rzeczywiste glify przeliczane między partiami. Legacy zachowuje poprzedni reducer.

NOT DONE: pomocniczy pomiar pędzla poniżej2px, smoothing, pełny benchmark i tuning. Nieznana dostępność nadal nie oznacza0; etap geometrii w tym przypadku używa dokładnej powierzchni/obwodu i nie udaje wiarygodnego pomiaru szerokości. Tryb nadal eksperymentalny, nie domyślny. Wymagana ocena wizualna prawdziwych oczu, nie tylko syntetycznych masek.

Baseline aaf202f: frozen install, build,29 unit, browser, exports, production-browser i semantics odtworzone pomyślnie. Regresje nowego reducera: testy syntetycznej źrenicy/tęczówki/białka, ogona brwi, blokady ręcznej, dryfu po kolejnych operacjach, konfliktu budżetu oraz zgodności aktualizacji lokalnej z pełnym pomiarem po każdym merge na pięciu nieregularnych mapach. Pełne wyniki bieżących testów dopisywane przy checkpointcie.

Nieudany eksperyment: pełne `facets()+quality()` dla każdego kandydata wielokrotnie analizowało ogromne pola tła; portret1024 trwał kilka minut i został przerwany, a test2000 przekroczył120s. Nie wracać do takiego przeliczania bez pomiaru. Zastąpiono pomiarem lokalnym z marginesem; pierwszy portret1024 z nowym rdzeniem: około16,5s,1200 pól (pomiar kontrolny, nie benchmark jakości).

Wyniki checkpointu:35/35 unit, build, browser, exports i production-browser przeszły; test projektu sprawdza także zachowanie originalCM. Kontrolny rdzeń portretu2000 trwał112,2s i skończył z551 polami przy limicie1200, ponieważ nadal naprawiał pola trudne dla pędzla.1024 miał1200 pól i nieznaną dostępność. To istotna różnica, nie sukces niezależności od rozdzielczości; potrzebna ocena wyglądu i czasu. Nowego pełnego benchmarku jeszcze nie ma.

Następny krok po checkpointcie: sprawdzić pomiar pędzla na pomocniczej siatce przy niskiej rozdzielczości, dodać regresję fizycznie identycznego ogona1024/2000; potem smoothing oraz pełna ocena. Nie deklarować ukończenia całego branchu.

Gałąź `paintability-budget`, baza `production-readable-fields` @ `55620b8d35e775e2b42f2a2bc4daca37af7a4439`. Ostatni checkpoint kodu aplikacji: `d3e43950a1646a10478f60b9077ddc7953475416`; późniejsze commity zawierają benchmark i dokumentację. Dokładny aktualny HEAD: `git rev-parse HEAD`. Draft PR: https://github.com/Pajfu/MalowaniePoNumerachCodex/pull/2 (do gałęzi bazowej, nie main).

**Stabilny etap częściowy, NIE koniec planu.** Gotowe: fizyczne parametry, rzeczywisty budżet pól, metryki całego pola, opcjonalny tryb UI/CLI, kompatybilność projektów i podstawowe porównanie20 przebiegów. Nowe koszty geometrii są mierzone; reducer nadal wybiera sąsiada według dotychczasowego kontaktu/koloru/zwartości. Naprawa po segmentacji uwzględnia znaną niedostępność i ma limit8% zmian. Nowego smoothingu jeszcze nie zaimplementowano.

**Najbliższa implementacja:** w `core.js:reduce` podłączyć per-field brush accessibility do wyboru pól i kosztu kandydatów, z aktualizacją metryk po scalaniu (nie używać nieaktualnych wartości promienia/geometrii). Zachować ręczne blokady, granice klas semantycznych i ograniczenie odchylenia koloru względem oryginału. Dodać test, że scalenie rzeczywiście poprawia geometrię ogona, a nie jedynie zmniejsza liczbę pól. Potem wspólne kontury z metrykami odchylenia/topologii, pełny benchmark z detektorami i oceną wizualną. Nie włączać próbnego trybu domyślnie przed tymi pomiarami.

### KRYTYCZNE — soft semantic protection jest częścią tego etapu

`paintability-budget` NIE jest ukończony, dopóki automatyczna ochrona semantyczna może pozostawiać niemalowalne pola albo pola oznaczone jako wymagające poprawy.

Automatyczna ochrona semantyczna ma chronić rozpoznawalną strukturę i ważne granice detalu, a NIE każdy mikroskopijny fragment segmentacji wewnątrz tej struktury.

Dotyczy to m.in.:
- białek oczu,
- tęczówek,
- źrenic,
- brwi,
- nosa,
- ust,
- okularów,
- oczu/nosa/uszu i innych ważnych cech zwierząt.

Ważne rozróżnienie:

- manualna ochrona użytkownika = HARD LOCK,
- automatyczna ochrona semantyczna = SOFT / STRUCTURE-PRESERVING PROTECTION.

Pole należące do automatycznie chronionego detalu nadal MUSI móc zostać uproszczone lub scalone, jeżeli jest:
- zbyt małe fizycznie,
- niedostępne dla zadanego pędzla,
- ma cienki ogon,
- ma wąskie przewężenie,
- nie mieści czytelnego numeru,
- jest niepotrzebnym mikropolem wynikającym z tonalnego cieniowania.

Uproszczenie ma zachować istnienie i rozpoznawalny charakter detalu, ale nie ma obowiązku zachowania każdego jego pola ani każdego minimalnego odcienia.

Przykład:

`chroń oko` NIE oznacza `chroń każdy piksel i każde pole oka`.

Oznacza:

`zachowaj oko, jego istotne części i charakterystyczne granice, ale doprowadź wewnętrzne pola do postaci realnie malowalnej`.

W szczególności obecne zachowanie związane z `priority >= 7` nie może pozostać praktycznie bezwarunkowym hard lockiem dla całego procesu redukcji.

Geometry-aware reducer i semantic simplification powinny zostać zaprojektowane razem.

Production-ready eksport nie powinien zawierać pola "do poprawy" WYŁĄCZNIE dlatego, że automatyczna ochrona semantyczna zablokowała wszystkie bezpieczne scalenia.

Jeżeli istnieje bezpieczny merge wewnątrz tej samej struktury semantycznej, algorytm ma go znaleźć i wykorzystać.

Jeżeli bez dalszej utraty istotnego detalu nie da się osiągnąć pełnej malowalności, wynik ma zostać jawnie zgłoszony jako konflikt, a nie ukrywany przez zmniejszanie numerów lub wyłączanie kontroli jakości.

Wymagane testy przed uznaniem tego etapu za zakończony:

1. źrenica / tęczówka / białko oka pozostają rozpoznawalnymi strukturami po uproszczeniu,
2. niemalowalne mikropola wewnątrz chronionej cechy mogą zostać scalone,
3. cienki ogon wewnątrz automatycznie chronionego obszaru może zostać poprawiony,
4. ważna zewnętrzna granica cechy pozostaje zachowana,
5. ręcznie chronione piksele nadal pozostają nienaruszalne,
6. kolejne semantic merges nie powodują kumulacyjnego dryfu koloru,
7. automatyczna ochrona sama w sobie nie pozostawia pola wymagającego naprawy, jeśli istnieje bezpieczne uproszczenie.

Kolejność obecnego etapu:

geometry-aware reducer
→ soft semantic protection
→ stabilne/aktualne metryki po merge
→ shared contour smoothing
→ pełny benchmark produkcyjny
→ tuning parametrów.

Dopiero po wykonaniu tych punktów `paintability-budget` może zostać uznany za zakończony.

Testy ostatniego kodu:29/29 unit, build, browser.cjs, production-browser.cjs, exports.cjs — przeszły. `semantics.cjs` także przeszedł po poprawce otwierania zaawansowanych ustawień w teście; jest to smoke test detektorów, nie test gotowości szablonu. Portrety miały149/109 brakujących numerów, kot19; detektor dla dogs-05 zgłosił bear i brak pewnych oczu. To otwarte problemy, nie zaliczona jakość semantyczna.

Benchmark: `node benchmark/paintability.cjs`,20/20, `benchmark/PAINTABILITY.md` i `paintability-smoke.json`. Dwa publiczne obrazy resamplowane do siatek, bez detektorów i napraw numerów. Budżet1200: średnio1034,5 pól przy1024 i1086 przy2000; odpowiednie bazy5118,5/24665,5. ΔE wzrosło10,132→10,950 oraz9,317→10,872. Dostępność pędzla2000 poprawiła się37,26%→10,24% niedostępnej powierzchni;1024 nie ma wiarygodnej oceny pędzla1mm. Nadal brak gwarancji jakości oczu i numerów. Obrazy lokalnie w `benchmark/outputs/paintability/`; można je odtworzyć z publicznych danych repo. Prywatne zdjęcia nie są publikowane.

Ostatni odczyt limitu tygodniowego podczas tej iteracji:95% zużycia. Zgodnie z priorytetem użytkownika zakończono stabilny etap zamiast zaczynać ryzykowny duży refaktor. Poniższe sekcje zachowują historię checkpointów; niniejsza sekcja ma pierwszeństwo przy sprzeczności.

Repozytorium: `Pajfu/MalowaniePoNumerachCodex`. **Kontynuuj na gałęzi `paintability-budget`**, utworzonej z aktualnego `origin/production-readable-fields`. Nie rozpoczynaj od starego `main`. Bieżący kod i gotowy HTML są na GitHub; konto Codex nie jest częścią projektu i nie jest wymagane do uruchomienia programu.

## Bieżący checkpoint: Paintability Budget

Baza zweryfikowana przez `git fetch origin --prune` 2026-10-06: `production-readable-fields`, HEAD `55620b8d35e775e2b42f2a2bc4daca37af7a4439`. Nowa gałąź: `paintability-budget`. Ten pierwszy checkpoint zachowuje również przetestowane, wcześniej niezatwierdzone poprawki granic semantycznych i raport czytelności. Aktualny SHA checkpointu odczytaj przez `git rev-parse HEAD`; powyższy SHA jest niezmiennym punktem porównawczym, nie SHA dokumentacji.

Cel: obraz atrakcyjny i wygodny do ręcznego malowania. Kryterium najlepszego miejsca na pędzel nie opisuje cienkich ogonów. Profile pikselowe 1024/16 i 2000/13 wymagają zastąpienia fizycznymi parametrami; limit 100000 nie kontroluje trudności. Ochrona ręczna twarda, semantyczna chroni strukturę, dopuszczając podobne odcienie wewnątrz niej. Nie zmieniać main, nie usuwać dawnych gałęzi, nie publikować prywatnych zdjęć.

Plan etapów (każdy: test, aktualizacja tego dokumentu, commit i push):
1. Fizyczne minAreaMm2 oraz budżet zależny od cm², jawne wymuszenie 800/1200/1600; kompatybilność dawnych projektów.
2. Dostępność pędzla per pole, powierzchnie mm², zwartość, cienkie fragmenty; test prostokąta z ogonem.
3. Koszt scalania uwzględniający geometrię, kontakt i kolor; raport przekroczenia budżetu z ochroną manualną i semantyczną.
4. Dalsze bezpieczne upraszczanie cieni wewnątrz ważnych struktur.
5. Wygładzanie wspólnych granic w mm, ochrona narożników i topologii, metryki odchylenia i krótkich segmentów.
6. Benchmark bazowego SHA vs 800/1200/1600/auto przy 1024/2000; ΔE, rozkład powierzchni, trudne pola, numery, dostępność pędzla, konflikty, kontury i obrazy. Bez wyjątków dla konkretnych zdjęć.

Obszary zmian: core.js, pipeline.js, export/vector.js i render.js, app/setup.js/project.js/recommendation.js/controls.js, template.html, tests i benchmark. Zachować paletę Picarta, LAB, detektory, stabilne numery, projekty, edycję i eksporty. HTML generować wyłącznie buildem.

Stan przed nową implementacją: 24 testy jednostkowe przeszły; browser.cjs, production-browser.cjs i exports.cjs przeszły w poprzednim etapie. Raport readability-summary.json: 8 prób portretów, 0 utraconych granic semantycznych; spadek problematycznych pól o 85,37% (45×55) i 81,38% (45×65), ale wszystkie 8 nadal blokują eksport. To NIE jest benchmark nowego budżetu ani dowód gotowości produkcyjnej. Nowy budżet i smoothing jeszcze niewdrożone.

Następny krok: analiza aktualnych reduce/quality/geometry i połączeń UI; potwierdzenie historycznego picarta-matched-fields.json, następnie fizyczne parametry i testy. Użycie tygodniowe na starcie: 90%; nie zaczynać dużego refaktoru bez wysłanego poprzedniego etapu.

## Uruchomienie na drugim koncie

Na tym samym komputerze użyj istniejącego folderu `repo` i otwórz `malowanie-po-numerach.html`. Odśwież kartę po aktualizacji. Zmiana konta Codex nie wymaga przenoszenia repozytorium. Uprawnienia GitHub pozostają bez zmian; właściciel sam zaloguje konto lub nada dostęp.

Na innym komputerze, po autoryzacji GitHub:

```sh
git clone --branch paintability-budget https://github.com/Pajfu/MalowaniePoNumerachCodex.git
cd MalowaniePoNumerachCodex
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

Wymagane narzędzia do rozwoju: Node.js 24, pnpm 11. Gotowy HTML uruchamia się bez tych narzędzi. Detekcja pobiera modele z sieci. Testy przeglądarki domyślnie używają Edge; dla Chromium ustaw `PBN_BROWSER=chromium` i zainstaluj przeglądarkę poleceniem `pnpm exec playwright install chromium`. Nie dodawaj tokenów, haseł ani plików konta Codex do repozytorium.

```sh
node tests/browser.cjs
node tests/production-browser.cjs
node tests/exports.cjs
```

## Wiążące wymagania użytkownika

- Najczęstsze płótna: **45×55 i 45×65 cm**.
- Każde pole wydruku ma zmieścić czytelny numer wewnątrz, z marginesem. **Bez krzyżyków, atlasu i odnośników.**
- Źrenice, tęczówki, białka oczu, brwi i inne ważne cechy nie mogą być usuwane w celu zmieszczenia numeru.
- Możliwie mała zmiana wyglądu. Gdy ograniczenia kolidują, wynik jest roboczy i eksport pozostaje zablokowany; nie obchodź blokady ani nie pomniejszaj numerów do nieczytelności.
- Paleta Picarta: 117 unikalnych RGB. Referencja pracuje w RGB, limit 30 kolorów, 1024/16 (czasem 14) lub 2000/13, najmniejsze pola najpierw, limit 100 000. Nasz dobór farb pozostaje w LAB.

## Co wdrożono

Po segmentacji uruchamia się `prepareProduction` w `src/export/vector.js`. Mierzy numery, buduje geometrię, scala nieczytelne zwykłe pola z kolorystycznie odpowiednimi sąsiadami i ponawia kontrolę. Limit: 24 przebiegi, łączny budżet przemalowania 8% pikseli na wywołanie (liczony konserwatywnie z powtórzeniami). Minimum czcionki jest regulowane: domyślnie 4,5 pt, dolna granica 4 pt; potrzebna próba fizycznego wydruku. Duże pola mają większe numery. Wąskie pola mogą dostać numer obrócony o 90°. Nowe projekty dostają jednocyfrowe numery farb najbardziej potrzebujących krótkich etykiet; zapisane numery pozostają stabilne.

Priorytety 7–15 oznaczają twardo chronione cechy. Wstępna redukcja ich nie scala. Podczas dopasowania etykiet można połączyć podobne odcienie **wyłącznie wewnątrz tej samej klasy semantycznej**, z limitem ΔE76 24. Nie wolno usuwać widocznej granicy między różnymi klasami ani zmieniać ręcznie chronionych pól. Nie jest to gwarancja poprawności detektora: maski nadal wymagają oceny obrazów.

SVG, PNG i druk A4/A3 mają blokadę jakości. Projekty `.pbn` i raporty można zapisać także przy problemach. Edytor podświetla problematyczne pola i ma lokalny inspektor powiększenia; inspektor nie jest eksportowany. Przycisk „Dopasuj pola do numerów” działa po zmianie ustawień i ma undo. Szybki CLI ma ostrożny pomiar tekstu; `browser-cli` używa rzeczywistych metryk przeglądarki.

## Stan jakości — NIE traktuj jako ukończonej wersji produkcyjnej

Nowy mechanizm znacznie zmniejsza liczbę problematycznych pól, ale trudne portrety nadal mogą mieć dziesiątki lub setki chronionych pól bez mieszczącego się numeru. Ich eksport jest celowo blokowany. Nie uznawaj samego działania blokady za rozwiązanie problemu. Historyczna przewaga błędu koloru z innych ustawień nie dowodzi gotowości tego etapu.

Następny priorytet to dalsza poprawa segmentacji wnętrza oczu i ust: ograniczyć fragmentację cieniowania bez zacierania źrenic, tęczówek, białek, refleksów i brwi. Potrzebna jest ocena masek detektora, rzeczywista próba drukarska 4–6 pt i precyzyjniejsza kontrola najmniejszych detali. Nie zwiększaj rozmiaru oczu ani nie usuwaj refleksów automatycznie tylko po to, aby test wykazał zero braków.

## Dane i odtwarzanie

40 publicznych zdjęć, licencje, paleta, kod, testy i dokumentacja są w repozytorium. Prywatne zdjęcia użytkownika nie są publikowane: pozostają w folderze `DodatkoweReferencje` **obok folderu `repo`**. Na tym samym komputerze są nadal dostępne. Na innym trzeba skopiować ten folder oraz własne projekty `.pbn`; samo sklonowanie GitHuba nie przenosi danych prywatnych ani stanu przeglądarki.

Nowa baza ma 18 wejść i 17 wyników. Brak pary dla `1.jpg`; para 19 ma inne proporcje. Nie traktuj gotowych wyników jako wyrównanej pikselowo prawdy wzorcowej.

```sh
node benchmark/import-pairs.cjs
node benchmark/readability-browser.cjs
```

Druga komenda sprawdza cztery portrety na obu rozmiarach płótna. Prywatny raport: `benchmark/local-readability.json`; obrazy przed/po: `benchmark/outputs/readability/`. Test sprawdza zachowanie widocznych granic semantycznych. Łączenie cieniowania może zmienić kolor wewnętrznych pikseli ważnego detalu; nie myl tego ze zmianą jego zewnętrznej granicy. Zbiorcze wyniki bieżącego etapu: `benchmark/READABILITY.md`.

## Mapa kodu

- `src/engine/core.js`: kolory, pola, redukcja, geometria, pozycjonowanie numerów, `mergeUnreadable`.
- `src/engine/pipeline.js`, `src/detection/`: wejście i detekcja semantyczna.
- `src/export/vector.js`: przeliczenie wyniku, dopasowanie pól, bramka eksportu, PNG/SVG.
- `src/app/project.js`: zapis, historia, inspektor, druk.
- `src/template.html`: interfejs. Po zmianach źródeł uruchom `pnpm build`; nie edytuj wygenerowanego HTML ręcznie.
- `IMPLEMENTATION-STATUS.md`: historyczny zakres audytu i otwarte ograniczenia. Bieżące wymagania z tego dokumentu zastępują dawny pomysł atlasu.

Przed końcem kolejnej sesji: testy, `git status`, commit i push na tę gałąź. Nie cofaj zmian użytkownika. Nie twórz nowego prywatnego repozytorium ani nie zmieniaj uprawnień bez jego zlecenia.

## Etap 1 — fizyczny rdzeń (po checkpointcie 83cea2d)

Wdrożono `PBN.physicalBudget(W,H,opts)`: minAreaMm2 przeliczane przez rzeczywiste px/cm, fieldsPerDm2 (domyślnie próbne 41), jawne maxFacets ma pierwszeństwo. `reduce` respektuje powierzchnię i budżet; `process.stats.paintabilityBudget` raportuje rzeczywistą liczbę po korekcie kolorów i przekroczenie. Dotychczasowe przepisy bez nowych parametrów zachowują zachowanie. Nie podłączono jeszcze nowego trybu do UI. Nie jest to jeszcze koszt scalania oparty na dostępności całego pola.

Zweryfikowano: 16*(650/1024)^2 = 6,446838 mm², 13*(650/2000)^2 = 1,373125 mm²; równoważny próg 2000 wynosi 61,035156 px. Historyczne 80 rekordów matched-fields: reference 105,7625 pól / ΔE11,424761, V2 100,95 / ΔE10,402667. Nie przenosimy tych liczb pól na produkcję.

Testy: `node --test tests/*.test.cjs` 27/27; `node scripts/build.cjs` OK. Nowe testy sprawdzają fizyczną równoważność, przeskalowane mikrowyspy, osiąganie budżetu i ochronę ręczną/źrenicy. Kolejny krok: dostępność pędzla per pole i cienki ogon, potem podłączenie trybu do interfejsu. Smoothing i pełny benchmark jeszcze niewykonane.

## Etap 2 — metryki całego pola (po 6d64bf8)

`PBN.quality(a,labels,px,brushMm,options)` zwraca teraz `fields`: dostępność pędzla per pole, niedostępna powierzchnia mm², pole/bbox/obwód, zwartość, stosunek obwodu do powierzchni, znaczenie semantyczne, brak etykiety, koszt geometrii. Zbiorczo min/P10/P25/mediana, liczby poniżej progów i trudne pola. Rozwinięto istniejące przybliżenie otwarcia pędzlem (chamfer), bez deklaracji dokładnej klasyfikacji ogon/szyjka. Gdy pędzel ma mniej niż 2 px, dostępność jest null, nie zerowa. Domyślny próg trudnego pola 15% jest eksperymentalny.

29/29 testów jednostkowych + build OK. Nowy test porównuje prostokąt z cienkim ogonem ze zwartym polem o identycznej powierzchni; wykazuje różnicę mimo dużego promienia wpisanego. Metryki są w raportach quality, ale nowy koszt NIE steruje jeszcze reducerem. Następny krok: podłączyć fizyczny profil UI, jawnie pokazać próbną naturę ustawień i zachować odtwarzanie dawnych projektów. Pełne benchmarki, tuning kosztu i smoothing nadal otwarte.

## Etap 3 — opcjonalny tryb UI (po 2da15ff)

Dodano `paintability-mode=physical` w ustawieniach zaawansowanych; dotychczasowy legacy pozostaje domyślny do oceny benchmarku. Kontrolki min-area-mm2=6.45, fields-per-dm2=41, max-facets=0 oznacza auto; można wymusić 800/1200/1600. Przełączanie rozdzielczości nie resetuje budżetu fizycznego. Snapshoty, klucz rekomendacji i stare projekty obsługują nowy tryb; CLI przyjmuje minAreaMm2/fieldsPerDm2. Parametry są próbne.

W trybie fizycznym prepareProduction i bramka eksportu obejmują także pola poniżej minimum oraz ponad 15% znanej niedostępnej powierzchni. Brak wiarygodnego próbkowania pędzla pozostaje null z ostrzeżeniem, NIE jest uznawany za zerową niedostępność. To ważne przy 1mm i1024: raster jest za rzadki na ocenę. Raport quality.paintabilityBudget odzwierciedla wynik po naprawach i edycji. Liczba statystyczna rdzenia pozostaje historycznym stanem przed naprawą etykiet.

Walidacja: 29/29 unit; build; browser.cjs; production-browser.cjs (także nowy tryb, 1024/2000, zapis projektu i powrót starego projektu do legacy); exports.cjs — wszystkie przeszły. Pierwsza próba nowego testu zatrzymała się na zwiniętej sekcji ustawień; poprawiono test tak, by ją otwierał, i ponowiono pomyślnie.

Najbliższy krok: ograniczony benchmark rdzenia benchmark/paintability.cjs (publiczne obrazy; aktualny skrypt jeszcze bez pełnej oceny semantycznej), potem koszt scalania i smoothing. Nie twierdzić, że pełny plan został zrealizowany.
