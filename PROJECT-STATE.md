# Project State

## Working rules
- Pracuj wyłącznie na branchu `ui-editing-workflow`, dopóki użytkownik nie zmieni tej decyzji.
- Zachowuj nieznane lokalne zmiany; najpierw sprawdź Git.
- Edytuj źródła w `src/`, nie wygenerowany HTML.
- Nie commituj prywatnych zdjęć, projektów, geometrii referencji ani lokalnych ścieżek. Prywatne konfiguracje i snapshoty pozostają w ignorowanym `benchmark/outputs/`.
- Nie merge'uj do main bez wyraźnego polecenia.
- Po zmianach wykonuj właściwy build/testy. Zdjęcia porównuj po istotnych etapach; zapisuj czas całości i faz. Nie twórz rutynowych galerii.
- Nie twórz HANDOFF/AGENTS ani kolejnych dokumentów statusowych. Stan techniczny aktualizuj tylko tutaj; README opisuje używanie projektu.

## Verified revision
- Branch: `ui-editing-workflow`.
- Commit kodu: `217758cfdac0608c82073b3a657dad99530a7686`.
- Aktualizacja: 2026-10-14.
- Checkpoint obejmuje sześć zmian obsługi: wykluczanie kolorów, zoom/pan, paletę edycji, postęp/anulowanie, uporządkowanie nawigacji i eksport/QA. Algorytm konturów oraz jego zabezpieczenia są bez zmian. Jedyna korekta kwantyzacji normalizuje wielkość liter wykluczonych RGB.

## Product goal
Wierny, rozpoznawalny obraz z sensownymi, zwartymi polami i czytelnym numerem w każdym polu na docelowym płótnie. Zachować ważną strukturę, bez obowiązku zachowywania każdej tonalnej wyspy. Bez krzyżyków i atlasu zastępującego numery.

## Current pipeline
Kadr/profil → detekcja i uzgodnienie human/pet → sparse evidence zmierzonych kontrastów → ważona paleta/assignment LAB → bazowy reducer z oceną źródła/geometrii/obwiedni numeru i rzeczywistej zwartej grupy tego samego koloru → korekta kolorów → semantic noise i smallest-first microfield cleanup → ograniczone scalanie słabej tekstury w jednej strukturze → budżet pól / per-number: wspólne limity źródła, preflight count/manual, rzeczywiste glyph/brush/semantic QA i wspólny evaluator → konsolidacja z lokalnym rozliczeniem źródła i pełnym QA/rollback → finalny microfield/local repair → opcjonalny neck repair oraz jeden ograniczony tail pass → świeża geometria/etykiety/QA → adaptive shared contours w anulowalnym Workerze → pełna walidacja grafu/numerów → vector disk-opening z lokalnym fallback i pełną ponowną walidacją → vector brush core → finalna semantyka/rozliczenie źródła → publikacja/eksport.

Source ledger rozlicza dodatni wzrost źródłowego ΔE względem original quantization w bieżącej palecie. Poprawa innych pikseli nie kasuje szkody. Limity opcjonalnych zmian: mean loss 2,4, semantic mean loss 1,2; tag 3 (tekstura/łaty) ma wagę 1,5, tagi ≥4 wagę 4. Odsetek zmienionych pikseli jest diagnostyką, nie samodzielnym veto. Obowiązkowe usuwanie hard microfields może przekroczyć limit i jest nadal rozliczane; późniejszy etap nie dostaje nowego konta. Istniejące lokalne limity napraw pozostają. To kontrola opcjonalnej edycji, nie certyfikat wyglądu ani nowy blocker eksportu. Legacy physical reducer nie otrzymał pełnej nowej polityki bazowego rankingu.

## Verified working
- Panel wyboru koloru pozostaje otwarty po zmianie/Undo, zoomie i panie. Kolejne kliknięcie pola odświeża treść tego samego panelu; po zmianie mapy śledzi zaznaczenie przez piksel, zamiast ufać starym ID pól. Przeciąganie nagłówka, natywne skalowanie w obie strony, zachowanie położenia/rozmiaru po zamknięciu i otwarciu, clamp po zmianie viewportu oraz Escape potwierdza aktualny native Edge `workflow-browser.cjs`. Obejrzano syntetyczny screenshot. Build PASS; brak zmian algorytmu generatora. `workflow-results.json` ma aktualny hash HTML. Pozostałe wymienione niżej suity dotyczą poprzedniego checkpointu obsługi.
- Edytor: zoom 50–800%, dopasowanie całego obrazu, przesuwanie przyciskiem/Shift/środkowym przyciskiem, poprawne wybieranie pól po zoomie i Undo. Próbnik jest nad paletą; sąsiedzi pierwsi według długości wspólnej granicy, dalej użyte i dostępne farby. Próbnik może dodać nieużytą farbę z palety projektu; operacja ma Undo. Widok nie zmienia mapy ani eksportu.
- Wykluczenia RGB są niezależne od wielkości liter; zachowane przy regeneracji, zmianie profilu/seeda, zapisie/importowaniu projektu i odświeżeniu sesji. Paleta swobodna odrzuca także bliskie odcienie według istniejącej reguły. Testy obejmują rzeczywiste generowanie z paletą stałą/swobodną i błąd przy braku dozwolonych farb.
- Nawigacja Kadr/Ustawienia/Generowanie/Edycja/Eksport, zwinięte opcje dodatkowe, wspólna sekcja pobierania. Postęp pokazuje etapy i rzeczywiste liczniki, bez pozornego procentu całości; przerwanie pozostaje dostępne. Karta jakości rozdziela blokady od uwag, szczegóły i raport zachowane. `workflow-results.json` zawiera syntetyczne przebiegi i czasy całości/faz; to nie pomiar przyspieszenia ani ocena zdjęć.
- Poprzedni checkpoint obsługi: build i 351 unit PASS. Native Edge: główny browser, adaptive integration, brush-certificate, production (1024/2000), exports (PNG/DPI/PDF/anulowanie), glyph-ink (456 SVG labels) PASS. Dowody adaptive odnoszą się do tamtego HTML. Aktualny workflow sprawdza realne kliknięcia/zoom/pan, picker, wykluczenia/projekt/sesję, analizę/postęp, anulowanie, PNG i brak poziomego overflow przy 390 px. Pełnej sieciowej suity `semantics.cjs` nie uruchamiano w etapie UI; dostosowano tylko odsłonięcie schowanej opcji debug. Nie generowano nowej galerii zdjęć.
- Dopasowanie: prywatny przygotowany indeks odległości używa stosu wielokrotnie i przechowuje dolne ograniczenia odległości do bbox; silniejsze konserwatywne Euclidean box bounds pomijają tylko odcinki, które nie mogą poprawić minimum. Każdy możliwy zwycięzca nadal korzysta z oryginalnego projection/hypot. Numery/ochrona/1,2 mm/próbki/QA nie są zmienione. Publiczny nieprzygotowany pomiar i squared brush kernel zachowują poprzednią ścieżkę; `preparedTraversal:false` odtwarza dawny traversal do kalibracji. Regresje obejmują exhaustive minima, ties, mikroskopijne odcinki, duże translacje, nietypowe query, fresh ownership oraz pełne open/closed/corner fits przy 10/16/20/40 px/cm.
- `fitting-profile-results.json` wskazuje koszt wyszukiwania odległości. `prepared-traversal-results.json`: 5877 pełnych fit candidates/bounds/fallback/order identycznych z dawnym kodem i pierwotnym profilem; dwie naprzemienne pary Node, 19,317→17,683 s (−8,46%), CPU −10,02%. `prepared-traversal-browser-results.json`: Edge, pełne rozgrzanie obu wariantów po 5877 granic, potem dwie naprzemienne pary, 17,073→16,245 s (−4,85%), wszystkie candidates/bounds/fallback/order dokładnie identyczne w obrębie przeglądarki. Node i Edge dały osobne hashe; dowód identyczności dotyczy par stare/nowe w obrębie każdego runtime, nie porównania między nimi. RAM zapisany per próba, idle-sleep request zwolniony. To czas fitting, nie całej aplikacji. Wstępna próba projection rejection nie wykazała stałego zysku i nie trafiła do produkcji; jej dane eksploracyjne zachowano lokalnie.
- `prepared-traversal-{group-standard,animal-portrait,animal-scene}-results.json`: świeży pełny controller/Worker na trzech zaakceptowanych mapach, bez segmentacji/detekcji/galerii. SVG każdego pliku identyczny bajt w bajt, w sumie 4747 pól / wszystkie brush cores fit, Worker zwolniony. Pełne QA pozostaje aktywne. Czasy controller replay 54,42 / 32,67 / 46,38 s zapisane wraz z fazami; RAM przy rozpoczęciu 577 / 1120 / 793 MB. Nie wyliczać speedupu/regresji całości względem starszych generacji w innych warunkach.
- Wcześniejszy checkpoint fitting ma manual contours, final geometry reuse i Worker replay trzech referencji PASS. Region-contract/semantic-final/repair-refresh/group-glyph/texture-cleanup mają starsze przebiegi; nie traktować ich jako uruchomionych ponownie po zmianach UI.
- Podejrzane whole fields po chamfer QA przechodzą ograniczony, ciągły Euclidean disk test na oryginalnej unii komórek pikseli. Wspólny kod działa w app/Worker/union QA. Wyniki: fits / tooNarrow / uncertain; brak sampled center nie jest dowodem niemalowalności. Positive witness nie udaje maksimum promienia i nie certyfikuje całego opening. Lokalne warnings pozostają. Uncertain blokuje eksport jako niepewny pomiar, ale sam nie inicjuje przemalowania. Manual pozostaje hard lock.
- Lokalny pomiar: bbox preflight, najwyżej 65536 komórek bbox / 8192 boundary edges / 2048 search cells / 2 mln obliczeń odległości, precyzja 0,01 mm. To limity zasobów/pomiaru, nie nowe progi malowalności. Budżet/niepewność nie stają się negatywnym certyfikatem. Bez globalnego zwiększania siatki i bez obniżenia pędzla. Regresje: 1,25×12,5 mm przy 16/32/40 px/cm, negatywne 0,625 mm, holes, diagonal, ograniczenie search/boundary budget, brak spekulacyjnej edycji/manual. `brush-certificate-local-results.json`: 32/33 poprzednich blockerów kotów mają potwierdzony core 1 mm, jeden tooNarrow; wszystkie 32 witnesses niezależnie sprawdzone względem pełnych granic. Dawne false blockers obejmowały 993 przemalowane piksele, w tym 5 pól priority 6. Pomiar 33 lokalnych masek kosztował łącznie 67 ms (Node quality, nie benchmark speedupu).
- `brush-certificate-frozen-results.json`: pełne frozen A/B przeciw `731dbef`, grupa/pudel/koty, standard/30/16, adaptive 1,2 mm. Identyczne RGB/pri/palety. Finalnie 2090 / 932 / 1725 pól, 100% numerów, zero unresolved/non-manual singletonów/hard microfields, wszystkie final vector cores fit i eksport PASS. Późne scalenia 16→0 / 0→0 / 32→0; rzeczywiste braki numerów nadal przechodzą lokalną naprawę kształtu. Koty po konsolidacji nadal mają 2 braki i 1 potwierdzony whole-field blocker; wszystkie są rozwiązane w finale. Zero niepewnych pomiarów w trzech finalnych wynikach.
- Finalny raster psa i rysunek SVG identyczne (zmieniają się metadata QA). Grupa/koty: zmieniono 0,0477% / 0,1373% pikseli względem wcześniejszego finału; w tagach anatomii odpowiednio 27 / 80 pikseli, więc nie twierdzić, że anatomia pozostała pikselowo identyczna. Zero strat zmierzonych kontrastów, source account w dotychczasowych limitach. ΔE 9,40622→9,40091 / 6,79955 bez zmian / 11,94944→11,93928; wspólnie ważone semantic ΔE również lepsze. Obejrzane dwa małe prywatne crops; to nie nowa ocena użytkownika ani wydruk.
- Czasy prepared input→preview: 75,48→71,18 / 41,38→40,46 / 90,33→83,44 s; wszystkie fazy zapisane. Jedna naprzemienna para na zdjęcie, nie uniwersalny speedup. Nie obejmuje detekcji/network/przygotowania wejścia. Windows idle-sleep request zwolniony po teście; nie chroni przed ręczną hibernacją.
- Wcześniejsze nadal używane funkcje: shared adaptive curves/holes/junctions, manual raw boundaries, końcowe label/graph QA i vector disk-opening z lokalnym fallback oraz pełną ponowną walidacją. Smoothing nie zmienia mapy/palety/numerów. Powtarzanie numerów w lobes opt-in, wskaźniki obróconych 6/9, 1024/2000, PNG/DPI/PDF/project/cancellation mają wcześniejsze regresje. Nowe testy tego checkpointu nie zastępują ich wszystkich.
- Source ledger ma fresh final-map accounting; current palette/original quantization, brak kompensacji szkody poprawą innych pikseli, wspólne limity opcjonalnych edycji. Per-number tradeoff i actual same-paint group glyph proof zachowują manual/measured/semantic gates. Bez RGB/evidence wynik nie jest certyfikatem fidelity. Testy obecne obejmują rollback, zużycie konta przez późniejsze etapy i grupy 20/40/80 px/cm.
- Semantic v2 to sparse measured contrast evidence, nie pełna anatomia. Obsługuje human/pet, zmierzone eye/iris/pupil/sclera, brwi/usta/nos/zęby/okulary tam, gdzie są dane; nie wymyśla brakujących cech. Import nie ufa cache, final warnings są świeże. Automatic priority zachowuje strukturę, nie każdą tonalną wyspę. Texture pass dotyczy tylko słabej tekstury jednej supported instance; source/manual/measured/glyph gates pozostają. Live anchors sprawdzane na aktualnym grafie.
- Terminal tail / long thin strip / narrow neck są rozdzielone, advisory. Bounded tail pass wymaga pełnego QA i źródła; neck prevention testowe/off. Region consolidation używa wspólnego evaluatora, rzeczywistych glyphs, źródła i pełnego rollback. Refresh reuse i source-account reuse mają dokładne regresje.
- Wcześniejsze kontrolowane pomiary zachowują JSON-y i właściwe hashe: `feature-anchor-calibration-results.json` (sam core 12,10→3,81 s, mapy/QA identyczne), `source-account-cats-calibration-results.json` (konsolidacja −7,73%), `short-spatial-results.json` (fit −20,2%), `ring-opening-results.json` (opening −43,7%). Nie przenosić ich na całą aplikację. Odrzucone kalibracje oraz `texture-triage-results.json` zachowują dowody; brak uzasadnienia dla większego planera tekstury tylko w celu obniżenia licznika pośredniego.

## Open P0
Brak potwierdzonego nowego blockera produktu na końcowych trzech zdjęciach. Nie jest to certyfikacja wszystkich wejść. Dawny stress input z odmową eksportu bez pełnego snapshotu nadal NOT VERIFIED.

## Open P1
- **PARTIALLY OPTIMIZED — normalny koszt konturów:** fitting ma równoważną optymalizację, zmierzoną powyżej. Guard/opening nadal wymagają wielu operacji; nie utożsamiać ich z historycznymi outliers ani zmniejszać zakresu QA. Liniowy lookup długości łuku w continuous guide pozostaje kandydatem, odłożonym podczas prac UI.
- **PARTIALLY FIXED / odłożone dalsze planowanie grup — region objective:** nadal 322 / 56 / 563 braków przed konsolidacją; to stan pośredni, nie liczba wad gotowego wzoru. Wczesny texture pass daje małą poprawę, ale obecna konsolidacja już rozwiązuje 230/232 texture labels. Nowy większy planner nie ma obecnie wykazanego celu produktowego przy tych samych limitach source loss. Po poprawce false blockers trzy finały nie potrzebują późnych scaleń, lecz konsolidacja nadal kosztuje 2,75–11,50 s. Wrócić dopiero po wykazaniu dalszego celu produktowego; nie odblokowywać szeroko tagu 3 ani zwiększać strat tylko dla niższego licznika.
- **PARTIALLY VERIFIED — semantyka:** v2 to sparse contrast evidence, nie pełny certyfikat anatomii. Małe/zasłonięte cechy bez pewnych danych i szersze sceny human/pet wymagają kalibracji; nie każda część zwierzęcego oka jest osobno rozpoznana. Source limits i retencja 25% kontrastowych pikseli są heurystykami.
- **DEPRIORITIZED / NOT VERIFIED — runtime outliers:** użytkownik wskazał uśpienie/hibernację jako prawdopodobną przyczynę 739,6 s fit. Najnowsze pary z idle-sleep request dały fit 12–20,2 s bez ekstremum; nie potwierdza to przyczyny historycznej. Dawne 1266 s opening, 739,6 s fit i timeout eksportu zachowują dowody. Wrócić do CPU/wall/phase diagnosis, jeżeli ekstremum powtórzy się bez usypiania; nie przedstawiać szybkiej powtórki jako naprawienia błędu algorytmu.
- **PARTIALLY VERIFIED — geometria:** tail/neck/opening są modelami referencyjnego dysku, nie spiczastej końcówki. Brak warningu nie dowodzi braku bottleneck. Złożone, ukośne i rozgałęzione struktury wymagają dalszej kalibracji. `preventNarrowBridges` testowy/off; repeated lobe numbers opt-in.
- **NOT VERIFIED — fizyczny odbiór:** użytkownik obecnie nie może drukować; kontynuować prace programowe. Adaptive 1,2 mm zaakceptowany, fonty 4,5 pt nadal bez fizycznej próby.

## P2 / later
Dalsze pomiary czasu/RAM i szerszy odbiór detali. GPU i automatyzacje poza bieżącym zakresem.

## Important invariants
- Manual = hard lock całego komponentu/granicy; automatic semantics = soft preservation struktury.
- Font minimum 4,5 pt, margines 0,15 mm, reference brush 1 mm; nie zmniejszaj dla pozornego sukcesu.
- Zero zaakceptowanych non-manual singletonów/hard microfields; próg 2,75 mm² eksperymentalny. Manual conflict jawny.
- Adaptive default 1,2 mm nie zmienia mapy/palety/numerów/topologii. Granice dokładnie shared, junctions/manual nieruchome; dwukierunkowa tolerancja w mm z niepewnością. Pełne baseline/final QA także po fallback.
- Brak numeru/hard microfield, potwierdzona niemalowalność całego pola, niewiarygodny/niepewny pomiar i jawny konflikt wymagają reakcji. Lokalny brush/tail/neck warning nie wymusza naprawy i nie blokuje eksportu.
- Zero unresolved/ΔE nie gwarantują wyglądu/malowalności. Extra labels nie zawyżają coverage. Cache tylko prywatny/aktualny; nigdy importowany.

## Useful test commands
```sh
node scripts/build.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tests/browser.cjs
node tests/workflow-browser.cjs
node tests/adaptive-browser.cjs
node tests/production-browser.cjs
node tests/brush-certificate-browser.cjs
node tests/exports.cjs
node tests/semantic-final-browser.cjs
node tests/region-contract-browser.cjs
node tests/repair-refresh-browser.cjs
node tests/manual-contours-browser.cjs
node tests/neck-repair-browser.cjs
node tests/lobe-labels-browser.cjs
node tests/glyph-ink-browser.cjs
node tests/number-aware-budget-browser.cjs
node tests/number-budget-browser.cjs
node tests/group-glyph-browser.cjs
node tests/texture-cleanup-browser.cjs
node tests/pet-face-browser.cjs
node tests/final-geometry-reuse-browser.cjs
node tests/face-search-browser.cjs
```
Frozen probes: `short-spatial-probe.cjs`, `ring-distance-probe.cjs`, `ring-opening-browser.cjs` w `benchmark/`; wymagają prywatnych snapshotów. Zdjęcia: `node benchmark/region-contract-review.cjs`, tylko po istotnej zmianie, z ignorowaną konfiguracją `benchmark/outputs/region-contract-review/cases-private.json` (`inputRoot`, `cases` zawierające id/file/size/land/faces/crop). `--reference COMMIT --output-key KEY --frozen` porównuje zapisane przygotowane wejścia bez detekcji, zachowując wcześniejsze dowody. Kalibracja: `node benchmark/base-glyph-probe.cjs INPUT KEY 1,2` — native core/glyph/consolidation, nie cała generacja; `--budget-tradeoff` strict/bounded, `--group-glyph` pair/group, `--source-account` rebuild/reuse, `--texture` off/on wczesnego cleanupu, `--feature-anchor` dawny pełny scan/live anchors (1 = wariant odniesienia, 2 = nowy). Dla dwóch naprzemiennych par: `1,2,2,1`. CPU/wall: `node benchmark/contour-runtime-probe.cjs INPUT --profile` (Node), `node benchmark/frozen-worker-runtime.cjs PRIVATE_RESULT KEY` (Edge, finalne SVG musi być identyczne). Diagnostyka bez nowej generacji: `node benchmark/texture-triage.cjs PRIVATE_RESULT KEY`; odtwarza native QA z zapisanej mapy i sprawdza sampling/certyfikaty na małych lokalnych maskach. `--sampling-only` używa ignorowanego cache po sprawdzeniu hashy wejścia/HTML; po zmianie części native diagnostyki uruchom pełny replay. Nie twórz rutynowych galerii.

Nowy lokalny certyfikat: `node benchmark/brush-certificate-probe.cjs PRIVATE_FINAL PRIVATE_TRIAGE KEY` — używa masek z istniejącego triage, niezależnie weryfikuje witnesses; bez generacji ani final-vector claim.

Fitting profile: `node benchmark/fitting-profile.cjs PRIVATE_SNAPSHOT KEY`. Kalibracja traversal: `node benchmark/prepared-traversal-probe.cjs PRIVATE_SNAPSHOT` (Node) i `node benchmark/prepared-traversal-browser.cjs PRIVATE_SNAPSHOT --full-warmup` (Edge); pełne kolejki, bez generacji/galerii. Do testów potrzebny lokalny zapisany snapshot; wyniki publiczne są wyłącznie scalar.

## Next single task
**Ocena nowego przepływu obsługi przez użytkownika na swoim obrazie.** Sprawdzić wygodę powiększania i edycji małych pól, kolejność farb, czytelność postępu analizy/generowania i odnajdywanie eksportu. Automatyczne regresje obsługi już przechodzą; rzeczywista wygoda wymaga odbioru użytkownika. Następne poprawki wynikają z konkretnych uwag; nie rozpoczynać kolejnej dużej zmiany silnika przed tym odbiorem.
