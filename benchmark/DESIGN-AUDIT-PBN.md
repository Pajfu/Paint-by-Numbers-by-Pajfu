# Historyczne dowody audytu architektury — 2026-10-08

BENCHMARK-EVIDENCE: wyłącznie wybrane pomiary/ablacje, których pełnego zestawu nie zawiera design-audit-summary.json. To nie jest aktualny stan ani lista zadań. Kod badany: workspace d05e0eaf18017fc802842bb212d37c216fcf763e z lokalnymi zmianami, build SHA256 24061c9b79079c656a78c9aadf853d8d91eb413faafbe272fc0c83ca03dd733a. Historyczny build porównawczy: 105e0a687f279c1c4c69affec720fd8176220846267787a28d138ebe0decbcb9.

## Rozdrobnienie przed końcową naprawą

Zdjęcie user-65, baseline PRZED production repair. Nie porównywać z finalnym wynikiem innej wersji.

| Etap | Pola | Singletons | Hard <2,75 mm² lub 1 px | Braki numerów | ΔE | Edge recall |
|---|---:|---:|---:|---:|---:|---:|
| quantize | 52225 | 31150 | 45945 | 49830 | 7,961 | ,936 |
| reduce | 3495 | 0 | 0 | 795 | 8,229 | ,580 |
| refine | 3335 | 0 | 0 | 727 | 8,225 | ,578 |
| semantic noise | 3276 | 0 | 0 | 679 | 8,227 | ,576 |
| microfield | 3175 | 0 | 0 | 592 | 8,233 | ,571 |

Source-edge recall jest proxy granic LAB ΔE≥10, nie oceną anatomiczną. Zero hard microfields nie wyeliminowało braków numerów.

## Ablacje

- Stare czyszczenie pasków 0/1/2 przed tym samym reducerem: 3495/3229/3197 pól i 795/580/570 braków numerów user-65. Kot: 2043/2006/1943 braków. Wynik zależy od obrazu; nie daje procentowego podziału całej regresji historycznej.
- Wyłączenie semantic locks tylko w refine: user-65 727→716 braków i 3335→3306 pól; kot 1928→1659 i 4952→4364. Brak niezależnego potwierdzenia zachowania każdej cechy.
- Paleta bez semantyki user-65: quantize 63367 pól zamiast 52225, ΔE 7,911 zamiast 7,961; pięć aktualnych rezerwacji. Semantyka nie zawsze zwiększa fragmentację. Próba late-only pomijała refine/noise, więc nie jest pełnym A/B.
- Szerszy label search na ówczesnym baseline: user-65 592→553, portret 1401→1255, kot 1828→1606, bez zmiany pikseli. Pozostałe braki znaczą wyczerpanie wyszukiwania, nie matematyczną niemożliwość.
- Prosta alternatywna numeracja historycznego final dawała regresję 306→307; na aktualnym wtedy baseline 592→537. Zyski numeracji i wyszukiwania nie są addytywne.

Historyczny final miał 1830 pól/306 braków, a zrzut użytkownika 1904/306. To NIE jest dokładne odtworzenie zrzutu. Kontrolowany label-only wynik 306→210 i jego provenance są w design-audit-summary.json. Reprodukcje: design-audit-synthetic.cjs, design-audit-browser.cjs, design-audit-probes.js; surowe prywatne wyjścia pozostają lokalne. Nie ma podstaw do rozdzielenia regresji na procenty sumujące się do 100% bez śledzenia pochodzenia regionów.
