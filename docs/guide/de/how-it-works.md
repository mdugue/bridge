# So funktioniert der Stadtspaziergang

*English: [How the city walker works](../en/how-it-works.md)*

Diese Seite erklärt ohne Vorwissen in Geodaten oder 3D-Grafik, was du
siehst, wenn du den Viewer öffnest, woher das alles kommt und wie viel
davon „echt“ ist. Begriffe in **Fettschrift** stehen im
[Glossar](./glossary.md).

## Was du siehst

Ein stilisiertes, begehbares 3D-Modell der Dresdner Innenstadt: fünfzehn
Kacheln zu 2 km × 2 km auf beiden Elbseiten, 10 km × 6 km, mit der
historischen Altstadt, Innerer und Äußerer Neustadt, der Johannstadt, der
Friedrichstadt, Löbtau und Pieschen im Westen, dem Hauptbahnhof und dem
Großen Garten im Süden und elbaufwärts vorbei an der
Waldschlößchenbrücke bis Blasewitz, Loschwitz und zum Blauen Wunder. Du
startest tief über der Elbe nahe der Carolabrücke, mit Blick auf die
Altstadt-Silhouette, und kannst auf Straßenniveau gehen oder über die
Dächer fliegen.

Dresden ist die Referenzstadt, die diese Seiten beschreiben. Derselbe
Viewer kann andere deutsche Städte zeigen, deren Vermessungsämter die Daten
veröffentlichen (Leipzig, Meißen, Grimma, Hamburg, München, Berlin, Unna
sind vorbereitet); die Startseite listet jede Stadt, mit der eine
Bereitstellung gebaut wurde, jede unter ihrer eigenen Adresse (`/dresden`,
`/leipzig`, …).

Nichts wird installiert, nichts über dich gespeichert, und kein Server
berechnet das Bild. Dein Browser lädt vorbereitete Dateien, während du dich
bewegst — etwa 6 MB je Kachel in voller Detailstufe, etwa 97 MB, wenn du
jede Ecke der fünfzehn Dresdner Kacheln besuchst (95 MB auf einem Handy) —,
und deine eigene Grafikkarte zeichnet jedes
Bild, mit Hilfe einer Bibliothek namens **three.js**.

Der Look ist absichtlich nicht fotorealistisch. Es ist ein weiches,
pastelliges „Aquarell auf Papier“: Gebäude sind matte Tonvolumen, der Boden
ist nach Nutzung eingefärbt statt mit Luftbildern beklebt, und über dem
ganzen Bild liegt ein feines Papierkorn. Das ist eine gestalterische
Entscheidung, dokumentiert in den
[Art-Direction-Notizen](../../transformations.md).

## Das Ganze in einem Bild

```mermaid
flowchart LR
  A["Offene Geodaten<br/>(Sachsen + OpenStreetMap)"] --> B["Einmal offline aufbereitet<br/>durch den Betreiber"]
  B --> C["Kleine Dateien je Kachel<br/>im Repository"]
  C --> D["Beim Build verpackt<br/>(3D Tiles, Dateinamen mit Fingerabdruck)"]
  D --> E["Dein Browser<br/>streamt, was die Kamera sieht"]
  E --> F["Deine Grafikkarte<br/>zeichnet die Stadt"]
```

Jede Station dieses Bildes ist in [Der Weg der Daten](./data-journey.md)
beschrieben, die Datensätze selbst in
[Woher die Daten kommen](./data-sources.md).

## Woraus die Szene besteht

Die Szene ist aus Schichten aufgebaut. Jede Schicht stammt aus ein oder
zwei Datensätzen, und jede ist eine Mischung aus gemessener Tatsache und
bewusster Vereinfachung.

| Schicht | Was sie zeigt | Woher sie kommt | Echt oder stilisiert? |
|---|---|---|---|
| **Gelände** | Die Form des Bodens: Flussufer, der Anstieg zur Neustadt, Dämme | Das amtliche Geländemodell mit 1 m Raster (**DGM1**) | Echte Höhen, auf einem Raster von etwa 2 m in deiner Nähe und 4 m weiter weg. Senkrechte Mauern und Treppen glättet die Quelle zu Rampen; wo OpenStreetMap eine Mauer, eine Felskante oder eine Treppe kennt, schärft das Projekt sie wieder |
| **Bodenfarben** | Straßen grau, Wege sandfarben, Wiesen salbeigrün, Wald moosgrün, Siedlung tonfarben, Felder lehmfarben, Wasser blau | Das amtliche Landschaftsmodell (**Basis-DLM**), Plätze aus **OpenStreetMap** verfeinert | Echte Klassifizierung; die Farben sind eine entworfene Pastellpalette, erst in deinem Browser aufgemalt, keine Fotos. Eine Straße im Tunnel wird nicht auf den Boden darüber gemalt. Grünstreifen, Verkehrsinseln und die Wäldchen zwischen den Fahrbahnen einer Schnellstraße sind grün statt straßengrau: Die Landnutzungskarte zählt sie zur Straße, das Infrarot-Luftbild und das Oberflächenmodell zeigen sie grün und niedrig oder bewaldet. Felder erscheinen als Ackerboden, grün, wo das Luftbild Bewuchs sieht |
| **Sportplätze** | Fußballplätze mit Mähstreifen, Tennisplätze aus Sand, Tartanbahnen mit ihren Bahnen, Basketballfelder, Beachvolleyball-Sand — jeweils mit Linien, Toren, Basketballkörben und Netzen | **OpenStreetMap** (`leisure=pitch`, `leisure=track`, mit `sport` und `surface`) | Umriss, Sportart und Belag sind, was Freiwillige erfasst haben; ohne Belag zeigt der Viewer den für die Sportart üblichen (Fußball auf Rasen, Tennis auf Sand). Die Linien sind die Standardmaße, auf die erfasste Größe skaliert, nicht vermessen; Tore und Netze sind schlichte Platzhalter, nicht die echten. Auf dem Telefon zeigen die Plätze ihre Bodenfarbe ohne Linien (Tore und Netze bleiben), am Computer ebenso die Plätze jenseits des detaillierten Bodens in der Nähe |
| **Bordsteine und Beläge** | Eine Bordsteinkante, wo Straße auf Gehweg trifft; Asphalt, Gehwegplatten, Kopfsteinpflaster oder Kies unter den Füßen; Stellplätze am Straßenrand und auf Parkplätzen; Fahrbahnmarkierungen; begrünte Höfe | Straßenränder aus dem **Basis-DLM**, Material und Parkplätze aus **OpenStreetMap** (`surface`, `parking`), das Grün aus dem Infrarot-Luftbild (**NDVI**) | Der Bordstein (eine flache 12-cm-Stufe mit Schatten) folgt der vermessenen Fahrbahnbreite; außerorts — an der Autobahn, an einer Straße, die OpenStreetMap als außerorts führt oder mit 70 km/h und mehr beschildert — steht keiner und fehlt auch seine gemalte Kante, wie an der echten Straße mit Bankett und Leitpfosten; das Material ist, was Freiwillige erfasst haben (etwa zwei Drittel der Straßen), der Rest zeigt Asphalt oder Platten als Vorgabe; die Muster sind gezeichnet, nicht fotografiert, und der Gehweg hinter dem Bordstein liegt auf Straßenniveau. An Überwegen und Zufahrten ist der Bordstein auf 3 cm abgesenkt, wo OpenStreetMap einen Überweg, einen abgesenkten Bordstein oder eine Zufahrt kennt. Zebrastreifen, Parkbuchtlinien und rote Radstreifen erscheinen nur, wo OpenStreetMap sie verzeichnet |
| **Wasser** | Die Elbe und kleinere Gewässer mit windbewegtem Wasser (glatte Stellen neben raueren, ebenso in den Brunnen) und treibendem Nebel; jedes Gewässer auf einer Höhe, weißes Wasser an Wehren, Strände und Kiesbänke als Sand | Wasserflächen aus dem Basis-DLM, auf das echte Gelände gelegt; die Farbe aus dem Luftbild | Echter Umriss und Wasserstand (wo das Geländemodell ein Gewässer auf mehreren Höhen führt, werden die tieferen Teile auf den Hauptspiegel gehoben; die Tide ist nicht dargestellt), Farbe je Gewässer aus dem Luftbild, erfundene Wellen und Gischt. Ein Bach, der verrohrt unter einer Straße oder einem Bahnhof läuft, erscheint nicht als Wasser |
| **Auf der Elbe** | Die Anlegestellen unter der Brühlschen Terrasse und die kleineren Stege — feste Stege auf Pfählen, schwimmende Pontons mit Laufsteg und Kassenhäuschen —, Buhnen und die Fährrouten als zarte gestrichelte Kielspur aus der Luft | **OpenStreetMap** (`man_made=pier`, `man_made=groyne`, `route=ferry`); die Höhe der Decks aus dem Oberflächenmodell (**DOM1**) | Echte Lage und Umrisse; die Decks liegen, wo das Oberflächenmodell sie misst, Pontons schwimmen in gemessener Höhe über der gezeichneten Flussoberfläche, und ein Steg oder eine Buhne, die unter Wasser liegt, fehlt; Häuschen, Geländer und Pfähle sind schlichte Platzhalter. Die Raddampfer fehlen: kein Datensatz hat sie |
| **Gebäude** | Jedes Gebäude mit echtem Grundriss, Höhe und Dachform | Das amtliche 3D-Gebäudemodell (**LoD2**), rund 58 000 Gebäude und Gebäudeteile in den fünfzehn Kacheln; Schornsteine, Türme, Masten, Gebäude, die jünger sind als das Modell, und Bahnsteigdächer, Carports und Unterstände, wo das Oberflächenmodell (**DOM1**) sie misst *und* **OpenStreetMap** sie benennt | Echte Geometrie. Fassaden sind bewusst glatt; Fenster gibt es in den Quelldaten nicht. Ein ergänzter Schornstein oder Turm ist eine schlichte runde Säule in der gemessenen Höhe (ein Turm, den das Modell schon zeichnet, kommt nicht doppelt dazu), ein jüngeres Gebäude ein Block — in der Höhe, die OpenStreetMap angibt, wo das Oberflächenmodell vor seiner Fertigstellung beflogen wurde (Hamburgs Überseequartier); Bahnsteigdächer, Carports und Unterstände als dünnes Dach auf Stützen, und die Überdachungen des 3D-Modells unten geöffnet; auf einem Wahrzeichen wird ein Dach, das das Modell flach zeichnet oder zu früh abschneidet, bis zur gemessenen Oberfläche ergänzt — ein Turmhelm bis zur Spitze. Wo OpenStreetMap keine Geschosse zählt, werden sie von der Traufe in der Geschosshöhe der kartierten Nachbarhäuser gezählt. Fehlende Gebäude erhalten ihre Dachform aus dem Oberflächenmodell, Schuppen und fehlende Gebäude ihre Dachfarbe aus dem Luftbild |
| **Gebäudefarben** | Dachfarben; eine leichte Tönung je Gebäude; abends ein warmes Leuchten in Läden und öffentlichen Bauten; eine kühlere, glattere Glas- oder Metallfassade | Dachfarbe aus Luftbildern (**DOP**) gemessen; Wand- und Dachfarben und Materialien aus **OpenStreetMap**, wo eingetragen (bei einem Wahrzeichen auch aus **Wikidata**); ein Gebäude ohne Eintrag übernimmt Backstein oder Putz von den erfassten Wänden ringsum; der Rest aus Gebäudeattributen abgeleitet | Dachfarben sind echt (etwa 83 % Abdeckung); eine eingetragene Farbe ist echt, aber in die Pastellpalette übersetzt; andere Wandtöne sind synthetisch |
| **Wandbilder** | Der Fürstenzug und *Der Weg der Roten Fahne* in Dresden als Zeichnungen auf ihren Wänden | Ein freies Foto aus **Wikimedia Commons**, das das ganze Bild gerade von vorn zeigt, nachgezeichnet als Federlinien über einer hellen Lasur in seinen eigenen Farben; seine Größe aus **OpenStreetMap** oder **Wikidata**; seine Wand aus dem 3D-Gebäudemodell | Das Bild folgt einem echten Foto, Linien und Farben aus ihm berechnet, als Lasur auf der Wand, sodass Licht und Schatten der Wand darüber liegen; wo es hängt, ist berechnet, und wie hoch es beginnt, ist angenommen, wo OpenStreetMap es nicht sagt |
| **Bäume und Hecken** | Einzelbäume mit Kronen in gemessener Höhe, durchs Jahr: kahl im Winter, Blattaustrieb Ende April, Herbstfarben im Oktober; Hecken und Baumreihen | Das Stadtbaumkataster (Standort, Höhe, Krone, Stamm, Art) und, wo es keinen Baum führt, die in **OpenStreetMap** kartierten Bäume; sonst Baumpositionen und -höhen aus der Differenz von Oberflächenmodell (**DOM1**) und Geländemodell; Reihen aus dem Basis-DLM, ihre Bäume dort, wo das Oberflächenmodell ihre Kronen zeigt; das Jahr von den Pflanzenbeobachtern des Deutschen Wetterdienstes (**DWD**); Grünfärbung aus dem Infrarot-Luftbild (**NDVI**; in München, dessen Luftbild kein Infrarot hat, aus seinen sichtbaren Farben) | Katasterbäume sind gemessen und folgen ihrer Art: eine Linde färbt sich früh und buttergelb, eine Eiche spät und rostbraun und behält den Winter über braunes Laub, ein Ginkgo wirft sein Laub binnen Tagen ab. Die Termine sind typische Werte, keine Beobachtungen dieses Jahres — Dresdens Jahr, für jede andere Stadt um einige Tage verschoben, wie ihr Klima früher oder später ist —, und die Herbstfarben sind die Pastelltöne der Szene, keine Fotos. Kiefern stehen mit hoher, flacher Krone auf langem Stamm, Eiben als breiter Busch; nur Fichten, Tannen, Lebensbäume und Verwandte sind Kegel. Hamburgs Kataster kennt keine Höhen: Sie kommen aus Gattung und Stammdicke, gelernt an den Katastern Dresdens und Leipzigs. Städte ohne Kataster zeigen die in OpenStreetMap kartierten Bäume, so hoch, wie das Oberflächenmodell sie misst. Die Bäume einer Baumreihe stehen dort, wo das Oberflächenmodell ihre Kronen zeigt, so hoch wie gemessen; hohe Bäume setzen ihre Krone höher an und lassen die Fahrbahn frei. Rebzeilen laufen, wie das Luftbild sie zeigt. Bei den übrigen Bäumen sind Position und Höhe gemessen, die Art unbekannt: Sie folgen dem Jahr eines allgemeinen Laubbaums — aber eine Krone im Nadelwald, oder eine, die im Mischwald auf einem vor dem Laubaustrieb geflogenen Luftbild noch grün ist, ist ein Nadelbaum: Sie bleibt das ganze Jahr grün und steht als Kegel, oder als Kiefer, wo ihre gemessene Krone oben flach ist. Hecken bleiben grün |
| **Straßenlampen** | Laternen an Straßen, Plätzen und auf Brücken | **OpenStreetMap**; in Dresden, Grimma, Meißen und Unna auch die Laternen, die ihm fehlen, gefunden in Straßenfotos bei **Mapillary**; die Masthöhe aus dem **Oberflächenmodell (DOM1)** | Echte Positionen (eine Laterne aus den Straßenfotos ein paar Meter ungenau), eine Laterne auf einer Brücke auf deren Fahrbahn, eine Wandleuchte, wo OpenStreetMap sie an einer Wand verzeichnet, an ihrem Arm an der Fassade oder, wo kein Haus nah ist, an der tieferen Seite einer Terrassenmauer; die Masten einer Straße so hoch, wie das Oberflächenmodell sie dort misst (an einer Hauptstraße 8–12 m, in einer Nebenstraße 5 m), sonst 5 m; ein Mast ab 7 m, oder einer, der als Peitschenmast eingetragen ist, hält seine Leuchte an einem Ausleger zur nächsten Fahrbahn hin — wohin er reicht, ist berechnet, seine Länge angenommen |
| **Stadtmöbel** | Sitzbänke, Picknicktische, Papierkörbe, Fahrradbügel, Poller, Briefkästen, Wartehäuschen und Haltestellenschilder, Litfaßsäulen, Ampeln, Hydranten, Straßenuhren, Trinkbrunnen, Fahnenmasten mit ihren Fahnen im Wind | **OpenStreetMap**; wohin eine Bank blickt, aus ihrer eingetragenen Richtung, sonst zum nächsten Weg oder zur nächsten Straße | Echte Positionen (ein Poller in seiner eingetragenen Höhe; auf einer Brücke auf deren Fahrbahn); ein weiches, abstrahiertes Modell je Art in den Pastelltönen der Szene — wie Figuren eines Architekturmodells. Nur wenige Bänke sagen, wohin sie blicken, die meisten sind zum nächsten Weg gedreht — meist, nicht immer richtig. Ampeln sind an der Haltlinie auf der Fahrbahn eingetragen und werden deshalb an den Bordstein versetzt (auf einer Brücke an den Bordstein der Fahrbahn auf ihrem Deck); ihre Lampen bleiben dunkel (es gibt keinen Verkehr zu regeln). An Fußgängerampeln steht an jedem Bordstein ein Signal; über eine Straße mit drei oder mehr Fahrstreifen hängt die Ampel an einem Ausleger, und vor einer Kreuzung wird sie hinter ihr wiederholt. Ein Papierkorb hat seine eingetragene Farbe, sonst die der Stadt, wo die meisten eingetragenen übereinstimmen (Hamburgs Rot). Eine Bank am Wasser blickt aufs Wasser. Die Plakate an den Litfaßsäulen sind Farbflächen, keine echten Plakate. Die Zeiger einer Straßenuhr zeigen die Uhrzeit der Szene |
| **Spielplätze** | Die Spielplatzfläche als heller Sandboden, mit ihren Schaukeln, Rutschen, Klettergerüsten, Sandkästen und Wippen als weiche, einfarbige Pastell-Skulpturen | **OpenStreetMap** (der Umriss und jedes darauf eingetragene Gerät); auf einem ohne Geräte erfassten Spielplatz das Oberflächenmodell (**DOM1**) | Echter Umriss und echte Positionen; es stehen die eingetragenen Geräte; auf einem ohne Geräte erfassten Spielplatz steht, was das Oberflächenmodell dort misst (1,2–4 m hohe Objekte, die kein Baum sind), als Schaukel oder Klettergerüst — gemessen, nicht erfunden, die Art aber geschätzt |
| **Brunnen und Denkmäler** | Brunnenbecken mit stillem Wasser und durchscheinenden Wasserglocken; Statuen, Gedenksteine und Säulen | Lage und amtliche Namen aus dem Basis-DLM; Beckenumrisse und die kleineren Brunnen aus OpenStreetMap; die Form der Skulptur aus dem Oberflächenmodell (**DOM1**) | Echte Lage und Umrisse. Eine Skulptur ist ihr gemessener Körper, zu Ton geglättet — richtige Größe und Silhouette, keine Details; wo nichts messbar war, eine abstrakte Markierung. Die Wasserglocken, ihre sanfte Bewegung und die Nachtbeleuchtung sind entworfen. Die sächsischen Befliegungen fanden statt, als die Brunnen leer und ihre Figuren winterlich eingehaust waren; eine solche Einhausung wird erkannt und stattdessen als abstrakte Markierung gezeichnet (Albertplatz). Hohe Säulen und Obelisken stehen in ihrer gemessenen Höhe (Mariensäule, Friedensengel), andere ungemessene Denkmäler in der daneben gemessenen Höhe, zu ihrem Platz oder zur nächsten Straße gewandt. Trinkbrunnen sind klein. Die Wasserglocken laufen von Mitte April bis Ende Oktober |
| **Bahn und Brücken** | Gleise auf ihren Schwellen, Schotterbetten, die Oberleitung über elektrifizierten Gleisen, Brückendecks mit Bögen, Pfeilern oder Stützen, Bahnsteige; die Standseilbahnen auf ihrem Hang und der Träger der Schwebebahn auf seinen Portalstützen | **OpenStreetMap** (jedes Gleis einzeln, seine Elektrifizierung und Oberleitungsmasten, Bahnsteige und ihre Höhe, ob eine Brücke eine Bogenbrücke ist); Basis-DLM (Brücken, und Gleise, wo OpenStreetMap keine kartiert; in Hamburg und Berlin, die keines veröffentlichen, OpenStreetMap); Gelände- und Oberflächenmodell (Deckhöhen und -breiten) | Echter Verlauf, echte Deckhöhen und -breiten; das Tragwerk ist vereinfacht. Die Höhe eines Gleises folgt nicht jeder Unebenheit des Geländemodells, sondern einer geglätteten Gradiente, wie Gleise gebaut werden: nicht steiler als 4 % (Straßenbahn 8 %), jeder Neigungswechsel ausgerundet — nur eine Standseilbahn steigt mit ihrem Hang, die Loschwitzer bis 29 %, der Meißner Schrägaufzug 65 %; das Gelände unter dem Gleisbett ist darauf gelegt, mit Böschungen daneben. Auf einem Gleis liegt nichts: Eine Bahnsteigkante hält 1,65 m Abstand zur Gleismitte, wie es die Eisenbahn-Bau- und Betriebsordnung verlangt, und ein Bauwerk, das das Kataster unter den Gleisen führt, endet am Gleisbett. Balken-, Fachwerk- und Seilbrücken haben offene Stahlgeländer; steinerne Bogenbrücken behalten ihre Steinbrüstung. Die Oberleitung hängt an den Masten, die OpenStreetMap kartiert, sonst an Masten und Quertragwerken in regelmäßigem Abstand. Der Träger einer Einschienenbahn läuft gerade über eine Senke, mindestens 5,5 m über dem Gelände für die Wagen, die unter ihm hängen, auf einer Portalstütze alle 8 m; seine Höhe und der Abstand der Stützen sind vom Viewer angenommen, nicht gemessen, und seine Wagen werden, wie die der Standseilbahnen, nicht gezeichnet. Was unter der Erde verläuft — U-Bahn, Tunnelstrecken in der Innenstadt, unterirdische Bahnsteige —, wird nicht gezeichnet |
| **Straßenbahn** | Straßenbahngleise in ihrem Bett — Schienen bündig in der Straße, auf Rasen oder auf Schotter —, darüber der Fahrdraht jedes Gleises, die Masten und die über die Straße gespannten Querseile, an denen er hängt; die Haltestellenschilder auf den Bahnsteigen | **OpenStreetMap** (`railway=tram` mit seiner Spurweite, `power=catenary_mast`, die Gebäudeumrisse); das Gleisbett aus der Landnutzungskarte und dem Infrarot-Luftbild (ein Gleis durch eine gepflasterte Straße oder einen Platz liegt bündig darin) | Echte Gleislage und Masten; die Höhe als geglättete Gradiente, das Gelände unter dem Bett darauf gelegt (wie bei der Bahn). Das Gleisbett ist abgeleitet, nicht eingetragen; welcher Mast welchen Draht hält, der Durchhang und die Querseile zwischen den Fassaden enger Straßen (wo kein Mast eingetragen ist) sind aus der Geometrie rekonstruiert; wo kein Mast eingetragen ist und keine Fassade nah ist, halten Masten am Straßenrand (oder zwischen den Gleisen, wo der Mittelstreifen breit ist) den Draht, aus der Landnutzungskarte rekonstruiert. Bahnen fahren nur in der Datenebene *Straßenbahnen (Fahrplan)*, nach Fahrplan |
| **Mauern** | Die Brühlsche Terrasse und andere Stütz- und Stadtmauern, Garten- und Parkmauern, Felskanten, Kaimauern | OpenStreetMap-Linien mit ihren eingetragenen Höhen und Materialien; die Höhe einer Mauer ohne Angabe aus dem Oberflächenmodell (**DOM1**); eine Kaimauer, wo das Geländemodell (**DGM1**) steil aus dem Wasser steigt und kein Rasen wächst (OpenStreetMap kennt wenige) | Echte Lage; die eingetragene Höhe, sonst die, die das Oberflächenmodell entlang der Mauer misst, sonst eine Standardhöhe; Stein, Backstein, Beton, Metall oder Holz in einem gedämpften Ton, wie eingetragen oder wie die meisten eingetragenen Mauern der Stadt; eine freistehende Mauer steht so hoch über dem Boden, eine Stützmauer reicht bis an den Boden, den sie hält. Die Dicke einer freistehenden Mauer ist angenommen |
| **Treppen** | Freitreppen wie die neben dem Italienischen Dörfchen oder die vom Schlossplatz zur Brühlschen Terrasse, als einzelne Stufen | OpenStreetMap (`highway=steps`: Lage, Breite, Stufenzahl; ohne Breitenangabe reicht eine Treppe von Mauer zu Mauer, wenn der Hang dazwischen ansteigt); Höhe von Fuß und Kopf aus dem Geländemodell | Echte Lage und Höhe; Stufenzahl eingetragen oder aus der Höhe geschätzt (16 cm je Stufe). Die Brühlsche Terrasse steht auf Kasematten und fehlt im Geländemodell; dort geben die eingetragenen Stufen die Höhe vor, und die Terrassenfläche aus OpenStreetMap wird auf diese Höhe angehoben |
| **Sonne, Schatten und Himmel** | Sonnenlicht für beliebiges Datum und Uhrzeit; blaue Stunde, goldene Stunde, Nacht | Aus Kalender, Uhr und Dresdens Breitengrad berechnet; das Himmelslicht und die fernen Schatten aus Gelände- und Gebäudemodell, jenseits der Kacheln die Hügel am Horizont, bis 10 km, aus einem weltweiten Höhenmodell (**Copernicus GLO-30**) | Astronomisch korrekter Sonnenstand; die Farben sind entworfen |
| **Atmosphäre** | Entfernungsdunst, Talnebel in tiefem Gelände, Flussnebel, Tiefenfärbung, Papierkorn | Im Browser berechnet; der Talnebel liest die echte Geländehöhe und sammelt sich so tief, wie das Tal ist, in dem die Stadt liegt, seinen Rand aus demselben weltweiten Höhenmodell in 5 km gelesen (tief im Dresdner Elbtal, flach im ebenen Hamburg) | Künstlerisch |

## Wie ein Besuch abläuft

Die Szene wird nicht auf einmal geladen, und sie muss nie ganz geladen
sein. Die Stadt ist in 2-km-Kacheln geschnitten, und der Viewer **streamt**
sie: Er lädt, was die Kamera sehen kann, in deiner Nähe detailliert und
weiter weg gröber, und kann loslassen, was du weit hinter dir gelassen
hast. Das erste Bild braucht nur die Kachel, auf der du startest; der
Ladebildschirm zeigt, wie der Rest eintrifft:

```mermaid
flowchart LR
  subgraph P1["Phase 1 — bis die Szene begehbar ist"]
    direction LR
    a["Gebäude deiner Kachel"] --> b["Gelände deiner Kachel"] --> c["Sonne und Schatten"]
  end
  subgraph P2["Phase 2 — nachgeladen, während du schon gehst"]
    direction LR
    d["Bäume, Lampen, Gleise und Mauern<br/>deiner Kachel"] --> e["Die Kacheln um dich herum<br/>nah detailliert, fern grob"]
  end
  P1 --> P2
```

Phase 1 endet, wenn der Ladebildschirm *begehbar* meldet: Der Vorhang löst
sich auf, und du kannst dich bewegen. Phase 2 läuft im Hintergrund weiter;
eine kleine Pille oben im Bild zählt die eintreffenden Stufen mit. Solange
noch nicht alles um dich herum da ist, ist der Horizont absichtlich
dunstig, damit die fehlenden Kacheln nicht als Abbruchkante wirken. Danach
geht das Streamen einfach weiter, während du dich bewegst: Eine ferne
Kachel zeigt ihre Gebäude auf grobem Gelände und bekommt ihre Bäume,
Lampen, Gleise und Mauern, sobald du nah genug für das detaillierte
Gelände bist.

## Was echt ist und was nicht

Jede Angabe im Viewer trägt eines von vier Abzeichen; was sie bedeuten und
wo welches gilt, steht ausführlich in
[Wie der Viewer zu einer Angabe kommt](./methods.md). Kurz:

`❝ übernommen` **aus amtlichen Vermessungen und Registern:**
Geländehöhen, Gebäudegrundrisse, -höhen und Dachformen, Landnutzung,
Gewässerumrisse, Gleisverläufe, Brückenumrisse, Standort, Art und Maße der
Straßenbäume aus dem Baumkataster.

`❝ übernommen` **von Freiwilligen beigetragen (OpenStreetMap):**
Straßenlampen, Bänke und andere Stadtmöbel, Spielplätze, Bahnsteige,
Bahn- und Straßenbahngleise einzeln mit ihren Oberleitungsmasten,
Stützmauern mit Höhen, Hauseingänge,
Fassadenfarben und -materialien, wo eingetragen, der Tragwerkstyp von
Brücken, womit Straßen und Gehwege belegt sind. Die Vollständigkeit schwankt
von Straße zu Straße.

`= berechnet` **mit einer festen Formel aus Messwerten:** die Höhe der Bäume
ohne Kataster und der Brückendecks, die Höhe der Katasterbäume in Hamburg
(aus Gattung und Stamm), Dachfarben, Wiesen- und Laubgrün, Himmelslicht und
Horizont, der Sonnenstand und alle Schatten.

`◎ erkannt` **durch Mustererkennung — kann sich irren:** die Bäume ohne
Kataster und die der Baumreihen und Obstwiesen (an Kronenspitzen in der
Oberfläche), Schuppen und Lauben (im Laserscan), neu gemessene Dächer,
Schornsteine, Türme und Gauben, Bahnsteigdächer, Carports und Unterstände,
Bögen und Fachwerke über Brücken, wie breit ein Brückendeck ist, welcher Laden zu welchem Gebäude gehört, welches
Gebäude ein Wahrzeichen ist und der Fensterrhythmus der Häuser, die
Straßenfotos gesehen haben.

`≈ angenommen` **für den Look gestaltet oder ohne Daten gesetzt:** die
Pastellpalette, Papierkorn und Vignette, die Form der Baumkronen, der
Wandton je Gebäude, Backstein oder Putz, wo nichts eingetragen ist, die
Wellen auf dem Wasser, die Steine und Platten der Belagsmuster, die Pfeiler
unter Brücken (wo das Oberflächenmodell sie nicht zeigt), die Fenster der Häuser, die kein Foto vermessen hat (der
Rhythmus eines gemessenen Nachbarn oder der des Haustyps), die warmen
Fenster und das Licht an den Fassaden nach Einbruch der Dunkelheit (dass
es ein Laden, ein öffentliches Gebäude oder ein Wahrzeichen *ist*, stimmt;
seine leuchtenden Fenster und sein Flutlicht sind erfunden).

**Gar nicht in den Daten:** wo genau jedes Fenster auf seiner Wand sitzt
(die Reihen stehen mittig darauf), die kleineren Stadtmöbel (Pflanzkübel;
Verkehrs- und Straßennamensschilder sind zu lückenhaft erfasst, um sie zu
zeigen), Fahrzeuge (Gleise und Oberleitung der Straßenbahn sind da; die
Bahnen gibt es nur als Datenebene nach Fahrplan), Menschen, Bewuchs unter
etwa 3 m und alles im Inneren von Gebäuden.

**Bewusst weggelassen:** Schrift. OpenStreetMap kennt die Namen der
Straßen und Plätze, doch der Viewer schreibt keinen davon hin — weder auf
den Boden noch als Einblendung auf dem Bildschirm: Das Kartenbild wirkt
ohne Text ruhiger.

## Bevor du aus dem Bild Schlüsse ziehst

- Die Datensätze haben **unterschiedliche Stände**. Das Gelände wurde Ende
  2024 erfasst, das Gebäudemodell im Frühjahr und Sommer 2025 erzeugt,
  Landschaftsmodell und Luftbilder haben ihre eigenen Ausgaben. Ein Haus,
  das in einem Datensatz neu ist, kann in einem anderen fehlen. Siehe die
  Stände-Tabelle in [Woher die Daten kommen](./data-sources.md#verwendete-datenstände).
- Eine Kachel ist ein 2-km-Quadrat. An den **Nahtstellen** zwischen Kacheln
  kann eine kleine Stufe oder ein Farbwechsel sichtbar sein, und weiter
  entfernte Kacheln werden mit gröberem Gelände und ohne Bäume, Lampen,
  Gleise oder Mauern gezeichnet, bis du näher kommst.
- Luftbilder schauen bei hohen Gebäuden leicht **schräg**, sodass eine
  gemessene Dachfarbe etwas Fassade enthalten kann. Die Abtastung meidet den
  Dachrand, um das zu mindern.
- Die **Art** eines Baums kennt der Viewer nur, wo das Baumkataster
  (Dresden, Hamburg, Leipzig, Berlin) oder OpenStreetMap sie nennt; sie
  bestimmt Wuchsform und Jahreszeit der Krone, die Krone selbst ist aber
  weiter aus Grundformen gebaut (`≈ angenommen`). Jeder andere Baum hat
  dieselbe generische Form, skaliert auf seine gemessene Höhe und getönt
  danach, wie grün er aus der Luft aussah.
- Das Gebäudemodell enthält für diese Kacheln **keine Brücken, Mauern oder
  Türme**, obwohl neuere Ausgaben des Produkts das könnten; deshalb werden
  Brücken und Mauern aus anderen Quellen nachgebaut.

## Wie es weitergeht

- [Woher die Daten kommen](./data-sources.md) — jeder Datensatz, wo er
  heruntergeladen wurde, was er gut kann und was nicht, die Lizenzen.
- [Der Weg der Daten](./data-journey.md) — die Stationen der Daten, was die
  eine Wahrheit ist, was ein Derivat, was der Browser tatsächlich bekommt.
- [Bedienung](./using-the-viewer.md) — Steuerung und Einstellungsfeld,
  Beschriftung für Beschriftung.
- [Wie Straßenfotos das Modell verbessern](./model-check.md) — die
  wöchentliche Prüfung, was sie geändert hat und was offen ist.
- [Glossar](./glossary.md) — die Abkürzungen.
- Für Entwickler: [docs/README.md](../../README.md) (englisch).
