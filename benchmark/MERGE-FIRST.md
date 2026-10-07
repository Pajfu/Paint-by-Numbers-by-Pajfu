# Merge-first — korekta 2026-10-07

Ten dokument zastępuje politykę grow-first/abort z `SEMANTIC-MICROFIELDS.md`.

## Zachowanie

Automatyczne mikropole jest przede wszystkim scalane. Singletony, również semantyczne i wysokokontrastowe, nie kwalifikują się do grow. Różne tagi nie blokują obowiązkowego merge. Ręczna ochrona nadal blokuje zmiany.

Wyjątek jest wąski: wielopikselowy, główny komponent iris/pupil w przestrzennej instancji oka z przynajmniej dwiema składowymi. Przed rozważeniem grow sprawdzane są wszystkie kolory sąsiadów (ΔE≤20 oznacza dopuszczalne uproszczenie) oraz tonalny odpowiednik tej samej składowej (ΔE≤12). Dopiero brak takich alternatyw pozwala odroczyć jego merge. Zwykłe pola i pozostałe odcienie są najpierw scalane; jeśli odroczone pole przy okazji urosło dostatecznie, grow nie jest wykonywany.

To nadal heurystyczna ocena utraty cechy, nie dowód anatomiczny. Grow nie jest włączany dla każdego wysokiego priority ani każdego kontrastowego pola.

Nieudany grow zdejmuje odroczenie i uruchamia merge do najlepszego dopuszczalnego sąsiada. Nie rzuca błędu generowania. Brak odbiorcy, np. z powodu ręcznie zablokowanych sąsiadów, pozostawia `noAdmissibleMicrofieldMerge` w QA i podgląd obrazu. Kontrola końcowa `prepareProduction` nie abortuje podglądu z tego powodu. Eksport szablonu nadal sprawdza mikropola i czytelność — dostępność podglądu nie jest deklaracją gotowości do druku.

Pogorszenie numeru sąsiada jest przekazywane do późniejszej naprawy/QA jako `neighborLabelNeedsRepair`, zamiast przerywać generowanie. Pędzel1 mm, font4,5 pt, próg2,75 mm² i brak smoothingu pozostają bez zmian.

## Regresja błędu

Test z dwiema małymi częściami oka i niedopuszczalnym kandydatem grow uruchamia zamrożony resolver z `04eddbd`. Otrzymuje dokładnie „Nie udało się bezpiecznie powiększyć 2 ważnych mikropól”. Nowy resolver na tych samych danych zwraca obraz, scala oba pola i kończy z zerem niechronionych singletonów oraz hard microfields.

W tym kontrolowanym teście brak dopuszczalnego grow wymuszany jest przez pomiar glifu przekraczającego lokalne miejsce. Nie jest to rekonstrukcja zdjęcia użytkownika. Nazwa zdjęcia i ustawienia zgłoszonego błędu nie zostały jeszcze przekazane; zadano pytanie. Nie twierdzimy, że odtworzono dokładnie jego wejście.

Pozostałe regresje: singleton iris → merge; 2 px odcień wewnątrz większej źrenicy/tęczówki → merge bez grow; fałszywy kontrastowy odprysk → merge; jedyny wielopikselowy pupil → wyjątkowa próba grow; manual singleton → konflikt; zablokowani ręcznie sąsiedzi → podgląd z QA, bez abortu.

## Zdjęcia i walidacja

Ponownie uruchomiono pięć zdjęć: portret, pies, kot, Picarta7, Picarta10. Na wszystkich po resolverze i pełnej naprawie: **0 niechronionych singletonów i 0 hard microfields**. Grow attempts=0. Wszystkie15 plików PNG (before/after/final) mają identyczne hashe z poprzednim benchmarkiem: korekta nie zmieniła tych obrazów ani ich wcześniej opisanych ograniczeń, w tym utraty małego refleksu w Picarta7. Zmienia zachowanie przypadków, które wcześniej kończyły się abortem.

Metryki i porównania hashy: `merge-first-summary.json`. Lokalne obrazy: `outputs/merge-first/gallery.html`; prywatne fotografie pozostają poza Git.

62 testy jednostkowe PASS; semantic-worker, paintability-worker, browser, exports i production-browser. Test produkcyjny obejmuje podgląd mimo konfliktu ręcznie zablokowanych sąsiadów i zachowanie blokady eksportu takiego szablonu. Logi: `outputs/merge-first-*.log`.

Reprodukcja: `PBN_OUTPUT_TAG=merge-first node benchmark/semantic-microfield-browser.cjs` (w PowerShell ustaw zmienną przez `$env:PBN_OUTPUT_TAG='merge-first'` przed uruchomieniem Node).
