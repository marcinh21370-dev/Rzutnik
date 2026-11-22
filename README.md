# Rzutnik CAD

Zdjęcie rysunku technicznego → bryła 3D → gotowy skrypt **AutoCAD (AutoLISP, `.lsp`)** albo **Autodesk Fusion (Python)**.

Claude odczytuje rysunek (widoki, wymiary, metodę rzutowania), buduje model z operacji CSG, a aplikacja deterministycznie generuje z niego oba skrypty, liczy bryłę (Manifold), pokazuje podgląd 3D i porównuje render modelu z rysunkiem.

Instrukcja wideo: [`docs/Rzutnik_instrukcja.mp4`](docs/Rzutnik_instrukcja.mp4)

## Funkcje
- import zdjęć (także z telefonu), automatyczny kadr do rysunku, prostowanie perspektywy („Prostuj”)
- odczyt i model w jednym etapie + porównanie renderu z rysunkiem (z możliwością cofnięcia)
- operacje: box, cyl, wedge, prism (z łukami), rotate, move, union, subtract, intersect, fillet, hole (z pogłębieniem), chamfer, pattern (kołowy/liniowy), mirror
- skrypt AutoLISP w stylu „płaskim” (SHOWHIST 1, VSEDGES 0) i skrypt Fusion z pełną historią na osi czasu
- podgląd 3D z krokami budowy, nakładka zdjęcia, weryfikacja, eksport ZIP i PDF A4

## Struktura
| Ścieżka | Zawartość |
|---|---|
| `src/core.js` | model CSG, normalizacja, generatory AutoLISP i Fusion, geometria obrazu |
| `src/csg.js` | obliczanie bryły (Manifold, zapasowo BSP) |
| `src/lisp.js` | interpreter AutoLISP (import `.lsp`) |
| `src/ai.js` | prompty dla Claude i odczyt odpowiedzi |
| `src/app.js`, `src/viewer.js`, `src/index.html`, `src/style.css` | interfejs i podgląd 3D (three.js) |
| `dist/rzutnik.html` | gotowa aplikacja w jednym pliku |
| `test/` | testy silnika, atrapa Fusion API, testy przeglądarkowe |

## Budowanie i testy
```bash
npm install
npm run build        # → dist/engine.js, pub/index.html (= dist/rzutnik.html)
npm test             # testy silnika
```
Testy porównujące skrypty `.lsp` używają symulatora `lsp_check.py` (zmienna `LSP_CHECK`); testy przeglądarkowe (`test/*.py`) wymagają Playwright i Chrome.

Analiza zdjęć przez Claude działa, gdy aplikacja jest otwarta jako artefakt w claude.ai (dostęp do Claude przez `window.claude`). Bez tego działa podgląd, import `.lsp`/`.json` i generowanie skryptów.
