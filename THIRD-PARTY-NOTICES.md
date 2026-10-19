# Składniki zewnętrzne i odrębne prawa

Własnościowe zasady z pliku [LICENSE](LICENSE) dotyczą wyłącznie części, do których Mikołaj Pawełek ma odpowiednie prawa. Nie zastępują poniższych licencji ani nie ograniczają przyznanych w nich uprawnień. Sama obecność biblioteki open source nie oznacza, że cały generator jest udostępniany na jej licencji.

## Aplikacja przeglądarkowa

| Składnik | Zastosowanie i źródło | Warunki |
|---|---|---|
| MediaPipe Tasks Vision 0.10.35 | Detekcja; moduł i WASM pobierane na żądanie z jsDelivr, adresy w `src/detection/features.js`. Nie są kopią własnościowego silnika projektu. [Projekt Google](https://github.com/google-ai-edge/mediapipe), [pakiet wskazanej wersji](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/package.json). | Apache-2.0; prawa autorów MediaPipe i właściwych dostawców składników. [Pełny tekst](licenses/APACHE-2.0.txt), [licencja upstream](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE). Zachować oryginalne oznaczenia dostarczanych plików i ich ewentualne dodatkowe notices. |
| Face Landmarker | Zewnętrzny pakiet modelu `face_landmarker/float16/1/face_landmarker.task` z `storage.googleapis.com/mediapipe-models/`. [Dokumentacja i modele](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker), [karta modelu Face Mesh V2](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf). | Model zewnętrzny, nie własność Uprawnionego. Karta Face Mesh V2 wskazuje Apache-2.0. Pakiet zawiera kilka modeli; przy ich przepakowywaniu lub zmianie źródła trzeba zachować warunki i oznaczenia każdego składnika, nie wywodzić licencji modelu wyłącznie z licencji biblioteki JS. |
| EfficientDet Lite0 | Zewnętrzny model detekcji `efficientdet_lite0/float16/1/efficientdet_lite0.tflite` z `storage.googleapis.com/mediapipe-models/`. [Rodzina modeli i warunki wydawcy](https://www.kaggle.com/models/tensorflow/efficientdet), [dokumentacja Object Detector](https://developers.google.com/edge/mediapipe/solutions/vision/object_detector). | Odrębny składnik TensorFlow/Google, zachowujący własne warunki. Nie jest objęty wyłącznym zastrzeżeniem aplikacji. Przy redystrybucji należy sprawdzić warunki dokładnego artefaktu i dołączyć wymagane informacje. |

Modele i biblioteka detekcji są pobierane przez aplikację oddzielnie. Sam plik HTML nie zawiera ich binariów. Dołączenie ich w przyszłości do paczki offline wymaga zachowania ich pełnych licencji i informacji dostawcy. Ta lista nie udziela praw do znaków Google, MediaPipe, TensorFlow ani do usług CDN.

## Narzędzia Node.js i środowisko rozwoju

| Składnik bezpośredni | Zastosowanie | Licencja i prawa |
|---|---|---|
| sharp 0.35.5 | Przetwarzanie obrazów w narzędziach Node/CLI i benchmarkach; nie jest osadzony w HTML. [Projekt](https://github.com/lovell/sharp). | Apache-2.0; Lovell Fuller i współtwórcy. [Tekst](licenses/APACHE-2.0.txt). |
| Playwright 1.63.0 | Testy przeglądarkowe; nie jest częścią silnika HTML. [Projekt](https://github.com/microsoft/playwright). | Apache-2.0; Microsoft Corporation. Zachować także [oryginalny NOTICE](licenses/Playwright-NOTICE.txt), w tym informację o Puppeteer. |
| Prettier 3.9.9 | Formatowanie źródeł; nie jest częścią aplikacji HTML. [Projekt](https://github.com/prettier/prettier). | MIT; James Long i współtwórcy. [Pełna licencja z oznaczeniem autorów](licenses/MIT-prettier.txt). |

To wykaz bezpośrednich zależności, nie pełny wykaz wszystkich zależności przechodnich i plików dostarczanych z Node, przeglądarką lub pakietami. Instalowane pakiety zachowują własne LICENSE/NOTICE/THIRD-PARTY-NOTICES. Nie wolno usuwać ich przy dystrybucji tych pakietów.

W szczególności binaria sharp korzystają z **libvips i dalszych bibliotek o odrębnych licencjach**, w tym LGPL. Jeżeli dystrybucja obejmuje narzędzia Node lub natywne binaria, trzeba oddzielnie spełnić obowiązki tych licencji, w tym wymagania dotyczące odpowiednich źródeł i możliwości podmiany biblioteki, gdy mają zastosowanie. Niniejszy dokument nie jest deklaracją, że zamknięta licencja aplikacji zastępuje te obowiązki. Zobacz [sharp](https://sharp.pixelplumbing.com/), [libvips](https://github.com/libvips/libvips) i pliki licencyjne faktycznie dystrybuowanych pakietów. Nie dodajemy `node_modules` ani przeglądarki do repozytorium czy pliku HTML.

## Generator referencyjny

`drakarah/paintbynumbersgenerator` służy do benchmarków jako osobno pobierana implementacja referencyjna. Zamrożona wersja: `8c717508798525cca25548f1fb52e73025f0661a`; pliki i sumy kontrolne określa `benchmark/reference-version.json`. `benchmark/fetch-reference.cjs` pobiera także oryginalną licencję. Katalog pobrania `benchmark/reference/` jest ignorowany przez Git i nie jest dołączany przez build aplikacji.

- [Projekt](https://github.com/drakarah/paintbynumbersgenerator).
- Licencja MIT, oryginalna linia `Copyright (c) 2018` nie wskazuje nazwiska; zachowana bez dopisywania autora.
- [Pełny tekst tej licencji](licenses/MIT-reference.txt).

Prawa do tego generatora pozostają przy jego uprawnionych. Dokument nie zmienia jego licencji, nie ustanawia wyłączności na jego kod i nie jest certyfikatem pochodzenia każdej historycznej linijki własnego projektu. W razie włączenia fragmentu cudzego kodu należy zachować jego właściwe oznaczenia przy tym fragmencie i w dystrybucji.

## Zdjęcia, palety i wyniki

- Zdjęcia publicznego benchmarku zachowują indywidualne licencje wskazane w [benchmark/ATTRIBUTION.md](benchmark/ATTRIBUTION.md) i `benchmark/manifest.json`, m.in. CC BY, CC BY-SA, CC0 lub domenę publiczną. Wymagania atrybucji i ShareAlike dla właściwych materiałów i ich pochodnych nie znikają po przetworzeniu zdjęcia. Zamknięta licencja kodu ich nie zastępuje.
- Prywatne zdjęcia referencyjne, pliki klientów, projekty i lokalne wyniki nie są udostępniane tą licencją. Ich przetwarzanie i wykorzystanie wymaga odpowiednich uprawnień.
- `palettes/default.json` zawiera autorski, syntetyczny zestaw 150 kolorów roboczych, generowany w CIELAB przez `scripts/generate-default-palette.cjs`. To orientacyjne kolory ekranowe, nie katalog ani pomiary fizycznych farb konkretnego producenta. Prywatne palety użytkownika są importowane lokalnie i nie są częścią fabrycznego zestawu repozytorium.
- Własnościowe warunki programu nie przyznają Uprawnionemu praw do wszystkich obrazów wyjściowych i nie ustanawiają licencji open source dla samego generatora.

Pełne teksty licencji w katalogu `licenses/` są zachowane jako teksty źródłowe; opis po polsku ma charakter informacyjny i ich nie zastępuje. Data sprawdzenia wymienionych składników: 19 października 2026 r. Przy zmianie zależności, modeli lub sposobu dystrybucji należy ponownie sprawdzić ich warunki.
