# Audyt architektury PBN — 2026-10-08

Status: audyt kodu i pierwsze reprodukcje; **nie zamknięto walidacji produkcyjnej**.
Nowszy etap po686df5f: `REGION-CONSOLIDATION.md` opisuje wdrożony source evidence, wspólny evaluator micro/local oraz konsolidację przed final repair. K/L/O zostały częściowo zaadresowane; legacy reducer/refine i confidence nadal otwarte. Nie interpretować poniższych historycznych opisów jako aktualnego braku jakiegokolwiek source-edge cost.
Aktualizacja po 0995046: E/W naprawione dla bazowego reducera (aktualny ownership, bbox, graph; radius invalidated i mierzony przed użyciem). N otrzymał initial-only propozycję z weryfikacją faktycznych cyfr i bramką braku regresji. Szczegóły i ograniczenia: `REGION-STATE.md`. Poniższe opisy przyczyn i liczb odnoszą się do wersji audytowanej; nie usuwać ich jako dokumentacji reprodukcji.
Podstawa: HEAD d05e0eaf18017fc802842bb212d37c216fcf763e oraz zachowane lokalne zmiany. Nie są to identyczne silniki. Bieżący badany build: `24061c9b79079c656a78c9aadf853d8d91eb413faafbe272fc0c83ca03dd733a`. Historyczny build: `105e0a687f279c1c4c69affec720fd8176220846267787a28d138ebe0decbcb9`.

## Najważniejszy wynik

Nie należy scalać wszystkich pól oznaczonych jako bez numeru. Rozszerzone wyszukiwanie znalazło miejsce dla 96 z 306 numerów w historycznym przebiegu zdjęcia użytkownika, bez zmiany obrazu, fontu 4.5 pt ani marginesu 0.15 mm. 95 mieści się w orientacji 0/90°, jeden pod innym kątem. To 31.4% potwierdzonych pominięć tego wyszukiwania, a nie dowód, że pozostałe 210 jest niemożliwe do opisania.

**Nie jest to jeszcze dokładna reprodukcja zrzutu:** zrzut ma 1904 pola / 306 braków / 83.9%; historyczny test ma 1830 / 306 / 83.28%. Ustawienia odczytane ze zrzutu: 65×65 cm, 26 kolorów, szczegółowość 4, Picarta Standard, Auto. Seed testu 42; seed i pełny zapis projektu ze zrzutu nie są znane. Identyczne 306 nie potwierdza identyczności map.

Próba zmiany numeracji według zysku dla jednej cyfry dała **307**, więc nie należy jej wdrażać bez porównania z dotychczasową numeracją. Na aktualnym baseline tego zdjęcia daje 592→537, co pokazuje zależność od segmentacji. Zysk numeracji i wyszukiwania nie jest addytywny.

## Pipeline i granice dowodów

Wejście → kadr/skalowanie/preprocessing → detekcja i pri → ważona paleta → niezależny assignment LAB → connected components → bazowy reducer → refineFieldColors → semanticNoiseCleanup → microfieldCleanup → rf (numery, geometria, etykiety, QA) → obowiązkowe domknięcie mikropól → lokalny repair z ponownym QA → eksport SVG.

Lokalna wersja już usuwa rekurencyjny legacy baseline z produkcji i rozróżnia blockers/warnings. Nadal nie ma jednego pełnego celu dla wszystkich zmian regionów. `evaluateMerge` jest wspólnym warunkiem dopuszczalności, nie kompletnym region objective.

Reprodukcje: `design-audit-synthetic.cjs`, `design-audit-browser.cjs`, `design-audit-probes.js`. Surowe wyniki są w ignorowanym `outputs/design-audit` i `outputs/design-audit-old-user`. Nie publikujemy zdjęć ani lokalnych ścieżek. Poniżej agregaty, nie ocena rozpoznawalności twarzy. Source-edge recall to proxy: zachowanie granicy sąsiednich pikseli przygotowanego LAB o ΔE≥10; nie walidowany perceptual score. Semantic weighted ΔE używa wagi 4 dla pri≥3, nie ocenia zachowania źrenicy jako cechy.

## Pomiar etapów — aktualny build, zdjęcie użytkownika

To baseline **przed production repair**, nie finalne wyniki do porównania z historycznym final.

| Etap | Pola | Singletons | Hard <2.75 mm² lub 1 px | Braki numerów | ΔE źródła | Edge recall |
|---|---:|---:|---:|---:|---:|---:|
| quantize | 52225 | 31150 | 45945 | 49830 | 7.961 | .936 |
| reduce | 3495 | 0 | 0 | 795 | 8.229 | .580 |
| refine | 3335 | 0 | 0 | 727 | 8.225 | .578 |
| semantic noise | 3276 | 0 | 0 | 679 | 8.227 | .576 |
| microfield cleanup | 3175 | 0 | 0 | 592 | 8.233 | .571 |

Mikrofragmentacja występuje już przed reducerem. Nie można wyliczyć procentowego pochodzenia finalnych braków przez dzielenie liczników — regiony zmieniają tożsamość, potrzebny tracking lineage. Po cleanupie nie ma hard microfields, a nadal jest 592 braków: zwiększanie samego minimum area nie diagnozuje przyczyny.

Kontrola stripów przed tym samym reducerem: 0/1/2 przebiegi → 3495/3229/3197 pól, 795/580/570 braków. Dwa przebiegi zmniejszają braki o 28.3% w tym porównaniu, ale nie dowodzą 28.3% całej historycznej regresji. Dla kota: 2043/2006/1943 braków (zysk 4.9%), więc efekt silnie zależy od zdjęcia.

Wyłączenie semantic locks tylko w refine: zdjęcie użytkownika 727→716 braków i 3335→3306 pól; kot 1928→1659 i 4952→4364. W obu przypadkach trzeba jeszcze obejrzeć zachowanie ważnych struktur. Brak blokady nie jest sam w sobie dowodem lepszego obrazu.

Paleta bez semantyki dla zdjęcia użytkownika: quantize 63367 pól vs 52225 z semantyką, ΔE 7.911 vs 7.961, rezerwacje aktualne 5. Nie potwierdza tezy, że semantyka zawsze zwiększa fragmentację. Test late-only nie jest jeszcze pełnym A/B: pomija refine/noise i wymaga dopasowania tych etapów oraz numeracji.

Szerszy label search na aktualnych baseline: zdjęcie użytkownika 592→553; portret 1401→1255; kot 1828→1606. Nie zmienia pikseli. Reszta oznacza search exhausted, nie udowodnioną niemożliwość. Pole oznaczone jako semantic w części szczegółowych rekordów wymaga weryfikacji względem pri (nie traktować tego booleana jako danych detektora).

Historyczny final zdjęcia użytkownika: singletons 0, hard 0, <1/<2/<3/<6.45 mm²: 0/0/28/153; unresolved 306; warning brush inaccessible 744, thin tails 525; ΔE 8.380, semantic ΔE 8.644; label margin min/p10/mean 0.0078/0.3203/0.9188 mm; stop `roundLimit`. Margines dotyczy tylko znalezionych etykiet. Nie spełnia kryteriów produkcyjnych.

## Rejestr ustaleń

Każdy wpis podaje status, priorytet, miejsce, reprodukcję/miarę, naprawę, test i zależności. CONFIRMED oznacza potwierdzony mechanizm, nie automatycznie potwierdzoną wielkość szkody wizualnej.

### A — CONFIRMED / P1: niezależna kwantyzacja
`src/engine/core.js::quantize`: każdy piksel wybiera najbliższe LAB bez kosztu sąsiedztwa. Szachownica 20×20 tworzy 400 singletonów; realny pomiar wyżej. Dla PBN zgodność kilku pikseli nie uzasadnia osobnego pola. Naprawa: najpierw label-aware region consolidation, dopiero potem kontrolowane spatial assignment. Test: szum przy stałej ważnej krawędzi; liczba mikropól, ΔE, zachowanie granicy. Zależności M/O/L.

### B — CONFIRMED mechanizm, SUSPECTED szkodliwość / P1
`core::quantize`: wagi 8/5 i rezerwacje grupowane po kodzie pri, nie instancji cechy. Różnica palet oraz liczników powyżej; brak dowodu, że usunięcie mechanizmu pomaga ogólnie. Naprawa: confidence-aware ograniczony wpływ cechy i pełne A/B bez/late/current z tą samą resztą pipeline. Test: fałszywa mała detekcja nie przestawia globalnie palety. Zależności Q, provenance U.

### C — CONFIRMED / P1: area-only Picarta
`core::reduce`: pixelMode omija radius i nie zna realnego glyph fit. Repro 1×20 przy minFacet16 przechodzi kryterium area; 592 braki przy zerze hard microfields potwierdzają niewystarczalność area. Naprawa: wspólny koszt labelability i geometrii, nie binarny próg szerokości pędzla. Test: nitka oraz zwarty detal o tej samej powierzchni. Zależności M/H/L.

### D — częściowo usunięte lokalnie / P1
`core::reduce`: stare bezwarunkowe priority≥7 zastąpiono zachowaniem cechy; nie wolno przypisywać starego zachowania całemu aktualnemu silnikowi. W refine/noise i historycznych pomocnikach nadal są różne ograniczenia. Testy singletonów automatic pri 7/8/12/15 istnieją. Naprawa: jedna miękka semantyka oparta na cechach, manual hard. Zależności H/Q/G.

### E — CONFIRMED / P1: stale geometry
`core::reduce/absorb`: radius=max(starych promieni) nie mierzy union. Syntetyczny union połówek 20×20: przechowywany radius 4.5, prawdziwy 9.5. Dalsze decyzje mogą nadmiernie scalać. Naprawa: aktualizować geometrię lokalną albo nie używać starego promienia jako wyniku pomiaru. Test: union z rosnącą szerokością. Zależności H; repro w synthetic runnerze.

### F — CONFIRMED mechanizm / P1
`core::process`: domyślnie zero cleanStrips dla minFacetPixels. Ablacja 0/1/2 powyżej. Naprawa nie oznacza przywrócenia ślepych dwóch przebiegów: preferować koszt granicy i regiony. Test 3 przebiegów oraz historycznych 9edc95f/4eed865 pozostaje do wykonania przed procentowym przypisaniem regresji. Zależności O/L.

### G — CONFIRMED / P1
`core::refineFieldColors`: skip pri≥3 i ograniczenia semantic neighbor utrwalają niektóre podziały. Zmierzony efekt 11 braków u użytkownika, 269 u kota. Naprawa: feature-level koszt, nie skip każdego regionu. Test: dwie tonalne wyspy wewnątrz jednej cechy oraz rozdzielenie tęczówki od białka. Zależności H/Q. Możliwe rozszczepienie po sekwencyjnym recolor na starym grafie: SUSPECTED, potrzebny osobny repro.

### H — CONFIRMED / P1
`core` reduce/microfield/reduceGeometry/mergeUnreadable i `paintability` repair/grow mają różne cele. Wspólny evaluateMerge nie zawiera jeszcze pełnego source fidelity/source edge/feature loss. Naprawa: evaluateRegionChange zwracający blockers, warnings, zmianę kosztu i dowody; wszyscy produkcyjni mutatorzy korzystają z tego kontraktu. Test: ten sam union oceniony w każdym wejściu ma tę samą dopuszczalność. Zależności M/O/Q.

### I — NOT A PROBLEM w lokalnej ścieżce / P2
`src/export/vector.js::prepareProduction`, `scripts/cli.cjs`: lokalna wersja usunęła sekwencję legacy→physical. Historyczne d05 nadal ją ma. Zachować test parity UI/CLI/worker; nie usuwać historycznych helperów bez analizy wywołań. Miara: liczba wywołań legacy w produkcyjnym przebiegu = 0. Zależności H.

### J — częściowo naprawione / P1
`paintability::blockingReasons/evaluateLocalMerge`: lokalnie warnings nie są już automatycznie blockerami. Nie należy odrzucać poprawnego numeru tylko przez thin tail. Pełny union po batchu ponownie walidowany. Test: usunięcie unresolved z zachowaniem ostrzeżenia oraz przypadek nowego blockera. Remaining risk: przybliżony fast path unionQuality, patrz X. Zależności H/M.

### K/L — CONFIRMED / P1: zbyt późna konsolidacja
`core::process`, `paintability::repairBatch`: głównie area-first, później whole-field repaint. Baseline 3175/592 dowodzi skali pracy przeniesionej na repair. Naprawa: po connected components wspólny graph agglomeration uwzględniający realny numer, source edge i przyrost błędu. Test: niskokontrastowa fragmentacja bez kasowania silnej granicy; zmniejszenie repair candidates, nie zadanej liczby pól. Zależności M/N/H/O/Q.

### M — CONFIRMED / P1: false unresolved
`core::labels`: 24 punkty, 0/90°, ograniczony filtr D; lokalnie dodane półpikselowe próby. Konkretny wynik 96/306 wyżej. Naprawa: szerszy fallback po niepowodzeniu, dokładna kontrola tego samego poligonu, sensowne orientacje. Nigdy nie obniżać fontu ani marginesu. Test: wąski poziomy/pionowy/ukośny region, dziura w poligonie, manual override, zero zmienionych pikseli. Zależności poprawnego SVG i pomiaru glyphów. Każdy wynik poza 0/90 musi mieć poprawny fit-margin w obróconym układzie.

### N — CONFIRMED / P1
`vector::rf`: długość numeru wpływa na fit, stara heurystyka nie mierzy realnego zysku. Prosty ranking daje regresję 306→307, więc nie wdrożono. Naprawa: initial assignment porównywany z istniejącym i przyjmowany tylko bez regresji; istniejące projekty zachowują numery. Test: rzeczywiste cyfry, stabilny reload, brak zmian kolorów. Zależności M i projektowy kontrakt numeracji.

### O — CONFIRMED / P1
`paintability::evaluateLocalMerge`, `core::microfieldCleanup`: palette/originalCM cost nie jest krawędzią źródłowego zdjęcia. Brak source LAB w wyniku po process. Repro: te same etykiety palety przy różnej sile krawędzi źródła dostają tę samą ocenę. Naprawa: zagregowany boundary evidence i błąd względem źródła w region graph. Test identycznych map z różnymi gradientami. Zależności H, przygotowany raster/provenance.

### P — SUSPECTED kierunek, nie potwierdzona naprawa / P2
Spatial regularization może pomóc, lecz może również usuwać cienkie ważne cechy. Eksperyment Potts/edge-aware dopiero po L, z niezmienną paletą. Test mierzy ΔE/edge recall/rozpoznawalność, nie tylko field count. Brak uzasadnienia dla wdrożenia teraz.

### Q — CONFIRMED / P1
`src/app` budowa mapy pri, `core::featureInstances`: kod klasy nie przenosi per-pixel confidence do kosztów; connected family nie jest wiarygodną instancją anatomiczną. Repro jednakowej maski przy confidence .55/.98 daje identyczną politykę core. Naprawa: osobne importance/confidence/instance; manual oddzielnie. Test fałszywej małej detekcji i wielu twarzy. Nie wymaga nowego modelu. Zależności H/B.

### R — NOT A PROBLEM jako twierdzenie o przełączniku QA / P2
`pipeline::wk` rozróżnia production-profile physical (preprocessing blur) od paintability-mode physical (QA). `ai::crKey` zawiera production-profile: podejrzenie pominięcia profilu w frame cache nie potwierdziło się. Test: hash rastra identyczny po zmianie samego QA, odmienny po celowym preprocessing. Nazewnictwo może mylić, redesign poza zakresem.

### S — CONFIRMED historycznie, częściowo usunięte / P1
`prepareProduction/repairBatch/grow/repairTip`: historyczny przypadek kończy `roundLimit`. Lokalnie production ma convergence i emergency512, grow15 oraz experimental tip24 nadal ograniczone. Naprawa: jawne stopReason i licznik rozważonych kandydatów, rozróżnienie exhaustion od cap. Test poprawy przekraczającej dawny limit. Zależności H; nie zwiększać limitów bez dowodu potrzeby.

### T — CONFIRMED rozbieżność, SUSPECTED zły ranking / P2
`src/app/recommendation.js`: build px6 i metryki wstępne nie stanowią finalnego production repair 1024/2000. Zrzut rekomenduje 26/4, lecz final ma 306 braków; to nie wystarcza do udowodnienia braku korelacji. Naprawa: ranking walidować na finalnym pipeline shortlisty; nie deklarować optimum. Test korelacji na 5–10 obrazach pozostaje otwarty. Zależności L/U.

### U — CONFIRMED częściowo / P1
Część browser runnerów używa sourceHash dla HTML; `benchmark/run.cjs` ma osobny image hash, więc problem nie dotyczy wszystkich narzędzi. Nowy runner zapisuje build/input/settings/probe hash, HEAD, dirty, seed, resolution i profile. Nadal potrzebuje hash przygotowanego rastra/maski oraz jawnej tożsamości historycznego builda (HEAD workspace nie identyfikuje snapshotu). Test mismatch każdego klucza unieważnia cache. Zależności wszystkich porównań.

### V — workflow / P2
Mały test syntetyczny + metryki po zmianie, galeria dopiero na dużym checkpointcie. Stare raporty z innym buildHash nie dowodzą jakości bieżącej wersji. Test procesowy: tabela wyniku wskazuje dokładny build/input/settings. Nie generować ponownie pełnej galerii podczas diagnozy.

### W — CONFIRMED / P1: stale facet ownership
`core::reduce/absorb`: cm zmienia kolor, a.id pozostaje sprzed absorpcji. Synthetic union 20×20 ma 200 pikseli wskazujących nieaktywne source id. Nowe preservesFeature czyta ten graf: decyzje po kolejnych merge mogą dotyczyć starego ownership. Naprawa: wspólna aktualizacja membership, geometry i feature aggregates po union. Test zgodności id/pixels/active nodes po każdej absorpcji. Zależności E/H.

### X — SUSPECTED / P1: przybliżony brush union
`paintability::unionQuality`: fast path dla dużego recipienta kopiuje część QA, która nie jest pełnym pomiarem union. Final validateBatch łagodzi ryzyko akceptacji, ale błędna ocena może odrzucić dobry merge. Naprawa: jawna estimate vs exact oraz dokładny pomiar przed ostatecznym odrzuceniem najlepszego kandydata. Test porównania fast path i pełnego QA. Zależności H/J.

### Y — CONFIRMED / P1: semantyczne raporty sprzed zmian
Wynik build zawiera semantic warnings/feature state sprzed późniejszego production repair. Nie dowodzi zachowania cech po repaint. Naprawa: ponowna ocena feature-level po finale i porównania wizualne. Test celowej utraty cechy musi zmienić finalny raport. Zależności Q/H; ΔE nie zastępuje tej kontroli.

### Z — SUSPECTED / P2: renderowanie i metryki czcionki
Browser mierzy rzeczywisty canvas sans-serif, CLI używa przybliżenia; SVG odbiorcy może mieć inny font/baseline. Brak dowodu na konkretny overflow aktualnego SVG. Naprawa: zgodny pomiar i kontrolny render eksportu, bez ukrywania błędu zmniejszaniem fontu. Test eksportu cyfr z diakrytykami niepotrzebny — testować wszystkie realne numery, orientacje i otwory. Zależności M.

## Zależności i plan napraw

1. U: utrwalić porównywalność i ograniczenia obecnych wyników. M: poprawić samo wyszukiwanie bez mutacji obrazu. N: tylko initial numeracja z bramką braku regresji.
2. E/W/H/O: spójny region graph, aktualne agregaty, wspólny evaluateRegionChange z source fidelity/edge i rozdzieleniem blockers/warnings.
3. L/C/K: early label-aware consolidation, potem final repair używający tego samego celu.
4. Q/B/D/G/Y: soft confidence-aware feature semantics, aktualna ocena cech; manual pozostaje hard.
5. I/J/S/X: jedna produkcyjna polityka i jawny stop. T kalibracja rekomendacji dopiero na ustabilizowanym wyniku. P tylko jeśli pozostaje uzasadniona fragmentacja.

Żadnego zwiększania progów/budżetów jako zamiennika diagnozy. Brak dowodu P0 (np. utraty danych) w obecnym audycie; większość potwierdzonych usterek to P1 jakości generatora. Lokalnych zmian sprzed audytu nie uznaje się automatycznie za zaakceptowane.

## Otwarte pomiary — nie udawać kompletności

### Wdrożony pierwszy krok Phase1

Rozszerzony fallback label search (128 rozproszonych centrów, orientacja głównej osi i kąty kontrolne) działa dopiero po niepowodzeniu starego wyszukiwania. Akceptacja wymaga tego samego dokładnego testu poligonu z otworami, font4.5pt, margines0.15mm. Poprawiono obliczanie fitMargin dla dowolnego kąta. Produkcyjny kod, na zamrożonej historycznej mapie testowej: **306→210, changedPixels=0**, jeden numer ukośny; nie przeprowadzono w tym porównaniu ponownego repair ani zmiany numeracji. Potwierdzone5 twarzy. Dane `outputs/design-audit-label-check/results.json` zawierają hash rastra, maski i oddzielny candidateCoreHash.

70 testów jednostkowych PASS; testy exports, paintability-worker i production-browser PASS. Test nowego ukośnego pola obejmuje otwór, niezmienność rastra i minimalnego fontu. To zamknięcie konkretnej części M, nie całego audytu ani produkcyjnej akceptacji segmentacji.

### Nadal otwarte

- Dokładny projekt/seed zrzutu, final obecnego builda na tym samym wejściu, kategorie A–F z lineage. Kategorie nakładają się; nie można arbitralnie rozdzielić 306 sumą niezależnych liczników.
- Pełne A/B bez/late/current semantics z tą samą kolejnością etapów; 3×strips i stare 9edc95f/4eed865. Nie ma uczciwego procentowego podziału regresji bez tych kontroli.
- Finalne 5–10 zdjęć: brush inaccessible area, changed fraction, margins, source fidelity, edge preservation, manual conflicts i ręczna ocena cech.
- Zero niechronionych singletonów i hard microfields nie wystarcza. Wymagane także zero unresolved i potwierdzonych whole-field blockers. Aktualne wyniki tego nie spełniają; SVG nie jest ogłoszone gotowe.
