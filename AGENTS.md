## Aktualny checkpoint: automatyczny limit pól (2026-10-09)

Branch: region-aware-segmentation. Automatyczny limit według płótna i kadru jest domyślny; opcja Własny 1–10000. Redukcja przed konsolidacją, ograniczenia utraty jakości i ręczna ochrona. Przekroczenie limitu jawnie blokuje eksport. Czytaj benchmark/FIELD-BUDGET.md i field-budget-summary.json. To zastępuje historyczne informacje poniżej o limicie 100000 i niewdrożonym budżecie. Kalibracja wstępna, nie cały audyt. Smoothing strong/0.4 mm bez zmian. Zachowaj lokalne zmiany, nie merge do main.

Checkpoint: early region reduction remains opt-in (regionAwareReduction:true), not enabled in UI. Two photos unchanged; no proven speedup. validateBatch reuses already refreshed facets internally; public micro QA remains fresh. Approved next step is consolidation optimization, then automatic scene/canvas field budget plus custom setting. See benchmark/EARLY-REGIONS.md.

## Aktualny etap: wcześniejsza ocena wąskich regionów (2026-10-09)

Użytkownik zlecił następny etap segmentacji i dopuścił nowy branch. Praca na region-aware-segmentation, od f8ebb73; nie merge'ować main. Smoothing pozostaje bez zmian: strong / 0.4 mm domyślnie, long opcjonalnie. Dokumentacja bieżącej zmiany: benchmark/EARLY-REGIONS.md. Historyczne polecenia branchy i zakazy poniżej nie zastępują aktualnej prośby użytkownika.

Najnowsza polityka: benchmark/MERGE-FIRST.md. MICROFIELD → MERGE. Grow tylko wyjątkowo po ocenie utraty całej cechy; nieudany grow nigdy sam nie abortuje generowania. Pozostały konflikt QA może blokować eksport szablonu, ale nie podgląd. Instrukcja ta zastępuje wcześniejsze grow-first/fail-closed.

# Kontynuacja projektu

Aktualizacja 2026-10-08: użytkownik jawnie zlecił nowy branch i smoothing. Aktualna gałąź to `shared-contour-smoothing`, utworzona z2da96fe. To zastępuje poniższy historyczny zakaz smoothingu i wymóg pracy na paintability-budget. Nie merge'ować main. Czytaj benchmark/SMOOTHING.md; opcja jest eksperymentalna i domyślnie wyłączona. Testy smoothing.test.cjs i smoothing-browser.cjs uzupełniają dotychczasowe.

Przy prośbie „Kontynuuj pracę” najpierw przeczytaj najnowszą sekcję `HANDOFF.md`, `benchmark/LOCAL-REPAIR.md` i `benchmark/local-repair-summary.json`, a następnie sprawdź status, diff i HEAD. Zachowaj lokalne zmiany. Pracuj na `paintability-budget`; nie scalaj do main i nie zamykaj istniejącego draft PR #2.

Cel użytkownika: zero rzeczywiście niemalowalnych pól i zero pól bez czytelnego numeru, bez krzyżyków, atlasu lub pogorszenia wyglądu. Pędzel 1 mm i minimalna czcionka 4,5 pt pozostają. Pola nie są scalane wyłącznie dla osiągnięcia orientacyjnej liczby pól.

Najnowsze doprecyzowanie: automatycznie rozpoznane ważne detale MOGĄ zmieniać kształt/rozmiar, jeśli pozostają rozpoznawalne, wyglądają dobrze i stają się malowalne. Nie utożsamiaj tej ochrony z zakazem ruszenia każdego piksela. Ręczne blokady pozostają twarde. Najnowsze zadanie i checkpoint opisuje benchmark/SEMANTIC-MICROFIELDS.md oraz semantic-microfield-summary.json: obowiązuje zero niemanualnych singletonów i hard microfields w zaakceptowanym wyniku. Grow ważnych mikrostruktur jest już zaimplementowany i testowany; nie myl go z ogólnym reshape (tego nie ma). Pozostałe większe pola bez numeru nadal wymagają dalszej pracy. Nie obiecuj produkcyjności przed pomiarem i oceną wizualną.

Źródła w `src/`, HTML generuj przez `node scripts/build.cjs`. Testy: `node --test tests/*.test.cjs`, `node tests/production-browser.cjs`, `node tests/paintability-worker.cjs`; odpowiednio także browser/exports. Nie dodawaj prywatnych zdjęć, lokalnych ścieżek danych ani prywatnych obrazów wynikowych do Git. Commituj i pushuj stabilne etapy na istniejącą gałąź. Nie wykonuj jeszcze smoothingu.
