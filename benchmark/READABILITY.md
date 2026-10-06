# Czytelność i zachowanie detali — 2026-10-06

Ten etap zastępuje historyczny atlas. Każdy eksportowany szablon musi mieć numer wewnątrz każdego pola. Nierozwiązane pola blokują eksport, a nie otrzymują symbolu zastępczego.

Próba obejmuje cztery prywatne portrety i dwa rozmiary płótna: 45×55 i 45×65 cm, profil 1024/16, 30 farb Picarta, seed 42, minimum numeru 4,5 pt, pędzel 1 mm. Pełny przepływ przeglądarki obejmuje detekcję. Surowe lokalne dane powstają przez `node benchmark/readability-browser.cjs`; agregat liczbowy jest zapisany w `readability-summary.json`. Zdjęcia i obrazy przed/po pozostają lokalnie.

„Przed” oznacza wynik segmentacji przed dopasowaniem pól do numerów, przy tym samym minimum czcionki. „Po” obejmuje zmianę położenia/orientacji numerów oraz kontrolowane scalenia. Kontrola granic sprawdza, czy rozpoznane sąsiadujące klasy semantyczne o różnych kolorach nie zostały zlane w jeden kolor. To nie zastępuje ręcznej oceny poprawności detektora ani badania fizycznego wydruku.

**Status: częściowa poprawa, nie gotowość wszystkich portretów do druku.** Zwykłe nieczytelne pola są w dużej mierze usuwane, lecz pozostają małe chronione fragmenty oczu i ust. Nie wolno wyłączyć kontroli, usuwać ważnych cech ani wprowadzać mikroskopijnej czcionki, aby uzyskać pozornie poprawny wynik. Dalsza segmentacja tych detali jest głównym zadaniem kolejnej sesji.

Testy obejmują: zachowanie źrenicy, tęczówki, białka i brwi; uproszczenie podobnych odcieni wewnątrz jednej cechy bez utraty jej granicy; ręczną ochronę; obrót numeru; PNG/SVG/A4 z zablokowanym drobnym detalem; możliwość zapisania projektu mimo blokady; poprawny eksport prostszego wyniku; profile 1024 i 2000, odświeżenie, undo i zgodność browser CLI z UI.
