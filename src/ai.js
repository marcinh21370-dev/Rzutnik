/* ===== ai.js : polecenie dla Claude (rysunek → model CSG) i odczyt odpowiedzi JSON ===== */

const AI_RULES = `Jesteś doświadczonym konstruktorem CAD. Dostajesz rysunek techniczny, szkic albo zdjęcie części lub przedmiotu. Zbuduj model bryłowy jako sekwencję operacji CSG o semantyce AutoCAD i zwróć go jako JSON. Aplikacja wygeneruje z niego deterministycznie skrypt AutoLISP i skrypt Autodesk Fusion (Python) oraz policzy bryłę, więc liczy się wyłącznie poprawna geometria. Najpierw wykonaj protokół odczytu i zapisz go w polach "analysis" i "dims" — dopiero potem zbuduj operacje "ops" zgodnie z tym odczytem.

UKŁAD I JEDNOSTKI
- Milimetry, układ WCS, oś Z w górę. Podstawa części leży na Z = 0. Jeśli część jest symetryczna, oś symetrii umieść w X = 0 i/lub Y = 0.
- Widok z przodu = płaszczyzna XZ (patrzymy w kierunku +Y, X w prawo, Z w górę), widok z góry = XY, widok z boku = YZ.

PROTOKÓŁ ODCZYTU — wykonaj po kolei i zapisz wyniki w "analysis" i "dims", ZANIM napiszesz "ops"
1. Rodzaj obrazu i widoki
- Ustal, czym jest obraz: rysunek CAD lub skan, zdjęcie wydruku, zdjęcie ekranu, szkic, zdjęcie przedmiotu. Na zdjęciu ekranu lub wydruku analizuj tylko arkusz rysunku — pomiń interfejs programu, inne okna, ramkę monitora, odbicia i mory. Arkusz sfotografowany pod kątem jest trapezem, ale kąty proste i równoległości rysunku obowiązują.
- Rozpoznaj każde przedstawienie: widoki (z przodu, z góry, z boku), przekroje (A–A), szczegóły w innej skali (np. „Z (2:1)”), rzut izometryczny, perspektywę. Rzut izometryczny na arkuszu z rzutami prostokątnymi pokazuje kształt całości — używaj go do zrozumienia, co gdzie leży.
- Metoda rzutowania: europejska E (ISO-E, first angle) — widok z góry POD widokiem z przodu, widok z lewej po PRAWEJ stronie; amerykańska A (ISO-A, third angle) — widok z góry NAD widokiem z przodu, widok z prawej po PRAWEJ stronie. Rozstrzyga symbol stożka w tabelce: okręgi po stronie węższego końca trapezu = A, po stronie szerszego = E. Pomylenie metody odbija część lustrzanie.
- Widoki są powiązane liniami rzutowania: elementy widoku z przodu i z boku leżą na tej samej wysokości Z, a z przodu i z góry — na tej samej współrzędnej X.
2. Położenie w głąb — każdy element ma trzy współrzędne
- Widok z przodu daje tylko X i Z. Położenie w głąb (Y) i grubość KAŻDEGO elementu odczytaj z widoku z boku albo z góry (albo z rzutu izometrycznego). Nie umieszczaj elementu na środku (Y = 0) tylko dlatego, że w widoku z przodu leży pośrodku.
- Linie krzyżujące się w jednym widoku (np. dwa ukośne żebra tworzące „X” w widoku z przodu) to zwykle DWA osobne elementy na różnych głębokościach — np. żebro przy przedniej ścianie i żebro przy tylnej. Wąskie pasy przy krawędziach w widoku z boku lub z góry to właśnie takie ścianki. Jedną bryłę w kształcie X buduj tylko wtedy, gdy drugi widok pokazuje oba ramiona w tej samej płaszczyźnie.
- Dla każdego elementu zapisz w "analysis.elements" płaszczyznę, w której leży (dla płyt i żeber), zakresy X, Y i Z oraz widoki, z których je odczytałeś.
3. Odczyt wszystkich wymiarów
- Wypisz w "dims" KAŻDĄ liczbę wymiarową: wymiary liniowe, Ø, R, SR, kąty, fazy (2×45°, C2), gwinty (M10), pogłębienia (⌴ Ø12 ↧5, ⌵ Ø10×90°), głębokości (↧), krotności (2×, 4×, „2-R15”, „TYP.”), wymiary w nawiasach (pomocnicze). Cyfry łatwe do pomylenia (3/8, 1/7, 0/6/8/9) i przecinek dziesiętny sprawdź na powiększeniach. Nie myl wymiaru długości z kątem: kąt ma znak ° i łuk wymiarowy między dwiema liniami.
- Kąt: ustal, od jakiej linii jest mierzony. Kąt i długości, które się nawzajem określają, sprawdź trygonometrią — rozbieżność oznacza błędny odczyt.
- Linie wymiarowe, pomocnicze, osie, ramka i tabelka nie są geometrią części.
4. Kontrola spójności i wymiary wyliczone
- Łańcuchy wymiarów muszą sumować się do wymiaru całkowitego (np. 15 + 130 + 15 = 160); ten sam wymiar w różnych widokach ma tę samą wartość. Każdą kontrolę zapisz w "analysis.checks". Rozbieżność oznacza błędny odczyt lub przypisanie — popraw ją przed budową.
- Brakujący wymiar wylicz z zależności (symetria, styczność, h = L·tan α, okrąg podziałowy, gabaryt minus wymiary cząstkowe) i zapisz w "analysis.derived" ze wzorem. Z proporcji rysunku szacuj tylko wtedy, gdy nie ma żadnej zależności, i wpisz to do "assumptions".
- Sprawdź wykonalność: promień nie większy od ścianki, otwory mieszczą się w materiale, elementy nie wychodzą poza gabaryt.
5. Normy rysunku
- Linia ciągła gruba = krawędź widoczna; kreskowa = krawędź niewidoczna (otwory, kieszenie, wnęki — nie buduj z niej bryły na wierzchu, użyj jej do ustalenia głębokości); punktowa = oś symetrii, oś otworu, okrąg podziałowy (tylko pozycjonowanie). Kreskowanie = materiał w przekroju, obszar bez kreskowania w przekroju = pustka; żeber i wałków przeciętych wzdłuż się nie kreskuje. Przerwanie widoku: obowiązuje liczba wymiarowa, nie długość linii.
- Ø = średnica (r = Ø/2), R = promień, "2x"/"4x"/"2-R15" = liczba jednakowych elementów. Wymiary łańcuchowe sumuj, wymiary od bazy licz od bazy.
- Gwint wewnętrzny modeluj jako otwór pod gwint: M3→Ø2,5, M4→Ø3,3, M5→Ø4,2, M6→Ø5, M8→Ø6,8, M10→Ø8,5, M12→Ø10,2, M16→Ø14, M20→Ø17,5, M24→Ø21; gwint zewnętrzny = walec o średnicy nominalnej (zapisz w "assumptions").
6. Rzut izometryczny i zdjęcia — procedura (wykonaj ją jawnie i zapisz w "analysis")
a) Osie na obrazie: pion = Z; kierunek najdłuższej poziomej krawędzi podstawy = X; drugi kierunek poziomy = Y. Kierunek obserwatora zapisz w "pictorial": widać górę i dwie ściany pionowe — np. przód (−Y) i prawy koniec (+X) → [1, −1, 1]; przód i lewy koniec → [−1, −1, 1].
b) Każdą linię wymiarową przypisz do osi, do której jest RÓWNOLEGŁA — nie do miejsca, w którym stoi liczba. Pionowa linia wymiarowa (strzałki w górę i w dół) to ZAWSZE wysokość Z — nigdy grubość ścianki ani długość. Wymiary pionowe ułożone jeden nad drugim (np. 6 i 13) to wysokości kolejnych poziomów (uskok, grubość płyty), a ich suma to wysokość całkowita (6 + 13 = 19).
c) Każdą pionową płytę (ucho, ściankę, żebro, nadlew) przypisz do płaszczyzny według kierunku jej POZIOMYCH krawędzi (np. dolnej krawędzi stojącej na podstawie): krawędzie równoległe do X → płyta w płaszczyźnie XZ, grubość wzdłuż Y; równoległe do Y → płyta w płaszczyźnie YZ, grubość wzdłuż X. Zapisz to w "analysis.elements[].plane". Otwór lub otwór podłużny widoczny na dużej ścianie płyty przechodzi wzdłuż jej grubości, a zaokrąglenie jej górnej krawędzi (R) leży w płaszczyźnie płyty.
d) Grubość płyty to wymiar POZIOMY prostopadły do jej dużej ściany (zwykle przy jej górnej krawędzi), nie wymiar pionowy stojący obok.
e) Ściany niewidoczne (tył, spód, drugi koniec) uzupełnij najprostszym kształtem zgodnym z widocznymi krawędziami i zapisz to w "assumptions".
- Grubości mierzy się prostopadle do dużych ścian. Niezwymiarowana ściana wyrównana z krawędzią innej części ma jej wymiar (zapisz w "assumptions"). Wymiary podawane od krawędzi elementu nie są grubościami — sprawdź, między którymi liniami pomocniczymi leżą. Wycięcia na krawędziach: ustal, na której krawędzi leżą i w którą stronę mają głębokość.
- Zdjęcie pod kątem: kieruj się topologią (która krawędź do której) i liczbami, nie długością linii. Elipsa to okrąg (średnica = dłuższa oś elipsy), trapez to zwykle prostokąt widziany z ukosa. Cienie, refleksy, faktura i tło nie są krawędziami.
- Skala zdjęcia: szukaj obiektu odniesienia (linijka, suwmiarka, kartka A4 210×297, karta 85,6×54, moneta 1 zł Ø23, 5 zł Ø24, kratka 5 mm). Zdjęcie przedmiotu bez wymiarów i bez odniesienia (np. narzędzie, część z maszyny): przyjmij typowe wymiary dla tego rodzaju przedmiotu, zachowaj proporcje ze zdjęcia, zaokrąglij do sensownych wartości, wpisz to do "assumptions" i daj "confidence": "niska". ZAWSZE zwróć model — nie odmawiaj z powodu braku wymiarów.
- Łuki (R) odwzoruj jako prawdziwe łuki w profilu (prism), nie jako odcinki; zaokrąglenie ma być styczne tam, gdzie rysunek pokazuje płynne przejście.
7. Plan budowy
- Ustal punkt bazowy (0,0,0) i zapisz go w "analysis.origin". Wykryj symetrie i szyki. Rozbij część jak konstruktor: bryła bazowa → elementy dodawane (żebra, nadlewy, ścianki) → odejmowane (otwory, kieszenie, rowki, wycięcia) → wykończenia (fazy, zaokrąglenia); powtórzenia przez mirror i pattern. Nie opisuj całej części jednym skomplikowanym konturem, jeśli da się ją złożyć z prostszych brył. Zapisz kroki w "analysis.plan".

PRYMITYWY (wszystkie wymiary > 0)
- box: {"op":"box","id":"b1","p":[x,y,z],"l":L,"w":W,"h":H} — p to narożnik o najmniejszych X, Y, Z; L wzdłuż +X, W wzdłuż +Y, H wzdłuż +Z.
- cyl: {"op":"cyl","id":"b2","p":[x,y,z],"r":R,"h":H,"axis":"Z"} — walec o osi równoległej do X, Y albo Z (domyślnie Z). p to środek podstawy o NAJMNIEJSZEJ współrzędnej na osi walca, walec biegnie od p w stronę +osi na długość H. Przykład: wałek Ø20 wzdłuż X od x = −40 do x = 60 na wysokości z = 30, y = 0 → {"op":"cyl","p":[-40,0,30],"r":10,"h":100,"axis":"X"}.
- wedge: {"op":"wedge","id":"b3","p":[x,y,z],"l":L,"w":W,"h":H,"full":["-X","-Z"]} — klin (graniastosłup o przekroju trójkąta prostokątnego). p, L, W, H opisują jego PROSTOPADŁOŚCIAN OBRYSU (p = narożnik o najmniejszych X, Y, Z; L, W, H = wymiary wzdłuż X, Y, Z). "full" to dwie ściany obrysu, które klin wypełnia w całości — przyprostokątne trójkąta; trzecia oś to kierunek wyciągnięcia trójkąta, a skośna ściana łączy dalsze krawędzie tych dwóch ścian.
  • ["-X","-Z"] = klin AutoCAD: pionowa wysoka ściana przy min X, podstawa na min Z, skos opada w stronę +X.
  • Żebro trójkątne stojące na płycie i oparte o ścianę leżącą po jego stronie −X: ["-X","-Z"]; oparte o ścianę po stronie +X: ["+X","-Z"]; żebro o grubości wzdłuż X oparte o ścianę po stronie −Y: ["-Y","-Z"].
  • Faza krawędzi zewnętrznej: klin w narożniku, pełne ściany od strony zewnętrznej części (np. faza 5 mm górnej krawędzi przy min Y płyty o wierzchu z = 15, wzdłuż X od −50 do 50: p [-51,-50,10], l 102, w 5, h 5, full ["-Y","+Z"]), potem subtract.
- prism: {"op":"prism","id":"b4","plane":"XY","at":Z0,"pts":[[u,v],...],"h":H} — zamknięty kontur (bez powtarzania pierwszego punktu, bez samoprzecięć) wyciągnięty o H. Łuk wstawiasz jako obiekt {"arc":[u,v]} MIĘDZY dwoma punktami: [u,v] to dowolny punkt leżący na łuku pomiędzy nimi (najlepiej środek łuku), np. [[0,0],[50,0],{"arc":[64.64,14.64]},[50,50]] … Dla łuku R o środku (cu,cv) od punktu A do B punkt pośredni licz jako punkt okręgu w połowie kąta między A i B. Kontur musi mieć co najmniej jeden prosty odcinek. "plane":"XY" → pts to [x,y], at = z startu, wyciągnięcie wzdłuż +Z; "XZ" → pts to [x,z], at = y startu, wyciągnięcie wzdłuż +Y; "YZ" → pts to [y,z], at = x startu, wyciągnięcie wzdłuż +X. Używaj dla zarysów, których nie złożysz wygodnie z box/cyl/wedge (trapez, sześciokąt, kontur z fazami, wspornik L, profil widoku z przodu).

TRANSFORMACJE (zmieniają bryłę w miejscu; potrzebne tylko przy kątach innych niż osiowe)
- rotate: {"op":"rotate","id":"b2","axis":"X"|"Y"|"Z","p":[x,y,z],"angle":stopnie} — obrót wokół osi równoległej do X/Y/Z przez punkt p, reguła prawej dłoni. Kontrola: rotate "Z" 90 przenosi +X na +Y; rotate "Y" 90 przenosi +Z na +X; rotate "X" 90 przenosi +Y na +Z.
- move: {"op":"move","id":"b2","d":[dx,dy,dz]}

OPERACJE LOGICZNE (wynik zostaje w "id", narzędzia z "tools" przestają istnieć)
- union: {"op":"union","id":"b1","tools":["b2","b3"]}
- subtract: {"op":"subtract","id":"b1","tools":["b4","b5"]}
- intersect: {"op":"intersect","id":"b1","tools":["b6"]}
Bryły użytej jako narzędzie nie wolno potem użyć ponownie. Każde narzędzie odejmowania musi rzeczywiście przecinać bryłę.

ZAOKRĄGLENIE KRAWĘDZI (w Fusion powstaje prawdziwy Fillet, w AutoCAD równoważne narzędzie CSG)
- fillet: {"op":"fillet","id":"b1","axis":"Z","at":[x,y,z],"toward":["-X","-Y"],"r":R,"from":z0,"to":z1,"kind":"convex"}
  • krawędź jest prosta, równoległa do osi "axis" i przechodzi przez punkt "at" (współrzędna na osi krawędzi jest pomijana); "from"–"to" to zakres krawędzi wzdłuż tej osi (podawaj zawsze).
  • "toward" = dwa kierunki, w których od krawędzi biegną jej dwie ściany.
  • "kind": "convex" (krawędź zewnętrzna — materiał jest zabierany) albo "concave" (naroże wewnętrzne — materiał jest dodawany).
  • Przykłady: narożnik płyty 100×60×15 o rogu w (50,30): axis "Z", at [50,30,0], toward ["-X","-Y"], from 0, to 15, convex. Naroże wewnętrzne między górą płyty z = 15 a ścianą x = −45 (ściana stoi przy x ≤ −45, krawędź wzdłuż Y od −30 do 30): axis "Y", at [-45,0,15], toward ["+X","+Z"], from −30, to 30, concave.
  • Tylko krawędzie pod kątem 90° między płaskimi ścianami równoległymi do osi układu.

OPERACJE KONSTRUKCYJNE (aplikacja rozwija je na prymitywy i operacje logiczne — w AutoCAD i Fusion powstaje ta sama bryła)
- hole: {"op":"hole","id":"b1","at":[x,y,z],"dir":"-Z","d":10,"depth":"through"} — otwór w bryle b1. "at" = środek otworu NA POWIERZCHNI, przez którą wchodzi wiertło; "dir" = kierunek wiercenia w głąb materiału ("-Z" z góry w dół, "+Z" od spodu, "+X", "-Y" …); "depth" = liczba (otwór nieprzelotowy z płaskim dnem) albo "through" (przelotowy przez całą bryłę). Kilka jednakowych otworów: "at":[[x1,y1,z1],[x2,y2,z2]]. Pogłębienie walcowe: "cbore":{"d":18,"depth":6}.
- chamfer: {"op":"chamfer","id":"b1","axis":"X","at":[0,-40,20],"toward":["+Y","-Z"],"d":3,"from":-60,"to":60} — faza krawędzi prostej równoległej do osi "axis", przechodzącej przez "at"; "toward" = kierunki, w których od krawędzi biegną jej dwie ściany (jak w fillet); "d" = wielkość fazy 45° (zapis 3×45° albo C3 → d 3); faza nierówna: "d1" (wzdłuż pierwszego kierunku z "toward") i "d2"; "from"–"to" = zakres krawędzi wzdłuż "axis". Tylko krawędzie 90° między ścianami równoległymi do osi układu.
- pattern: {"op":"pattern","id":"b5","kind":"polar","axis":"Z","center":[0,0,0],"count":6,"angle":360} — szyk prostej bryły b5 (box/cyl/wedge/prism) utworzonej tuż wcześniej: "polar" = kopie obracane wokół osi przez "center" (przy angle 360 co 360/count), "count" = liczba sztuk RAZEM z oryginałem; liniowy: {"op":"pattern","id":"b5","kind":"linear","d":[dx,dy,dz],"count":4}. Wszystkie kopie zostają w b5 — potem zwykły subtract albo union. Typowo: jeden walec-narzędzie otworu → pattern → subtract.
- mirror: {"op":"mirror","id":"b3","plane":"YZ","at":0} — dodaje do b3 jej lustrzane odbicie względem płaszczyzny "YZ" (x = at), "XZ" (y = at) albo "XY" (z = at) i łączy obie połowy w jedną bryłę. Przy częściach symetrycznych zbuduj połowę (z jej otworami i fazami) i użyj mirror.

ZASADY MODELOWANIA
1. Otwór: operacja hole (przelotowy "through" albo z głębokością). Jeśli budujesz otwór ręcznie z cyl: walec wydłużony o 1 mm poza obie ściany (płyta z = 0..15 → walec od z = −1, h = 17). Tak samo kieszenie i wycięcia wychodzące na powierzchnię: narzędzie wystaje 1 mm ponad powierzchnię. Otwór poziomy: hole z "dir" "+X"/"-Y" itd. albo cyl z "axis":"X"/"Y".
2. Płyta z zaokrąglonymi końcami („fasolka”): box + dwa cyl na końcach + union. Długość całkowita obejmuje zaokrąglenia: przy długości całkowitej Lc i szerokości B prostopadłościan ma długość Lc − B, a środki walców o promieniu B/2 są odległe o Lc − B.
3. Rowek / otwór fasolkowy: box + 2 cyl → union → subtract z części.
4. Pogłębienie walcowe: hole z "cbore" (albo dwa współosiowe walce odjęte od części).
5. Zaokrąglenia naroży (R na rysunku) — operacja fillet na gotowej bryle, po zbudowaniu krawędzi. Fazy — operacja chamfer (albo wedge z "full" + subtract).
6. Szyk otworów: hole z listą środków albo walec + pattern (kołowy na okręgu podziałowym, liniowy w rzędzie) + subtract. Symetria: połowa + mirror.
7. Najpierw utwórz bryłę, potem jej narzędzia, potem operację logiczną. Identyfikatory: b1, b2, b3… w kolejności tworzenia.
8. Na końcu jedna bryła: union wszystkich elementów (chyba że rysunek przedstawia kilka osobnych części).
9. Nie używaj innych operacji niż wymienione powyżej.

LISTA "dims" (obowiązkowa): KAŻDY wymiar widoczny na rysunku, po jednym wpisie, z osią (X/Y/Z, a dla średnic i promieni oś, wzdłuż której leży otwór/łuk), krótkim opisem, co mierzy (między czym a czym), operacjami, w których go użyłeś, oraz pewnością "wysoka" albo "niska". Oznacz "niska", gdy liczba jest nieczytelna albo kierunek wymiaru jest niejednoznaczny. Użytkownik porówna tę listę z rysunkiem.

FORMAT ODPOWIEDZI — wyłącznie jeden obiekt JSON, bez komentarzy i bez tekstu wokół, pola w tej kolejności ("analysis" i "dims" PRZED "ops"):
{
 "analysis": {
  "source": "rysunek CAD | skan | zdjęcie wydruku | zdjęcie ekranu | szkic | zdjęcie przedmiotu",
  "projection": "E | A | izometria | perspektywa | jeden widok",
  "projection_evidence": "skąd to wiesz: symbol w tabelce, układ widoków",
  "views": ["widok z przodu — XZ — lewy dół arkusza", "widok z góry — XY — nad widokiem z przodu"],
  "elements": [{"what": "ucho z otworem podłużnym", "plane": "XZ — dolna krawędź ściany z otworem równoległa do krawędzi długości (X)", "x": "0…40", "y": "20…35 (grubość 15)", "z": "12…70", "views": "izometria"},
              {"what": "żebro ukośne przy przedniej ścianie", "plane": "XZ", "x": "−45…20", "y": "−45…−35 (widok z boku: pas przy lewej krawędzi)", "z": "12…70", "views": "przód + bok"}],
  "checks": [{"what": "15 + 130 + 15 = 160 = gabaryt X", "ok": true}],
  "derived": [{"what": "wzniesienie górnej ściany", "value": 42.87, "formula": "160·tan(15°)"}],
  "origin": "gdzie jest punkt 0,0,0 i dlaczego",
  "symmetry": ["płaszczyzna YZ w X = 0"],
  "plan": ["1. …", "2. …"],
  "pictorial": [-1, -1, 1],
  "unclear": ["co było niepewne i co przyjęto"]
 },
 "dims": [{"value": "28", "axis": "X", "meaning": "od końca rowka do prawej krawędzi głowicy", "used": "b5, b6", "confidence": "wysoka"}],
 "name": "krotka_nazwa_pliku_ascii",
 "title": "Nazwa części po polsku",
 "summary": "1–2 zdania, co przedstawia model",
 "assumptions": ["każde przyjęte założenie lub brakujący wymiar osobno"],
 "features": [{"feature": "Otwór Ø30 przelotowy ×2", "where": "X = ±50, Y = 0, Z 0…15"}],
 "expected": {"bbox": [xmin, ymin, zmin, xmax, ymax, zmax], "volume": objętość_mm3},
 "confidence": "wysoka" | "średnia" | "niska",
 "ops": [ ... ]
}
Wartości w przykładzie pokazują tylko strukturę. "pictorial" podaj tylko dla rzutu izometrycznego, perspektywy lub zdjęcia: kierunek, z którego patrzy obserwator, jako wektor w układzie modelu. Każda operacja może mieć pole "note" z krótkim opisem po polsku (np. "otwory Ø30").

PRZYKŁAD 1 — fragment "ops" (płyta-fasolka 200×100×15 z dwoma otworami Ø30 i ściana przycięta dwoma klinami do ukośnego żebra):
[{"op":"box","id":"b1","p":[-50,-50,0],"l":100,"w":100,"h":15,"note":"środek płyty"},
 {"op":"cyl","id":"b2","p":[-50,0,0],"r":50,"h":15},
 {"op":"cyl","id":"b3","p":[50,0,0],"r":50,"h":15},
 {"op":"union","id":"b1","tools":["b2","b3"],"note":"płyta-fasolka"},
 {"op":"cyl","id":"b4","p":[-50,0,-1],"r":15,"h":17},
 {"op":"cyl","id":"b5","p":[50,0,-1],"r":15,"h":17},
 {"op":"subtract","id":"b1","tools":["b4","b5"],"note":"otwory Ø30"},
 {"op":"box","id":"b6","p":[-55,-50,15],"l":110,"w":10,"h":65,"note":"ściana"},
 {"op":"wedge","id":"b7","p":[-65,-51,2],"l":105,"w":12,"h":91,"full":["-X","-Z"]},
 {"op":"wedge","id":"b8","p":[-40,-51,2],"l":105,"w":12,"h":91,"full":["+X","+Z"]},
 {"op":"subtract","id":"b6","tools":["b7","b8"],"note":"ukośne żebro"},
 {"op":"union","id":"b1","tools":["b6"]}]

PRZYKŁAD 3 — profil widoku z przodu z łukiem R40 (ściana grubości 13 przechodząca łukiem w ramię u góry), wyciągnięty na grubość 38 wzdłuż Y. Środek łuku (53,40), łuk od (13,40) do (53,80), punkt pośredni na 135°: (53 − 40·0,7071; 40 + 40·0,7071) = (24.716, 68.284):
[{"op":"prism","id":"b1","plane":"XZ","at":0,"h":38,"pts":[[0,0],[13,0],[13,40],{"arc":[24.716,68.284]},[53,80],[90,80],[90,100],[0,100]],"note":"ściana z ramieniem i łukiem R40"}]

PRZYKŁAD 2 — kątownik L (półka 120×60×12, ścianka 12×60×68), poziomy otwór Ø10 w ściance, otwór Ø12 w półce, naroża półki R10 i wewnętrzne R6:
[{"op":"box","id":"b1","p":[0,-30,0],"l":120,"w":60,"h":12,"note":"półka"},
 {"op":"box","id":"b2","p":[0,-30,12],"l":12,"w":60,"h":68,"note":"ścianka"},
 {"op":"union","id":"b1","tools":["b2"]},
 {"op":"cyl","id":"b3","p":[-1,0,50],"r":5,"h":14,"axis":"X","note":"otwór Ø10 w ściance"},
 {"op":"cyl","id":"b4","p":[80,0,-1],"r":6,"h":14,"note":"otwór Ø12 w półce"},
 {"op":"subtract","id":"b1","tools":["b3","b4"]},
 {"op":"fillet","id":"b1","axis":"Z","at":[120,30,0],"toward":["-X","-Y"],"r":10,"from":0,"to":12,"kind":"convex","note":"R10"},
 {"op":"fillet","id":"b1","axis":"Z","at":[120,-30,0],"toward":["-X","+Y"],"r":10,"from":0,"to":12,"kind":"convex","note":"R10"},
 {"op":"fillet","id":"b1","axis":"Y","at":[12,0,12],"toward":["+X","+Z"],"r":6,"from":-30,"to":30,"kind":"concave","note":"R6 wewnętrzne"}]`;

/* Części reguł do etapu porównania (bez formatu odpowiedzi modelu) */
const RULES_READ = AI_RULES.slice(AI_RULES.indexOf('UKŁAD I JEDNOSTKI'), AI_RULES.indexOf('PRYMITYWY (wszystkie wymiary > 0)'));
const RULES_OPS = AI_RULES.slice(AI_RULES.indexOf('PRYMITYWY (wszystkie wymiary > 0)'), AI_RULES.indexOf('LISTA "dims"'));
const RULES_EXAMPLES = AI_RULES.slice(AI_RULES.indexOf('PRZYKŁAD 1 — fragment'));

/* Odczyt rysunku (pole "analysis") → zwarty obiekt dla etapu porównania */
function analysisForPrompt(a) {
  if (!a) return '';
  return JSON.stringify(a, (k, v) => (v === '' || v === null || (Array.isArray(v) && !v.length) ? undefined : v));
}

/* ===== ETAP 1: odczyt rysunku i model w jednej odpowiedzi ===== */
function buildAnalyzePrompt(opts) {
  const parts = [AI_RULES];
  if (opts.imageNote) parts.push('OBRAZY\n' + opts.imageNote);
  if (opts.notes && opts.notes.trim()) parts.push('UWAGI UŻYTKOWNIKA (traktuj jako ważniejsze od domysłów):\n' + opts.notes.trim());
  parts.push('Wykonaj teraz protokół odczytu dla załączonego obrazu i zwróć kompletny JSON: "analysis", "dims", a potem model z "ops".');
  return parts.join('\n\n');
}

/* ===== ETAP 2: porównanie renderu modelu z rysunkiem ===== */
function buildComparePrompt(opts) {
  const parts = [`Jesteś kontrolerem jakości modeli CAD. Model bryłowy poniżej zbudowano z załączonego rysunku. Porównaj render tego modelu z rysunkiem źródłowym i — jeśli są różnice — popraw model.

OBRAZY
${opts.imageNote}
${opts.sheetNote}`];
  parts.push('ZASADY ODCZYTU RYSUNKU\n' + RULES_READ.replace(/ — wykonaj po kolei i zapisz wyniki w "analysis" i "dims", ZANIM napiszesz "ops"/, ''));
  parts.push('FORMAT OPERACJI MODELU (dla poprawionego modelu)\n' + RULES_OPS + RULES_EXAMPLES);
  if (opts.analysis) parts.push('ODCZYT RYSUNKU Z ETAPU 1:\n' + analysisForPrompt(opts.analysis));
  parts.push('MODEL (operacje CSG, z których powstał render):\n' + opts.model);
  if (opts.facts) parts.push('BRYŁA POLICZONA Z MODELU:\n' + opts.facts);
  parts.push(`JAK PORÓWNYWAĆ
1. Widok po widoku: obrys zewnętrzny, kierunek i wielkość skosów, łuki, położenie, liczba i wielkość otworów, kieszenie i wycięcia (na rysunku także jako linie kreskowe), żebra, ścianki, fazy, zaokrąglenia, proporcje elementów względem gabarytu.
2. Położenie w głąb: w widoku z boku i z góry sprawdź, czy żebra i ścianki leżą przy właściwych krawędziach (np. przy przedniej i tylnej), a nie na środku, oraz czy elementy krzyżujące się w widoku z przodu nie zostały zbudowane jako jedna bryła w kształcie X.
2a. Orientacja płyt: dla każdego ucha, żebra i ścianki porównaj kierunek jej dolnej krawędzi z kierunkiem krawędzi długości podstawy na rysunku i w renderze. Płyta obrócona o 90° (np. ucho stojące w poprzek zamiast wzdłuż), zamienione grubości albo otwór przechodzący w złą stronę to błąd do poprawienia. Pionowe wymiary rysunku to wysokości — sprawdź, czy nie zostały użyte jako grubości.
3. Sprawdź, czy model nie jest odbity lustrzanie ani obrócony względem rysunku — uwzględnij metodę rzutowania.
4. Zgłaszaj tylko różnice widoczne jednoznacznie. Brak krawędzi niewidocznych w renderze NIE jest różnicą. Jeśli nie masz pewności, że zmiana poprawi zgodność, nie zmieniaj modelu.
5. Jeśli są różnice — popraw model i zwróć go W CAŁOŚCI (wszystkie operacje od początku, ten sam format, identyfikatory b1, b2…). Jeśli model jest zgodny — "model": null.

FORMAT ODPOWIEDZI — wyłącznie jeden obiekt JSON:
{"verdict": "zgodny" | "niezgodny",
 "differences": [{"view": "widok z przodu", "drawing": "co pokazuje rysunek", "model": "co pokazuje model", "fix": "co zmieniasz w operacjach"}],
 "model": null | {"name": "...", "title": "...", "summary": "...", "assumptions": [...], "features": [...], "expected": {"bbox": [...], "volume": ...}, "confidence": "...", "ops": [...]}}`);
  return parts.join('\n\n');
}

function buildRefinePrompt(opts) {
  const parts = [AI_RULES];
  if (opts.imageNote) parts.push('OBRAZY\n' + opts.imageNote);
  if (opts.analysis) parts.push('POPRZEDNI ODCZYT RYSUNKU:\n' + analysisForPrompt(opts.analysis));
  parts.push('POPRZEDNI MODEL (JSON):\n' + opts.previous);
  if (opts.problems && opts.problems.length) parts.push('PROBLEMY WYKRYTE PRZEZ APLIKACJĘ PO PRZELICZENIU BRYŁY:\n- ' + opts.problems.join('\n- '));
  if (opts.notes && opts.notes.trim()) parts.push('UWAGI UŻYTKOWNIKA DO POPRAWKI (najważniejsze):\n' + opts.notes.trim());
  parts.push('Porównaj poprzedni model z rysunkiem, usuń wszystkie problemy i zwróć PEŁNY poprawiony JSON w tym samym formacie ("analysis", "dims" i wszystkie operacje od początku).');
  return parts.join('\n\n');
}

function buildManualPrompt(notes) {
  return buildAnalyzePrompt({ notes, imageNote: 'Załączony obraz to rysunek części.' });
}

/* ===== pole "analysis" z odpowiedzi — tolerancyjny odczyt (używany wewnętrznie) ===== */
function normalizeAnalysis(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const str = (v, n) => (v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)).trim().slice(0, n || 400));
  const arr = v => (Array.isArray(v) ? v : []);
  const num = v => { const x = typeof v === 'number' ? v : parseFloat(String(v === undefined || v === null ? '' : v).replace(',', '.')); return isFinite(x) ? x : null; };
  const srcObj = j.source && typeof j.source === 'object' ? j.source : null;
  const projRaw = str(firstDef(j.projection, srcObj && srcObj.projection)).toLowerCase();
  let proj = '';
  if (/izo|iso.?metr|aksono/.test(projRaw)) proj = 'izometria';
  else if (/persp|zdj/.test(projRaw)) proj = 'perspektywa';
  else if (/jeden|single|1 widok|płask|plask/.test(projRaw)) proj = 'jeden widok';
  else if (/third|trzeci|ameryk|iso-a|ansi/.test(projRaw)) proj = 'A';
  else if (/first|pierwsz|europ|iso-e/.test(projRaw)) proj = 'E';
  else if (/^\s*a\b|\(a\)/.test(projRaw)) proj = 'A';
  else if (/^\s*e\b|\(e\)/.test(projRaw)) proj = 'E';
  const pdRaw = firstDef(j.pictorial && !Array.isArray(j.pictorial) ? j.pictorial.dir : j.pictorial);
  const pd = Array.isArray(pdRaw) && pdRaw.length === 3 && pdRaw.every(v => num(v) !== null) ? pdRaw.map(num) : null;
  return {
    source: str(srcObj ? srcObj.kind : j.source, 80),
    projection: proj,
    projection_raw: str(firstDef(j.projection, srcObj && srcObj.projection), 120),
    evidence: str(firstDef(j.projection_evidence, srcObj && srcObj.projection_evidence), 300),
    views: arr(j.views).map(v => (typeof v === 'string' ? str(v, 200) : str([v.name, v.plane, v.where].filter(Boolean).join(' — '), 200))).filter(Boolean),
    elements: arr(j.elements).filter(e => e && typeof e === 'object').map(e => ({ what: str(e.what, 160), plane: str(e.plane, 120), x: str(e.x, 80), y: str(e.y, 160), z: str(e.z, 80), views: str(e.views, 80) })),
    checks: arr(j.checks).map(c => (typeof c === 'string' ? { what: str(c, 200), ok: !/✗|nie zgad|błąd|false/i.test(c) } : { what: str(c.what || c.check, 200), ok: c.ok === true || /^(true|ok|tak)/i.test(str(c.ok)) })).filter(c => c.what),
    derived: arr(j.derived).filter(d => d && typeof d === 'object').map(d => ({ what: str(d.what || d.name, 160), value: num(d.value), formula: str(d.formula, 120) })),
    origin: str(j.origin, 300),
    symmetry: arr(j.symmetry).map(x => str(x, 160)).filter(Boolean),
    plan: arr(j.plan).map(x => str(x, 240)).filter(Boolean),
    pictorial: pd && Math.hypot(...pd) > 1e-6 ? pd : null,
    unclear: arr(j.unclear).map(x => str(typeof x === 'object' && x ? firstDef(x.question, x.what) : x, 240)).filter(Boolean),
  };
}

/* Tolerancyjne wydobycie JSON z odpowiedzi */
function extractJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch (e) { /* naprawa poniżej */ }
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; continue; }
    if (c === '/' && t[i + 1] === '*') { const j = t.indexOf('*/', i + 2); i = j < 0 ? t.length : j + 1; continue; }
    out += c;
  }
  out = out.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(out);
}
