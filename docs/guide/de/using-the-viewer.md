# Bedienung

*English: [Using the viewer](../en/using-the-viewer.md)*

Diese Seite geht die Bedienung Beschriftung für Beschriftung durch. Du brauchst einen Browser mit **WebGPU** (die neuere
Grafikschnittstelle: Chrome, Edge und Safari ab iOS und macOS 26 bieten
sie) und für ein flüssiges Bild eine halbwegs aktuelle
Grafikkarte. Handys werden unterstützt: Sie bekommen
automatisch ein leichteres Render-Budget.

## Eine Stadt wählen

Die Startseite (`/`) zeigt eine Karte für jede Stadt, mit der diese
Bereitstellung gebaut wurde: die Karte der Stadt in den Bodenfarben des
Viewers, ihr Bundesland, die Fläche, die sie abdeckt, und wie viele
Aussichtspunkte sie hat. Eine Karte öffnet den Viewer dieser Stadt, der
eine eigene Adresse hat — `/dresden`, `/leipzig`, … —, sodass ein Link oder
Lesezeichen direkt hineinführt. Im Viewer führt *Andere Stadt*
neben dem Namen der Stadt oben unter *Erkunden* zurück zur Startseite. Die
Startseite verlinkt außerdem die Wissensseiten (`/wissen`).

Über den Karten ordnet *Sortieren* sie. *Empfohlen* stellt Dresden an den
Anfang — die am besten gepflegte Stadt — und die übrigen nach Namen; die
anderen Ordnungen reihen nach einer Zahl, die der Build für jede Stadt
gleich gemessen hat, und jede Karte zeigt dann ihre Zahl: die meisten
Baumkronen je km² (so wie das Oberflächenmodell sie sieht), die grünste
(Wald, Wiese und Feld in der Bodenbedeckung), das meiste Wasser, die
höchsten Häuser (die Höhe des mittleren Gebäudes), die dichteste Bebauung
(der Anteil des Bodens unter einem Dach), die hügeligste (der
Höhenunterschied im Gelände), die meisten Wahrzeichen, die größte Fläche.

## Laden

Der Ladebildschirm ist ein Blatt aus Ton mit Höhenlinien: Ein
magentafarbener Ring in der Mitte weitet sich mit dem Laden, innen nimmt
der Ton Farbe an, und die gestrichelte Linie markiert, wo die Szene
begehbar wird. Darunter stehen fünf Stufen (auf dem Handy drei). Die
ersten drei (Gebäude, Gelände, Licht) enden an einem feinen magentafarbenen
Strich, ab dem die Szene *begehbar* ist: Ab da löst sich
der Vorhang auf, und du kannst dich bewegen, während die übrigen zwei
(die Umgebung im Blick, dann Bäume, Lampen, Schienen und Mauern) hinter
einer kleinen Pille oben im Bild nachladen. *Alles geladen* heißt, alles
in deinem Blick ist da – nicht die ganze Stadt. Danach lädt der Viewer
weiter, während du dich bewegst: Die Stadt wird Kachel für Kachel
gestreamt, in deiner Nähe detailliert, weiter weg grob. Dauert das einen
Moment, etwa bei einem langen Flug, zeigt ein kleiner Hinweis *Umgebung
lädt* oben im Bild (siehe
[Wie ein Besuch abläuft](./how-it-works.md#wie-ein-besuch-abläuft)).

Das Bild zeigt dasselbe: Solange die Stadt noch nachlädt, färbt sie sich
von deinem Standort aus ein. Was vollständig da ist, hat seine Farben;
hinter einer langsam atmenden magentafarbenen Linie liegt die Stadt als
ungebrannter Ton, grau und mit Höhenlinien, bis die Linie sie erreicht.
Kommt nichts mehr, läuft die Linie bis zum Horizont, und die Farben
folgen.

Schon während die Stadt lädt, kannst du oben rechts *Erkunden* öffnen und
einen Ort wählen, einen Punkt auf der Karte anklicken oder einen Snapshot
anwenden: Das Laden beginnt dann dort neu (der Ladebildschirm nennt ihn als
*Start*), und du kommst gleich dort an statt am üblichen Startpunkt mit
anschließender Reise. Sonne, Uhrzeit und Look lassen sich ebenfalls schon
einstellen; die Werkzeuge, *Sicht merken* und das Speichern eines Bildes
warten, bis die Szene steht.

## Bewegen

In der Luft hältst du die Stadt in der Hand, zu Fuß deinen Blick: Was du
anfasst, bleibt unter dem Zeiger oder dem Finger.

| Maus und Tasten | Im Flug | Zu Fuß |
|---|---|---|
| Ziehen | die Stadt verschieben | umsehen |
| Rechts ziehen, oder ziehen mit `Strg` / `⌘` | umrunden (waagerecht) und neigen (senkrecht), um die Stelle unter dem Zeiger | umsehen |
| Mausrad, zwei Finger oder Aufziehen auf dem Trackpad | zu der Stelle unter dem Zeiger hin oder von ihr weg; ganz heran: **landen** | vor und zurück, den Boden entlang; weit zurück: **abheben** |
| `+` / `−`, *Näher* / *Weiter* | dasselbe, zur Bildmitte | dasselbe, geradeaus |
| Klick | befragen, was dort steht | befragen, was dort steht |
| Doppelklick | ein Stück darauf zu | dorthin gehen |
| `W` `A` `S` `D` | fliegen | gehen |
| `↑` `↓` / `←` `→` | vor und zurück / drehen | vor und zurück / drehen |
| `Q` / `E` | umrunden, was in der Bildmitte liegt | drehen |
| `Leertaste` / `C` | steigen / sinken | – |
| `Shift` | schneller | laufen |
| `F`, *Fliegen* | landen | abheben |

| In jeder Ansicht | Wirkung |
|---|---|
| `N`, ein Klick auf den **Kompass** | nach Norden drehen |
| `Rücktaste`, *Zurück* | zur vorigen Ansicht, vor dem letzten Sprung |
| `1` – `9` | zum ersten bis neunten Ort gleiten |
| Klick auf die Minikarte (unter *Erkunden*) | dorthin gleiten (zu Fuß landest du stehend, im Flug in gleicher Höhe) |
| *Standort* | zu deinem echten Standort springen |
| `I` | befragen, was unter dem Mauszeiger steht (immersiv: in der Bildmitte) |
| `R` | Gebäude unter dem Mauszeiger abreißen (immersiv: in der Bildmitte) |
| `⌘K` / `Strg+K` | eine Eingabe für alles: Wahrzeichen anfliegen, Ansicht, Bildstil und Datenebenen umstellen, oder das Getippte an *Frag die Stadt* geben |
| `V` | zum nächsten Bildstil wechseln (Pastell → Comic → Film noir → Sin City → Papier → Strich → Schwarzplan) |
| `M`, *Modell* | in die Stadt in Parallelprojektion wechseln und zurück (siehe [Modell](#modell-die-stadt-als-planzeichnung)) |
| `Alt` + Mausrad | Brennweite (Blickwinkel enger oder weiter) |
| `Esc` | immersiven Modus verlassen |

| Finger | Im Flug | Zu Fuß |
|---|---|---|
| Ein Finger zieht | die Stadt verschieben | umsehen |
| Zwei Finger auseinander / zusammen | zur Stelle zwischen den Fingern hin oder von ihr weg; ganz heran: **landen** | vor und zurück; weit zurück: **abheben** |
| Zwei Finger drehen / gemeinsam hoch und runter | umrunden / neigen | – |
| Antippen | befragen, was dort steht | befragen, was dort steht |
| Doppeltippen | ein Stück darauf zu | dorthin gehen |
| Joystick (unten links) | – | gehen; über den Rand hinaus geschoben: laufen |
| Höhenregler (unten links) | nach oben geschoben steigen, nach unten sinken, losgelassen auf der Höhe bleiben; je weiter geschoben, desto schneller | – |
| *Live* (nur mit Kompass) | Blick und Position folgen dir und deinem Telefon, bis du es ausschaltest oder ziehst | dasselbe, auch bis du den Joystick nimmst |

Beim Gehen bleibst du in Augenhöhe auf dem Gelände und stößt an Gebäuden
und Mauern an. Auch im Flug stößt du an Fassaden, sinken kannst du nicht
tiefer als bis auf Augenhöhe über dem Boden, und über ansteigendem Gelände
hebt dich der Boden mit. In einem Gebäude oder unter der Erde landest du
nie: Ein Doppelklick auf eine Fassade, ein Snapshot oder dein Standort in
einem Haus setzt dich davor ab, in der Luft über das Dach, und ein
Gleitflug steigt über das, was auf seinem Weg steht. Jede Eingabe bricht
einen laufenden Gleitflug zu einem Aussichtspunkt ab. Am Ziel eines
Gleitflugs, den du selbst auslöst, liegt so lange ein heller Ring auf dem
Boden.

**Landen und abheben** geht ohne Knopf: Wer auf einen Platz oder eine
Fassade zoomt, kommt am Ende dort zu Fuß an; wer zu Fuß weit genug
zurückzoomt, hebt ab. Dazwischen liegt ein kleiner Widerstand, damit es
nicht aus Versehen geschieht: Ein Hinweis unten in der Bildmitte füllt sich
(*Weiter scrollen: landen*), und wer innehält, bleibt, wo er ist. Beim
Landen sucht der Viewer eine Stelle neben den Gebäuden, von der aus zu
sehen ist, worauf du gezoomt hast. Mit `F` oder *Fliegen* steigst du auf
rund 30 m und blickst leicht auf die Straße hinab, oder sinkst auf den Boden
unter dir. Während des Landens oder eines Doppeltipp-Gleitflugs kannst du
dich umsehen, ohne ihn abzubrechen. Im Flug wirst du umso schneller, je
höher du bist.

**Schwung:** Lässt du im Ziehen los, läuft die Bewegung eine Viertelsekunde
aus; jede Berührung hält sie sofort an. Wer im Betriebssystem *Bewegung
reduzieren* eingestellt hat, bekommt weder Auslaufen noch Gleitflüge noch
Kreise: Die Ansicht steht gleich am Ziel.

Rechts steht eine **Leiste** mit allen Knöpfen, jeder mit seinem Namen unter
dem Symbol; auf Telefon und Tablet steht nur das Symbol da, damit von der
Stadt mehr zu sehen ist. Oben, was etwas öffnet: *Erkunden* (die gefaltete
Karte) und *Fragen* (die Sprechblase,
[Frag die Stadt](#frag-die-stadt)). Unten, was die Ansicht bewegt: *Zurück* (sobald es eine vorige Ansicht gibt), *Standort*, *Live*,
*Fliegen* und *Modell*, der Kompass, dessen Nadel nach Norden zeigt, und am
Rechner *Näher* und *Weiter*. Auf einem quer gehaltenen Telefon und in
einem niedrigen Fenster liegt sie waagerecht, und ihr unterer Teil macht
Platz, solange *Erkunden* offen ist.

Hell oder dunkel ist die Bedienung, wie dein Gerät es eingestellt hat;
steht die Stadt in der Nacht, sind die Knöpfe über ihr immer dunkel.

*Standort* fragt den Browser nach
deinem Standort und setzt dich dort auf Augenhöhe ab, zu Fuß. Auf einem
Telefon mit Kompass schaust du danach in die Richtung, in die die Rückseite
des Telefons zeigt (liegt es flach, die Oberkante); ohne Kompass bleibt die
Blickrichtung, wie sie war. Die Genauigkeit meldet eine kurze Zeile oben —
GPS liegt in der Stadt oft 5–20 m daneben, ein Handykompass einige Grad.
Stehst du außerhalb des Gebiets, sagt ein kleines Fenster, wie weit, und
bietet an, wohin es stattdessen gehen kann: zu einem der Aussichtspunkte, zu
einer Stelle, die du auf der Karte wählst, oder du bleibst, wo du bist.
Stehst du in einer anderen Stadt, die diese Seite auch zeigt, sagt das
Fenster das zuerst und bietet an, dorthin zu springen: Ihr Viewer öffnet
sich mit dir dort, wo du stehst (die Position reist in den Parametern des
Links mit, `?at=`, und landet so im Zugriffsprotokoll des Hosters, wenn du
ihm folgst). Browser fragen dafür um Erlaubnis (iPhones auch für den
Kompass); sonst verlässt der Standort das Gerät nicht — auch nicht in einem
Absturzbericht (siehe *Wenn es abstürzt*).

*Live* erscheint, sobald dein Telefon Kompasswerte liefert (auf dem iPhone
fragt es beim ersten Antippen um Erlaubnis; am Rechner ohne Kompass gibt es
den Knopf nicht). Eingeschaltet wird die Stadt zum Fenster, das du vor dich
hältst: Drehst du dich, dreht sich der Blick mit; kippst du das Telefon,
schaust du hoch oder runter. Und gehst du los, geht die Kamera mit — sie
folgt deiner GPS-Position, sanft geglättet, damit die Streuung der Ortung
nicht ruckelt. Stehst du außerhalb des Gebiets oder gibt es keinen
Standort, folgt nur der Blick. Ein zweites Antippen, Ziehen zum Umsehen
oder der Joystick geben dir die Steuerung zurück. *Live* und *Fliegen* gehen
zusammen: Dann schwebst du wie eine Drohne über deiner Position, und der
Höhenregler oder zwei Finger auseinander und zusammen bringen dich höher
oder tiefer.

Unten zeigt eine Zeile die wichtigsten Bedienungen der Ansicht, in der du
gerade bist, bis du sie mit *Verstanden* ausblendest (zu Fuß, im Flug und im
Modell je einmal); die vollständige Tabelle bleibt unter *Erkunden › Mehr ›
Steuerung* erreichbar.

## Modell: die Stadt als Planzeichnung

`M` oder *Modell* in der Leiste wechseln ins **Modell**: die Stadt in
Parallelprojektion, so wie Städtebauer sie zeichnen. Die Ansicht fährt in einem kurzen
Dolly-Zoom zurück und wird enger, bis die Perspektive verschwunden ist;
`M` gleitet wieder dorthin zurück, wo du warst — oder, wenn du das Bild
weit verschoben hast, in eine Ansicht aus der Luft über seiner Mitte.

Eine Parallelprojektion hat einen Maßstab statt einer Entfernung: Gleiche
Längen bleiben gleich lang, wo immer sie im Bild stehen, vorn wie hinten.
Du bewegst das Blatt, nicht dich, und es bleibt parallel, was du auch
tust — näher heran ändert nur den Maßstab:

| Eingabe | Wirkung |
|---|---|
| Ziehen | das Bild verschieben (der Boden unter dem Zeiger bleibt unter ihm) |
| Mausrad / zwei Finger auseinander oder zusammen | Maßstab, um den Zeiger |
| `+` / `−` | eine Maßstabsstufe |
| Rechts ziehen oder mit `Strg` ziehen / zwei Finger drehen | drehen (unter zwei Fingern dreht sich der Boden mit ihnen); losgelassen rastet es auf die nächsten 15° |
| `Shift` + rechts ziehen | neigen (die Ansicht wird zur *Vogelschau*) |
| `Q` / `E`, *Links* / *Rechts* | um 90° drehen |
| `W` `A` `S` `D`, Pfeiltasten | das Bild verschieben |
| Doppelklick / Doppeltippen | das Bild dort zentrieren |
| `1` – `9`, *Orte*, die Minikarte | das Bild auf diesen Ort zentrieren, Maßstab und Drehung bleiben |
| Klick / antippen | befragen, wie immer |
| `F` | das Modell in den Flug verlassen |

Unten links, wo zu Fuß der Joystick sitzt, steht die **Maßstabsleiste** —
eine runde Länge in schwarzen und weißen Abschnitten, darunter der
Maßstab („1 : 2 500 bei 96 dpi“: ein Bildschirmpixel als 0,26 mm
gerechnet). Der **Kompass** in der Leiste zeigt Norden im Bild, zwischen
zwei Vierteldrehungen; ein Klick darauf dreht Norden nach oben. Die
Minikarte zeichnet den Boden, den das Bild zeigt.

Im Modell beginnt *Erkunden* mit der **Projektion**: den Ansichten,
jede Karte mit dem Würfel, den sie zeichnet:

| Ansicht | Was sie ist |
|---|---|
| *Isometrie* | die 30°-Isometrie: 35,26° geneigt, alle drei Achsen gleich verkürzt (Längen entlang ihnen × 0,816), über Eck gedreht |
| *Vogelschau* | parallel von oben, Neigung (Regler) und Drehung frei |
| *Militär* | die Militärperspektive: der Grundriss unverzerrt und maßstäblich, die Höhen senkrecht darüber — mit 30°/60° oder 45°/45° zur Blattkante, Höhen × 1 oder × ⅔ |
| *Lageplan* | senkrecht von oben, Norden oben |
| *Ansicht* | waagerecht auf die Linie durch die Bildmitte; was davor steht, ist weggeschnitten |
| *Schnitt* | dasselbe, mit schwarz gefüllt, was der Schnitt öffnet (Poché), und dem Gelände als Profil darunter |

Darunter: der aktuelle Maßstab und die Stufen 1:500 … 1:10 000 (dazwischen
zoomt es frei); *Ausschnitt mit Sockel*, der nur die Bildmitte behält und
sie auf einen dunklen Sockel stellt, wie ein aus der Stadt geschnittenes
Modell (*neu setzen* nimmt die aktuelle Mitte; er endet mit dem Modell;
beim ersten Mal steht dort kurz *Wird vorbereitet …*, während die Stadt
für den Schnitt vorbereitet wird, und sie bewegt sich dabei weiter —
Gebäude knapp außerhalb werfen ihren Schatten noch über seinen Rand;
lässt er sich nicht vorbereiten, sagt das die Zeile darunter, mit *noch
einmal versuchen*).

**Die Bäume stehen in jedem Maßstab.** Nah heran steht jeder Baum im
Bild; wo die Stadt gröber gezeichnet wird — weit hinausgezoomt, die
ganze Stadt auf einmal, oder wenn das Gerät Speicher sparen muss — steht
ein Drittel von ihnen, die Kronen breiter gezeichnet, damit ein Wald ein
Wald bleibt, jeder dort, wo sein Baum stand. Dasselbe gilt in der Ferne
zu Fuß und im Flug. Die Brücken stehen in jedem Maßstab, eine Straßenbrücke mit
ihren Gehwegen, Bordsteinen und der Fahrbahn, die steinernen in Lagen aus
behauenem Stein.

Jeder Bildstil geht im Modell; *Strich* und *Schwarzplan* sind dafür
gemacht. Tiefenschärfe, die warm/kalt-Tiefenfärbung und die Vignette ruhen
im Modell, der Entfernungsdunst öffnet sich, und der Himmel weicht dem
Papier des Stils.

**Bild speichern** (unter *Erkunden › Mehr*) speichert die aktuelle Ansicht
als PNG mit einem Legendenstreifen darunter: Nordpfeil, Maßstabsleiste,
die Ansicht und der Maßstab, den das Bild im Druck bei 300 dpi hat, Datum
und Uhrzeit und die Quellenvermerke der Daten (ihre Lizenzen verlangen
sie). Im Modell wird das Bild größer als der Bildschirm gerendert — am
Computer etwa drei Bildpixel je Bildschirmpunkt, am Telefon zwei, in
Kacheln, mit einem Schleier über der Stadt für den Moment, den es dauert;
beim Gehen und Fliegen ist es das Bild, wie du es siehst, mit den
Quellenvermerken.

## Ein Gebäude befragen

Die Stadt trägt keine Beschriftung, bis du fragst. Frag sie:
Ein **Klick** auf ein Gebäude genügt, auf einem Touchscreen ein
**Antippen**; ruht die Maus auf einem Gebäude, zeigt ein dünner, blasser
Umriss, wem die Frage gälte. `I`
fragt, was unter dem Mauszeiger steht (im immersiven Modus, der den
Zeiger ausblendet, was in der Bildmitte steht; nur dort markiert ein
Punkt die Mitte). Das Gebäude bekommt eine feine
Schraffur und eine Linie um seinen Umriss, beide in der pinken
Akzentfarbe der Bedienelemente (in den anderen Darstellungsstilen in der
Schriftfarbe des Stils), und eine Karte öffnet sich. Ein Klick ins Leere
schließt sie wieder. Neben dem Gebäude steht jetzt sein **Name** in der
Stadt selbst, solange die Frage gilt: bei einem Wahrzeichen groß, darunter
wann und von wem es erbaut, wann es wiederaufgebaut wurde und wie hoch es
ist (aus Wikidata, auch auf der Karte); bei einem benannten Gebäude mit seiner Adresse; bei
einem gewöhnlichen Haus nur die Adresse, klein; bei einem Baum, einer
Laterne oder einer Bank, was es ist. Die Buchstaben sind gebaut: ein wenig
tief, von der Sonne beleuchtet, mit eigenem Schatten, wo die Sonne
hinkommt, bis hinunter auf den Boden. Von der Straße aus
stehen sie auf dem Dach (bei einer Kirche auf dem Schiff), zur Fassade gedreht, die du am besten siehst,
oder neben dem Gebäude; steil aus der Luft
liegen sie neben ihm auf dem Boden (aus flacherem Winkel stehen sie auf,
damit sie lesbar bleiben); ganz nah stehen sie wie eine Inschrift vor seiner Fassade; von
weit nur der Name. Ein langer Name bricht auf einige Zeilen um. Er weicht aus, wenn ein anderes Gebäude ihn verdecken
oder ein Bedienfeld ihn überdecken würde (erst wenn der neue Platz eine
Weile besser bleibt), erscheint als blasse Kontur, wo
die Stadt ihn doch verdeckt, und ist in jedem Darstellungsstil anders
gesetzt — im Comic in einem gelben Erzählkasten, der das Gebäude frei lässt, im Schwarzplan, von oben
gesehen, auf dem Boden wie die Beschriftung eines Plans. Ein kleines Haus musst du
nicht genau treffen: Steht direkt unter dem Finger nichts, antwortet das
Gebäude, zu dem das meiste rund um die Stelle gehört. Auf dem Telefon ist
die Karte ein Blatt am unteren Rand: eingeklappt sagt es, was das Gebäude
ist und wo; nach oben wischen (oder *Angaben und Quellen* antippen)
zeigt den Rest, nach unten wischen klappt es ein oder schließt es —
Joystick und Leiste treten so lange zur Seite, und die Stadt
dahinter bleibt bedienbar.

Unter dem Titel steht, was du mit dem Befragten tun kannst: **Umrunden**
fliegt hin und zieht langsam einen Kreis darum, bis du etwas anfasst;
**Davorstellen** stellt dich zu Fuß davor, mit Blick darauf; **Von oben**
schaut steil hinab, mit der Umgebung; **Abreißen** nimmt ein Gebäude für
diesen Besuch aus der Stadt. *Zurück* in der Leiste bringt dich an die
Stelle davor. (Im Modell bleibt nur *Abreißen*: Dort drehst und verschiebst
du das Bild selbst.) Darunter stehen Fragen dazu an *Frag die Stadt*.

Die Karte sagt nur, was die
Daten wissen:

- den **Namen** des Gebäudes (aus OpenStreetMap) oder seine amtliche
  **Nutzung** (die ALKIS-Gebäudefunktion des Stadtmodells; bei den meisten
  Häusern ist sie als *nicht zu spezifizieren* erfasst, und genau das sagt
  die Karte),
- seine **Adresse** (OpenStreetMap),
- **Höhe** (gemessen), Traufe, **Dach**form und -neigung, Grundfläche, die
  **Geschosse**, wo OpenStreetMap sie kennt, aus wie vielen Teilen das
  Modell es zusammensetzt, ob es ein Kulturdenkmal ist oder im Erdgeschoss
  ein Laden liegt,
- seine **Kennung** im amtlichen Stadtmodell (zum Kopieren — andere
  Datensätze kennen das Gebäude unter ihr),
- und je zitiertem Datensatz eine **Quellenzeile** mit Stand und Lizenz:
  beim Stadtmodell das Modelljahr, das Jahr, in dem die Dächer gemessen,
  und das, in dem die Grundrisse erfasst wurden.

Ein Schuppen oder Gartenhaus, das der Laserscan gefunden hat, das
Stadtmodell aber nicht kennt, sagt das. Esc, × oder nach unten Wischen
schließt die Karte und nimmt die Schraffur weg; die nächste Frage gilt dem
nächsten Gebäude.
Geschätzt wird nichts: Ein Gebäude ohne erfasste Geschosse hat einfach
keine Geschosszeile.

Unter **Daten** (eingeklappt am Ende der Karte) steht, wie der Viewer das
Gebäude zeichnet, Wert für Wert: Geschosse, Material und Grundton der
Fassade, die Fenster, Sockel und Gesimse, Haustüren, Durchgänge,
Schaufenster, Gauben und Schornsteine, die Dachfarbe, das Abendlicht und ob es ein Wahrzeichen ist. Jeder
Wert nennt seine Quelle (etwa *Material Glas — OpenStreetMap ·
building:material*), trägt das Abzeichen, wie der Viewer zu ihm kam, und
verlinkt, wo es geht, auf die Stelle: die OpenStreetMap-Objekte dort, die
Straßenfotos bei Mapillary, den Wikidata-Eintrag. Hier stehen auch
Geschätztes und Angenommenes, ausdrücklich als solches markiert (*≈
angenommen*): etwa Geschosse, die aus der Höhe geschätzt sind, oder
*Geschosse: von der Traufe gezählt, in der Geschosshöhe der kartierten
Nachbarhäuser* (Quelle OpenStreetMap), oder Fenster nach dem Typ des
Hauses, wo keine Fotos sie gemessen haben. Bei einem Gebäude aus mehreren
Teilen gilt das für den angeklickten Teil.

Bäume, Denkmale und Brunnen und Brücken antworten genauso. Was du
gefragt hast, umrahmt eine weiche Linie auf einem hellen Saum (pink oder
in der Schriftfarbe des Darstellungsstils) —
entlang seines Umrisses, so wie du ihn gerade siehst, gleich breit auf
dem Bildschirm, ob nah oder fern. Beim Antippen leuchtet der Saum kurz
auf. Ein
**Straßenbaum** nennt seine Art (deutsch und botanisch), Straße und
Nummer im Stadtbaumkataster, Höhe, Krone und Stamm, soweit das Kataster
sie gemessen hat (was fehlt, bleibt weg, statt geschätzt zu werden), und
das Alter, das es verzeichnet, mit dem Datum des Eintrags. Ein
**Denkmal** nennt seinen amtlichen Namen, ein Brunnen die Form seines
Beckens; eine **Brücke** ihren Namen, Tragwerk und Hauptspannweite (aus
Wikidata, dessen Kennung du kopieren kannst), ihre Länge und die
Durchfahrtshöhe für die Schifffahrt.

Auch die **Verkehrsdaten** lassen sich befragen, solange ihre Ebene
eingeschaltet ist. Ein **Verkehrsstrom** nennt seine Straße, die
gezählten Fahrzeuge am Tag in beiden Richtungen und je Richtung (nach der
Himmelsrichtung, in die sie fahren, mit dem Anteil des Schwerverkehrs),
das Jahr und wie gezählt wurde — und wenn die Quelle beide Richtungen nur
zusammen zählt, sagt die Karte das, statt eine Aufteilung zu erfinden.
Dazu kommt ein Schätzwert für die eingestellte Uhrzeit, ausdrücklich als
Schätzung nach einem typischen Tagesgang. Eine **Radzählstelle** nennt
die Räder der letzten vollen Stunde je Richtung und wann sie gezählt
wurden. Beide Karten nennen ihre Quelle mit Lizenz.

**Mehreres auf einmal auswählen:** `Shift`+Klick (oder `Shift`+`I`) fügt
das Befragte der Auswahl hinzu, statt sie zu ersetzen; ein zweites
`Shift`+Klick auf dasselbe nimmt es wieder heraus. Auf dem Touchscreen,
der kein `Shift` hat, schaltet *Mehrere* über der Karte das um: Dann fügt
jedes Antippen hinzu. Alles Ausgewählte trägt Schraffur und Umriss
und liegt als Stapel leicht gedrehter, nummerierter Karten hinter der
offenen (auf dem Telefon als kleine Karten über dem Blatt) — ein Klick
holt eine nach vorn, das × nimmt sie heraus. Durch den Stapel blätterst
du, indem du die vordere Karte zur Seite wischst oder schnippst (sie
fliegt hinaus, die nächste rückt nach, immer rundherum), mit den Pfeilen
neben der Zählung („2 / 5“) oder mit ← und →; auf dem Telefon wischt
man quer über das Blatt. *Alle zeigen* stellt die
Kamera so, dass alles Ausgewählte im Bild ist. Jede Karte behält ihr
*Hier auch*. Bis zu acht Dinge passen in
eine Auswahl; ein neuntes verdrängt das älteste. Die Orte, die eine
Antwort von *Frag die Stadt* zeigt, sind auf dieselbe Weise ausgewählt.

**Mit Tastatur und Bildschirmleser:** Sobald das Bild stillsteht, sind
die Dinge darin, die du erreichen kannst — das Ausgewählte, die Orte der
letzten Antwort, die Stationen eines Spaziergangs, die Wahrzeichen —
eine Liste namens *Im Bild*, die `Tab` erreicht. Der Fokus zeigt einen
Ring und den Namen am Ding selbst; die Pfeiltasten gehen zum nächsten in
dieser Richtung auf dem Bildschirm, die ersten Buchstaben eines Namens
springen zu ihm, und `Enter` oder `Leertaste` befragen es wie ein Klick.
In der Liste schreiben die Buchstaben und gehen nicht. Ein
Bildschirmleser hört, wie viele Orte das Bild hält, wenn es auf andere
stehen bleibt. Bis zu 24 stehen in der Liste; eines hinter einem Haus
oder unter einer Karte fehlt.

**Die Orte der Antwort im Bild:** Jeder Ort der letzten Antwort von Frag
die Stadt, den das stehende Bild zeigt, trägt die Nummer seines Chips auf
einer Scheibe, wo er steht; ein Tipp wählt ihn aus wie der Chip. Ist der
Ort ausgewählt oder ein Wahrzeichen, trägt das die Nummer.

**Mehreres auf einmal, ein Entwurf, Modell:** Mit der Maus zieht ein
Ziehen mit gedrückter `Umschalt`-Taste ein Rechteck über das Bild; die
Orte, die es berührt, leuchten auf und kommen beim Loslassen zur
Auswahl dazu (die Stationen eines Spaziergangs sind Ansichten, keine
Dinge, und bleiben draußen). Ein geladener Entwurf zeigt in seiner Mitte
einen gestrichelten Griff: Zieh daran, und der Entwurf folgt dem Zeiger
über den Boden; in der Liste schiebt ihn `Alt` mit einer Pfeiltaste
einen Meter in diese Richtung auf dem Bildschirm (mit `Umschalt` zehn).
Im Modell zoomen `+` und `−` in der Liste um den Ort im Fokus, der
stehen bleibt, und der neue Maßstab wird angesagt.

## Frag die Stadt

*Fragen* oben in der Leiste öffnet **Frag die Stadt**: Fragen zur Stadt in
eigenen Worten („Wer hat die Frauenkirche gebaut?“, „Was steht hier vor
mir?“, „Wie sieht es hier am Abend aus?“). Die vier ersten Vorschläge sind bei jedem neuen
Gespräch neu gezogen und lesen den Moment: das Wahrzeichen, auf das du
blickst, die eingestellte Uhrzeit, die Jahreszeit oder die
Datenebenen der Stadt; der Stift oben beginnt ein neues Gespräch. Ein Sprachmodell sucht im Wissen des
Stadtmodells — Namen, Adressen, Nutzung und Höhe der Gebäude, die
Wahrzeichen mit dem, was Wikidata über sie sagt —, fliegt die Ansicht
zum Ort, stellt bei Bedarf Uhrzeit, Bildstil, Ansicht, eine Datenebene
oder einen Regler unter *Erkunden* ein — mit denselben Bedienelementen,
die du benutzt, und es sieht, was du seit der letzten Frage daran
geändert hast — und antwortet in wenigen Sätzen mit ihrer Quelle. Hat es
etwas umgestellt, sagt das ein Hinweis oben im Bild, und *Zurück zu
meiner Ansicht* bringt deine Einstellungen zurück; „wie sähe es aus …“
stellt es nur zur Probe um, mit *Übernehmen* oder *Zurück*. Hat die
Antwort ihre Orte statt deiner Auswahl ausgewählt, holt *Vorherige
Auswahl* im Hinweis deine zurück. Am Rechner blendet *Fragen* unten in der
Mitte der freien Fläche das Feld *Frag die Stadt …* ein (und wieder
aus); an bis zu drei Wahrzeichen im Bild hängt dann ein Fähnchen mit
einer Frage, die ein Klick stellt: die Kamera fliegt sofort hin, das
Fähnchen verwandelt sich ins Feld. Die Fähnchen folgen dem Blick. Geöffnet stehen über der Zeile ein paar erste Fragen.
Die Antwort erscheint als Untertitel über einem weichen Schatten,
nur die letzte; *Verlauf* im Menü (···) an der Zeile zeigt das ganze
Gespräch, die älteren Wechsel blasser. Auf dem Telefon ist die Frage ein Blatt am unteren Rand:
unten als Leiste mit dem Eingabefeld und einer Zeile, die sagt, was
gerade geschieht oder was die Antwort umgestellt hat; eine Antwort
hebt es zur halben Höhe, ganz oben zeigt es das ganze Gespräch, und
ein Tipp in die Stadt senkt es wieder. *Mehr* (···) am Eingabefeld
hat Vorlesen, ein neues Gespräch und den Schlüssel. Die Orte einer
Antwort sind in der Stadt markiert; ein Tipp auf einen davon öffnet
seine Karte als eigenes Blatt darüber, und ihr × führt zurück zur
Antwort. Über jeder Antwort
steht in einer Zeile, was es nachgeschlagen und getan hat (ein Klick
listet jeden Schritt); jede Antwort ist als *KI* gekennzeichnet, und
die Orte, die sie zeigt, sind im Text selbst Knöpfe, die hinfliegen.
Ist die Antwort fertig, steht hinter jedem Satz, dessen Zahlen, Jahre
oder Namen im Nachgeschlagenen stehen, klein die Quelle; ein Satz mit
einer Zahl, die keine Quelle hält, ist gepunktet unterstrichen: Das hat
das Modell aus sich heraus gesagt. In der Detailansicht eines Gebäudes,
Denkmals, Baums oder einer Brücke stehen zwei Fragen dazu („Erzähl mir
von diesem Gebäude.“, „Was steht daneben?“); ein Tipp fragt im
Gespräch, das Modell bekommt das Ausgewählte mit seinen Fakten, und die
Antwort steht gekürzt auch in der Karte, als „Erzählt von … (KI)“
gekennzeichnet. Die Kamera rahmt die genannten Orte selbst in den Teil
des Bildes, den keine Fläche verdeckt: was schon gut im Bild steht,
wird nur markiert, ein Gebäude zeigt sie niedrig von vorn mit der Sonne
im Rücken, mehrere Orte im Überblick, und „was sehe ich“ dreht nur den
Blick. Schaltet eine Antwort eine Datenebene ein, fliegt die Kamera
dorthin, wo man sie gut sieht (die Zählstelle mit den meisten
Radfahrern, die am stärksten befahrene Straße). Darunter steht jeder Ort
als Knopf (ein Klick fliegt hin, *Alle zeigen* zeigt sie zusammen,
solange sie nah genug beieinander liegen), bei „in der Nähe“ der
genommene Umkreis mit *enger* und *weiter*, nach einem neuen Stil,
einer Ebene oder einer Uhrzeit feste Wege (zwei andere Stile, *Wie
vorher*, *Ebene aus*, *Eine Stunde später*) und höchstens zwei
Folgefragen, die nichts wiederholen, was schon gefragt war. Die ersten
Fragen fragen nach dem, was man sieht, und nur, wo das Stadtwissen die
Antwort kennt. Fragen nach Anzahl, Rang und Abstand („Wie
viele Linden stehen hier?“, „Welches ist das höchste Gebäude?“, „Wie
weit ist es zur Kreuzkirche?“) beantwortet es, indem es im
Stadtmodell zählt, ordnet und misst — jedes LoD2-Gebäude, die Bäume
des Baumkatasters, die Brücken, die Straßenbahnhaltestellen; eine
Rangfolge steht unter der Antwort als Balken, jeder ein Knopf, der
hinfliegt. Fragen zum Verkehr („Welche Straße hier ist am stärksten
befahren?“, „Wann fährt die nächste Bahn am Postplatz?“) beantwortet es
aus der Verkehrszählung der Stadt und dem Straßenbahnfahrplan, zur
eingestellten Uhrzeit: gezählte Kfz am Tag mit dem Jahr der Zählung, für
die Stunde eine Schätzung, für die Bahnen der Fahrplan, keine
Live-Positionen. Ohne Schlüssel stehen über dem
Schlüsselfeld einige Fragen, die vorab beantwortet sind (die zum
nächstgelegenen Wahrzeichen zuerst): Ein Tipp zeigt die Antwort mit
ihren Quellen und fliegt hin, als „Vorab erzählt von … (KI)“
gekennzeichnet; jeder Satz darin steht so bei Wikidata. Es läuft mit deinem eigenen Schlüssel eines Anbieters
(Anthropic, OpenAI, Google Gemini, OpenRouter oder Vercel AI Gateway;
die Auswahl nennt je Hersteller ein schnelles und ein gründliches
Modell) und auf deine
Kosten, meist unter einem Cent je Frage; der Schlüssel bleibt in
deinem Browser ([Datenschutz](/datenschutz#frag-die-stadt)). Wie gut
die Modelle antworten, misst ein Prüfstand:
[Wie gut Frag die Stadt antwortet](./answer-quality.md). Als **Sprachführer**: *Sprechen* nimmt
eine Frage per Mikrofon an (wo der Browser Sprache erkennt),
*Vorlesen* liest die Antworten vor (eingeschaltet gleich die letzte),
und der *Hörmodus* dunkelt die Ränder leicht ab und lässt die Szene
ruhen — für unterwegs, das Telefon in der Tasche, zusammen mit *Live*
in der Leiste; endet er, endet auch das Vorlesen, das er
eingeschaltet hat. Abbrechen hält eine Antwort an, und die Ansicht
bleibt stehen, wo sie gerade ist.
„Was ist das da vorne?“ fragt das Stadtmodell nach dem, was in der
Bildmitte steht (im Modell: wo es ausgerichtet ist), und öffnet dessen
Karte.

### Einen Entwurf befragen

Steht ein eigener Entwurf in der Stadt (*Erkunden* › *Mehr* › *Eigener
Entwurf*), kannst du nach ihm fragen wie nach einem Gebäude. In der
Entwurfsleiste über dem Bild (*Entwurf befragen*) und als erste
Vorschläge im Gespräch stehen die naheliegenden Fragen:
„Wem nimmt der Entwurf Sonne?“, „Wie hoch und wie groß ist der Entwurf?“,
„Welche Wahrzeichen verdeckt der Entwurf von hier?“. Gemessen wird in
deinem Browser, nicht geschätzt vom Sprachmodell:

- **Maße und Abstände** — Höhe, Oberkante über NHN, Grundfläche von oben
  gesehen, Länge und Breite, welche Gebäude er ersetzt, wie weit die
  nächsten Nachbarn stehen, und auf Nachfrage der Abstand zu einem
  bestimmten Ort („Wie weit ist es zur Kreuzkirche?“). Ein
  Landschaftsplan ohne Baukörper hat hier nur seine Ausdehnung.
- **Schatten** — wie viele Stunden direkte Sonne er welchem Nachbarn
  nimmt: am 21. März, dem üblichen Tag für Besonnung, oder an dem Tag,
  den du nennst; dazu, wie lang sein Schatten um eine Uhrzeit ist. Das
  Modell stellt danach Tag und Uhrzeit ein, zu denen man es sieht.
- **Sichtachsen** — welche Wahrzeichen von deinem Standort aus verdeckt
  werden.
- **Varianten** — hast du mehrere Entwürfe auf einmal gewählt, misst eine
  Frage bis zu vier davon nacheinander und stellt sie nebeneinander
  („Welche Variante nimmt den Nachbarn am wenigsten Sonne?“). Danach
  zeigt das Bild wieder, was es vorher zeigte, auch *Heute*. Solange
  gemessen wird, schaltet die Leiste nicht um. Eine Variante, deren Datei
  sich nicht lesen lässt, bleibt außen vor, und die Leiste nennt den
  Grund.

Steht die Kamera weit weg, fliegt sie zuerst zum Entwurf: nur dort sind
die Gebäude um ihn herum geladen. Gerechnet ist mit den Gebäuden des
Stadtmodells, ohne Bäume und Hügel; es ist eine Einschätzung, kein
Nachweis nach DIN EN 17037. Lärm und Wind rechnet das Stadtmodell nicht,
und das sagt die Antwort auch. An deinen KI-Anbieter gehen Titel, Lage
und Messwerte, nie die Datei oder ihre Geometrie
([Datenschutz](/datenschutz#entwurf)).

## Erkunden

*Erkunden* oben in der Leiste öffnet neben ihr ein Feld mit drei Reitern:
*Karte* (wohin es gehen kann), *Darstellung* (wie die Stadt aussieht) und
*Mehr* (was du mitnimmst, mitbringst und nachschlägst). Am Anfang ist es zu;
auf dem Telefon kommt es als Blatt von rechts über das Bild.

### Karte

- **Minikarte** — das ganze Gebiet von oben, mit den Landnutzungsfarben,
  den Brücken und den Grundrissen der gerade geladenen Gebäude. Deine Position und
  Blickrichtung sind eingezeichnet; ein Klick gleitet dorthin.
- **Orte** — wohin es gehen kann, als eine Liste: die handverlesenen
  Standpunkte und die Wahrzeichen der Stadt zusammen. Das Suchfeld darüber
  geht durch alle Namen; darunter stehen die ersten sechs, *Alle … Orte
  zeigen* öffnet den Rest. Eine Zeile gleitet dorthin (im Modell zentriert sie das Bild
  darauf); das Symbol sagt, wie du ankommst — zu Fuß, aus der Luft oder an
  einem Wahrzeichen —, und am Rechner erreichen die Tasten `1` – `9` die
  ersten neun.
  - *Die Standpunkte* stehen vorn, in der Reihenfolge, in der sie gewählt
    sind. In Dresden *aus der Luft*: *Altstadt-Silhouette* (der
    Startblick, tief über der Elbe), Draufsichten auf *Frauenkirche*,
    *Brühlsche Terrasse*, *Albertplatz*, *Alaunpark* und *Zwinger &
    Semperoper*, ein tiefer Flug über die *Äußere Neustadt*, dazu
    *Carolabrücke* (über dem Fluss), *Elbe-Panorama* (hoch über der
    Flussbiegung), *Über den Dächern* (ein tiefer Gleitflug über die
    Altstadtdächer), *Großer Garten* (über dem Palais, dahinter der
    Palaisteich und die Baumkronen des Parks), *Blaues Wunder* (über der
    Elbe, die Brücke spannt sich von Blasewitz nach Loschwitz),
    *Waldschlößchenbrücke* (über den Elbwiesen, flussabwärts die Türme der
    Altstadt) und *Hauptbahnhof* (von oben auf die Bahnsteighallen, die
    Prager Straße führt zur Altstadt); *auf Augenhöhe*: *Canaletto-Blick*
    (auf der Elbwiese, die Altstadt jenseits des Grases), *Elbufer* (am
    baumbestandenen Neustädter Ufer), *Am Japanischen Palais* (auf der
    Neustädter Elbwiese, wo Canaletto malte), *Neumarkt* (vor der
    Frauenkirche) und *Palais im Großen Garten* (am Südende des
    Palaisteichs, jenseits des Wassers das barocke Palais).
  - *Die Wahrzeichen* folgen: die bekanntesten Bauwerke der Stadt, bis zu
    zwölf — die Hofkirche und die Kreuzkirche in Dresden, das Chilehaus
    und St. Michaelis in Hamburg. Die Liste ist nicht von Hand gewählt:
    Sie kommt aus Wikidata (die Bauwerke mit den meisten
    Wikipedia-Artikeln, zugeordnet zu den Gebäuden, die der Viewer
    zeichnet), so bekommt jede Stadt ihre eigene. Ein Wahrzeichen, das ein
    Standpunkt schon zeigt, steht nicht doppelt da — die Frauenkirche ist
    der Standpunkt *Frauenkirche*, Zwinger und Semperoper sind *Zwinger &
    Semperoper* (die Suche findet sie unter ihrem eigenen Namen) —, und
    eine Einrichtung im Gebäude eines bekannteren Wahrzeichens ist dieses
    Wahrzeichen (die Rüstkammer ist das Residenzschloss). Eine
    Wahrzeichen-Zeile gleitet zu einem Blick aus Süd-Südwest, etwas über
    dem Bauwerk und umso höher, je höher es ist.

  *Sicht merken* in der Kopfzeile der Liste merkt sich, wo du stehst:
  *Gemerkte Sicht* steht dann oben in der Liste und springt dorthin
  zurück, mit einem ✕ zum Vergessen.
- **Spaziergänge** — Rundgänge durch die Stadt, erzählt von Claude,
  einer KI, und an jeder Station so gekennzeichnet. In Dresden vier:
  *Augusts Bühne* (die Altstadt als Theater der Macht), *Narben und
  Nähte* (wie die Stadt mit ihren Wunden lebt), *Gold, Milch und
  Eigensinn* (die Neustadt) und *Wunder am Elbhang* (flussaufwärts nach
  Loschwitz); in Leipzig, Hamburg, München, Meißen, Grimma und Unna
  je einer: *Messe, Musik und Montag*
  (Leipzig), *Backstein und Wasser* (Hamburg), *Teufel, Tanz und Löwen*
  (München), *Schloss, Dom und Porzellan* (Meißen), *Grimma an der
  Mulde* und *Licht unter der Stadt* (Unna). Ein Spaziergang öffnet eine
  Karte über der Szene: Jede Station gleitet langsam zu ihrem Blick,
  stellt das heutige Datum zu der Stunde ein, in der sie am besten
  aussieht (eine Fassade im Abendlicht, ein Platz bei Nacht), und, wo
  die Station es will, einen Bildstil; aus dem Modell geht ein
  Spaziergang einmal hinaus, denn erzählt wird, was man sieht. Der
  Lautsprecher oben liest jede Station vor, schon während des Flugs
  dorthin; während des Flugs kannst du dich umschauen, er landet trotzdem
  an der Station, und das Licht wandert mit dem Flug zur Uhrzeit der
  nächsten Station. Vorgelesen wird in Chrome mit Googles Online-Stimme
  „Google Deutsch“, sonst mit der besten Stimme deines Geräts; daneben
  lässt sich eine andere wählen, Online-Stimmen sind als solche markiert
  ([Datenschutz](/datenschutz#frag-die-stadt)). Die Überschrift wird
  langsamer gelesen, „Genauer hingesehen“ nach einer Pause abgesetzt. Die Karte
  erzählt die Station, ergänzt, was heute oder in dieser Jahreszeit
  besonders ist, und nennt ein Detail, das im Bild zu finden ist. Was das
  Modell nicht zeigt — eine Statue, ein Relief, eine Inschrift, ein
  Innenraum —, zeigt ein Foto von Wikimedia Commons in der Karte, mit
  Urheber und Lizenz: ein Querformat oben über die ganze Breite, ein
  Hochformat neben dem Text (auf dem Handy darüber); ein Klick zeigt es
  ganz. Es liegt auf
  dieser Seite, nicht bei Wikimedia. Nennt der Text ein Gebäude oder
  Denkmal der Station, ist der Name ein Knopf, der es auswählt und seine
  Karte öffnet; was der Text nur zeigt, steht darunter unter *Im Bild*. *Belege* klappt jede Angabe der Station mit ihrer Quelle
  auf — Wikipedia, die Seite einer Einrichtung, die Daten des
  Stadtmodells selbst; Legenden werden als Legenden erzählt. *Weiter*
  und *Zurück* gehen von Station zu Station, ✕ beendet den Spaziergang
  und stellt Bildstil und Uhrzeit zurück. Auf dem Telefon ist die
  Karte ein Blatt am unteren Rand, das eingeklappt beginnt: Antippen oder
  Hochziehen am Griff öffnet es, Herunterziehen klappt es wieder ein;
  Joystick und Leiste weichen ihm, solange der Spaziergang läuft. Wie sie geschrieben werden:
  [walks.md](../../walks.md).

### Darstellung

- **Sonne und Zeit** — eine Datumsauswahl und ein Tageszeit-Regler. Das
  Farbband des Reglers markiert den echten Sonnenauf- und -untergang
  dieses Tages. Der Sonnenstand wird für Dresden für den gewählten
  Zeitpunkt berechnet; Schatten, Himmel, Nebelfarben und das Abendlicht in
  den Gebäuden folgen ihm. Die Szene öffnet an einem Sommertag, dem
  18. Juli des laufenden Jahres, um 14:00: die Bäume stehen voll im Laub,
  die Sonne steht hoch, wirft aber noch lesbare Schatten, und sie geht
  erst nach 21 Uhr unter. *Jetzt* stellt das heutige Datum und die
  aktuelle Uhrzeit ein; *Sommertag* springt zurück auf den Sommertag
  um 14:00, auf den der Standard-Look abgestimmt ist.
- **Bildstil** — die sieben Zeichnungen der Stadt (unten beschrieben).
- **Verkehr und Daten** — bis zu drei Datenebenen über der Stadt, jede mit
  eigenem Schalter, beim Start alle aus; eine Stadt zeigt nur die, für die
  es offene Daten gibt (siehe [Quellen nach Stadt](./sources-by-city.md) und
  [Woher die Daten kommen](./data-sources.md)):
  - *Kfz-Verkehr*: die gezählten Fahrzeuge je Tag als gläserne Ströme auf
    der Fahrbahn, je Richtung einer — breiter, höher und kräftiger gefärbt
    (salbeigrün, pfirsich, koralle, rosé, weinrot), wo mehr fährt, mit
    Licht, das in Fahrtrichtung hindurchläuft. Die Ströme folgen der
    eingestellten Uhrzeit: Die Tageszählung wird nach einem gemessenen
    typischen Tagesgang über den Tag verteilt (nachts schmal und fast
    dunkel, im Berufsverkehr voll und gestaut); unter dem Schalter steht,
    wie viel gerade los ist;
  - *Radverkehr (live)*: an jeder Zählstelle der Stadt zwei Glassäulen, so hoch
    wie die Räder der letzten Stunde je Richtung; darunter die Liste der
    Zählstellen mit ihren Zahlen, ein Klick fliegt hin;
  - *Straßenbahnen (Fahrplan)*: jede Straßenbahn der Stadt, wie der Fahrplan sie zur
    eingestellten Zeit fahren lässt, jede in den Farben und der Länge ihres
    Betreibers, mit einer Lichtspur dahinter — die Zeit läuft von dort an
    weiter;
    darunter, wie viele gerade unterwegs sind.

  Aus der Luft werden Ströme, Säulen und Spuren breiter und satter, damit
  sie lesbar bleiben. Jeder Bildstil zeichnet sie auf seine Art: *Pastell*
  als Glas, *Comic* in Druckfarben (blau, gelb, rot nach der Menge) mit
  schwarzer Kontur, *Film noir* als Lichtspuren wie bei langer
  Belichtung, *Sin City* rot, *Papier* als farbiges Seidenpapier (nachts
  von innen beleuchtet), *Strich* in Planfarben mit Tuschekante (nachts
  als warmes Licht), der *Schwarzplan* als schwarz umrandetes Band.
- **Feinheiten** (eingeklappt) — der eine verbliebene Regler, *Nebel*
  (der Entfernungsdunst, eine Prozentzahl).
  *Zurücksetzen* stellt ihn auf seinen Startwert zurück und lässt den
  Bildstil, wie er ist. Der übrige Look ist fest (unten), auch die
  Bäume: nahe der Kamera tragen sie immer ihre reiche Mehrbüschel-Krone,
  soweit das Budget der Stadt reicht.
- **Verschattungsstudie** (eingeklappt) — Chips für den 21. März, 21. Juni
  und 21. Dezember des gezeigten Jahres und für 9, 12, 15 und 18 Uhr
  setzen die Sonne mit einem Klick; *Als Blatt speichern* rendert die
  aktuelle Ansicht zu allen zwölf Zeitpunkten und speichert sie als ein
  Blatt — eine Zeile je Tag, eine Spalte je Uhrzeit — mit der Legende
  darunter (im Modell mit Maßstabsleiste und Nordpfeil). Die Uhrzeiten
  sind die Ortszeit deines Geräts. In *Sin City* und im *Schwarzplan*
  ruhen Datum, Uhrzeit und Studie (sie zeichnen in ihrem eigenen Licht);
  ein Hinweis sagt es, und beim Wechsel des Stils gilt die eingestellte
  Zeit wieder.

Der Bildstil zeichnet dieselbe Stadt auf eine andere Art; er lässt sich
jederzeit wechseln, per Klick oder mit `V`. Beim ersten Mal braucht ein
Stil einen Moment: so lange bleibt die Stadt im bisherigen und lässt sich
weiter bewegen, und das Farbfeld des neuen deckt sich auf, auf seiner
Karte und oben im Bild (*Papier wird gezeichnet*). Der Browser merkt sich
den zuletzt gewählten Stil für den nächsten Besuch:

| Bildstil | So sieht er aus |
|---|---|
| *Pastell* | der Grundstil: Tonmodell auf Papier, weiches Licht, keine Umrisse |
| *Comic* | Pop-Art wie aus dem Druck: wenige knallige Farben (Papierweiß, Rot, Gelb, Blau, Grün, Schwarz) ohne Verläufe, kräftige gleichmäßige schwarze Konturen; was im Schatten liegt, bekommt Rasterpunkte, die fest auf den Flächen sitzen und beim Fliegen nicht wandern; rote Dächer rot, andere schieferblau, die Elbe blau, Wiesen und Bäume grün (ein Herbstbaum gelb, ein kahler oder blühender weiß); die Bäume werden runde Comic-Wolken aus drei Kugeln, flach gedruckt; der Himmel ein Blau, zum Horizont hin heller gepunktet; nachts (sobald die Laternen angehen) eine nachtblaue Stadt mit gelben Lichtkegeln und Fenstern |
| *Film noir* | Schwarzweiß mit harter Gradation, rauchige Ferne, ein Himmel, der nach oben dunkel wird, laufendes Filmkorn und ein dunkler Bildrand; unter jeder Straßenlaterne ein weicher Lichtkegel — am Tag nur angedeutet, in der Dämmerung voll; wenn es dunkel wird, blendet die Kamera auf, statt alles schwarz werden zu lassen |
| *Sin City* | harte Schwarzweiß-Flächen: weiß, was die Sonne trifft, schwarz der Schatten, so fallen die Schlagschatten als scharfe schwarze Formen; Baumkronen und die Elbe tiefschwarz, die Ferne verschwindet in weißem Dunst; Regen fällt vor der Szene; nur die roten Ziegeldächer behalten Farbe. Sin City zeichnet immer im selben harten Nachmittagslicht (15. September, 16:30): Datum und Uhrzeit ruhen, solange der Stil an ist |
| *Papier* | die Stadt als weißes Papiermodell: jede Fläche aus leicht gebrochenem Weiß, echtes Sonnenlicht und echte Schatten (bläulich-grau), feine gezeichnete Graphitkonturen; die Bäume werden gefaltete Karton-Polyeder; Fahrbahnmarkierungen und Sportplatzlinien bleiben als zartes Grau, Wasser als etwas kühleres, tieferes Papier; Lichter und Nebelschleier fallen weg. Nachts steht das Modell auf dunkelblauem Tonpapier: die Fenster leuchten warm durch die Pappe, Laternenlicht liegt warm auf Straßen und Wänden, gezeichnet mit weißem Stift |
| *Strich* | Strichzeichnung wie im Plan: das weiße Modell mit jeder Kante in einer gleich starken Linie, auch in der Ferne; der Schatten schraffiert wie mit dem Tuschestift, das Gelände in Planfarben (zartes Grün, hellblaues Wasser, fast weiße Straßen), die Bäume aus gefaltetem Karton, der im Wind stillhält, damit die Schraffur darauf nicht wandert. Nachts eine Radierung: das Dunkel schraffiert (an Wänden und Dächern gekreuzt), der Himmel mit waagrechten Linien, nur was Laternen und Fenster beleuchten bleibt weiß unter einer gelben Lasur |
| *Schwarzplan* | die Gebäude schwarz, alles andere weiß, die Bäume des Baumkatasters als Kronenkreise mit Stammpunkt (gemessen, darum nur sie) — keine Schatten, nur eine feine weiße Linie, wo ein Gebäude vor einem anderen steht; gemacht für den *Lageplan*, überall wählbar. Er kennt keine Tageszeit: Datum und Uhrzeit ruhen, solange er an ist |

In den grafischen Stilen *Comic*, *Sin City*, *Strich* und *Schwarzplan*
ruht die Tiefenschärfe (ein unscharfer Hintergrund unter scharfen Linien
wirkt wie ein Fehler).

Der Look selbst ist fest: der abgestimmte Look, für jeden Besucher und in
jedem Snapshot derselbe — ihn zu ändern ist eine Änderung am Code, keine
Einstellung. Das sind die Anteile, die er zeichnet, unter den Namen, die
Code und Wissensbasis für sie verwenden:

| Gruppe | Anteil | Was er zeichnet |
|---|---|---|
| Atmosphäre | *Talnebel* | zusätzlicher Dunst, der sich im tiefen Gelände am Fluss sammelt; liest die echte Geländehöhe und setzt erst in einigem Abstand ein, was direkt vor einem steht, bleibt klar |
| | *Tiefenfärbung* | warm nah, kühl fern: eine tiefenabhängige Farbgebung |
| | *Laterne* | nach Einbruch der Dunkelheit trägst du zu Fuß ein kleines warmes Licht, das Boden, Bänke und Hauswände ein paar Meter um dich aufhellt; am Rechner wirft es Schatten, am Handy nicht; aus der Luft und im Modell erlischt es |
| Gebäude | *Boden-Verlauf* | Abdunkeln der Wände zum Boden hin |
| | *Höhenlinien* | zarte Geschossbänder, aus der gemessenen Höhe abgeleitet |
| | *Streiflicht* | Kantenlicht an schräg gesehenen Wänden, auf sonnenabgewandten Flächen auf ein Viertel gedämpft |
| | *Farbvariation* | Wandton je Gebäude aus Nutzung und Höhe |
| | *Dachfarbe* | wie stark die echte (oder synthetische) Dachfarbe durchkommt |
| | *Dachsättigung* | hebt die Sättigung der Luftbild-Dachfarben, ohne den Farbton zu verschieben; 0 = rohes Luftbild |
| | *Traufkante* | eine weiche Linie, wo Wand auf Dach trifft |
| | *Gliederung* | was ein Haus auf Augenhöhe zeigt, gemalt: eine dunklere Ladenzone, wo ein Laden erfasst ist. Sockel, Gesims über dem Erdgeschoss und Traufgesims sind modelliert, laufen von Haus zu Haus durch und sind immer da |
| | *Fenster* | Fensterreihen an jedem Haus, in die Wand gezeichnet: eine Öffnung, in die man hineinsieht, die Laibungen im Putz der Wand, der Grund dunkler und kühler, eine schmale Sohlbank mit ihrem Schatten, im Grund bei schrägem Blick ein wenig gespiegelter Himmel — keine Scheiben, keine Sprossen. Achsweite und Größe, wo Straßenfotos das Haus vermessen haben (Dresden), sonst die des nächsten gemessenen Hauses derselben Art, sonst die seines Typs; eine Reihe je Geschoss, die Fenster so hoch, wie das Geschoss es zulässt, die des Erdgeschosses über dem Sockel, die des obersten unter dem Traufgesims; das Erdgeschoss eines Bürgerhauses etwas erhöht, seine Fenster mit Faschen. Keine an Brandwänden, neben Türen, über Ladenfronten, an Kirchen, Schlössern und Hallen. Aus der Ferne gehen sie im Ton der Fassade auf |
| | *Fassadenbild* | was Straßenfotos (Mapillary) über eine Fassade sagen, abstrahiert: ein feines Relief, wo sie unruhig ist, ein Gesims an jedem Geschoss einer unruhigen Gründerzeitfront, ein etwas dunklerer oder hellerer Ton, ein Ladensockel, wo ein Ladenschild hängt; wo Rundumfotos die Fassade zeigen (in jeder Stadt außer Unna, das keine hat) |
| | *Abendlicht* | nach Einbruch der Dunkelheit: ein Viertel der Fenster leuchtet warm, Läden und öffentliche Bauten werden von Lichtkegeln am Fuß der Fassade angestrahlt, manche Wahrzeichen von ungleichmäßigem Flutlicht bis zur Traufe — die Wände selbst leuchten nie |
| | *Materialstreuung* | Variation zwischen matt und seidig je Gebäude |
| Vegetation | *Bodendetail* | Bordsteine, Rasenkanten, Stellplätze, Fahrbahnmarkierungen (Überwege, Halt-, Rad- und Mittellinien), die Gärten der Kleingartenanlagen und der Belag unter den Füßen (Asphalt, Platten, Kopfsteinpflaster aus OpenStreetMap), die Mähstreifen und Körnung der Sportplätze, aus der Nähe sichtbar |
| | *Stadtgrün* | färbt begrünte Höfe, Vorgärten und Parks im Siedlungsgebiet und die grünen Bahnböschungen wie Wiese, aus dem Infrarot-Luftbild |
| | *Wiesenfärbung* | färbt Wiesen saftig bis trocken aus dem Infrarot-Luftbild |
| Rendering | *Kontaktschatten* | Umgebungsverdunkelung in Ecken und unter Traufen |
| | *Himmelslicht* | enge Höfe und Straßenschluchten bekommen weniger Himmelslicht als offene Wiesen — aus Gelände und Gebäudemodell vorberechnet |
| | *Ferne Schatten* | Schatten jenseits der gewöhnlichen Schattenreichweite: lange Schatten ferner Häuser und Hänge bei tiefer Sonne, und in der Ferne auch die Schatten der Nachbarhäuser |
| | *Spiegelung* | der Himmel spiegelt sich in Glasfassaden, Vergoldungen und im Wasser; nur der Himmel, nicht die Häuser gegenüber |
| | *Papierkorn* | das Papierkorn über dem ganzen Bild (in *Film noir* und *Sin City* laufendes Filmkorn) |
| | *Tuschelinien* | wie kräftig die Umrisse in *Comic*, *Film noir*, *Sin City*, *Papier* und *Strich* sind |

Drei weitere Effekte gehören zum festen Look. Der Nebel über dem Fluss
treibt erst ab etwa 120 m vor dir über dem Wasser, dichter erst in der
Ferne. Die fotografische Tiefenschärfe macht unscharf, was hinter dem Fokus
liegt und was davor steht (ein Baum am Bildrand, eine Laterne gleich vor
dir, die Straße zu deinen Füßen), wie bei einer echten Linse, und scharf ist
immer, was in der Bildmitte liegt, ein Baum ebenso wie eine Fassade. Sie ist
so stark wie bei einer echten Kamera mit diesem Bildwinkel und der Öffnung
eines 50-mm-Objektivs bei Blende 1,8: Liegt der Fokus auf einer Fassade die
Straße hinunter, bleibt die Stadt dahinter fast scharf, ein Baum wenige
Schritte vor dir aber wird weich; liegt er auf einer Laterne gleich vor dir,
wird der Hintergrund weich. Liegt in der Bildmitte nichts (der Himmel),
stellt das Objektiv auf die Ferne. Solange sich die Kamera bewegt, ist die
Unschärfe abgeschaltet (das Auge kann sie in Bewegung nicht auflösen); wenn
du stehst, wächst sie in knapp einer Sekunde wieder herein, wie wenn ein
Objektiv scharfstellt. Telefone zeichnen ohne sie: Die Unschärfe braucht
mehr Grafikspeicher, als ein Telefon für einen Hauch erübrigen kann, den ein
kleiner Bildschirm kaum zeigt. Und solange du im Pastell-Look gehst, dich
drehst oder fliegst, verwischt das Bild leicht entlang der Kamerabewegung,
wie bei einer Kamera mit kurzer Belichtung; auch auf Telefonen, ohne
zusätzlichen Speicher. Die anderen Bildstile und das Modell behalten ihre
scharfen Linien.

### Mehr

- **Mitnehmen** — *Bild speichern* speichert die Ansicht als PNG mit ihren
  Quellen (siehe [Modell](#modell-die-stadt-als-planzeichnung)); *Link zu
  dieser Ansicht kopieren* kopiert einen Link auf diese Seite, der mit
  derselben Ansicht öffnet (der Snapshot steht in den Parametern der
  Adresse, `?snap=`, und landet so bei jedem Öffnen im Zugriffsprotokoll des
  Hosters; Absturzberichte lassen ihn weg); er enthält den Ort der Kamera,
  nach *Standort* oder *Live* also deinen.
- **Eigener Entwurf** — lädt einen eigenen Entwurf in die Stadt: eine glTF-Datei
  (`.glb`, oder `.gltf` mit ihrer `.bin` und den Texturen zusammen
  ausgewählt), wie sie SketchUp, Rhino, Revit, Archicad, Vectorworks oder
  Blender exportieren, ein IFC-Modell (`.ifc`), ein OBJ (`.obj`, mit
  `.mtl` und Texturen zusammen ausgewählt; gelesen als Meter, Y nach oben)
  oder eine Rhino-Datei (`.3dm`, mit Render-Netzen gespeichert); auch auf
  das Feld ziehen. Eine Rhino-Datei mit gesetztem Geo-Ankerpunkt steht an
  ihrem Ort (auf dem Gelände, wenn der Anker keine Höhe oder Rhinos
  Voreinstellung 0 nennt). Landschaftspläne lädt man genauso: ein ASCII-DXF, ein
  Shapefile (die `.shp` mit `.dbf`, `.prj` und `.cpg` zusammen
  auswählen), ein GeoPackage (`.gpkg`) oder LandXML (`.xml`). Schraffuren
  und Flächen werden nach dem Namen ihres Layers oder ihren Attributen
  zu Rasen, Beet, Pflaster, Weg, Wasser, Sand oder Kies (deutsch oder
  englisch, etwa „Rasen“, „Pflaster“, „Staudenbeet“; ein Attribut wie
  *Nutzung*, *Art* oder *Belag* zuerst, Namen und Adressen zuletzt, damit
  ein Park an der „Kamenzer Straße“ Rasen bleibt), in den Farben der
  Stadt aufs Gelände gelegt; Baumsymbole werden Bäume in der gezeichneten
  Kronengröße, ein DGM ein geplantes Gelände. Ein Layer, dessen Name
  nichts sagt, bleibt grau, und das Feld nennt ihn. Ein Plan in
  UTM-Koordinaten liegt an seinem Ort auf dem dort schon geladenen
  Gelände. Eine IFC mit Verortung (`IfcMapConversion` in ETRS89/UTM) steht
  von selbst an ihrem Ort; eine, die nur Breite und Länge des Grundstücks
  kennt, steht ungefähr dort, und das Feld bittet ums Prüfen. Liegt der
  Ort aus der Datei mehr als 2 km außerhalb der Kacheln der Stadt oder in
  den Koordinaten eines anderen Orts, wird der Entwurf vor dir abgesetzt,
  und das Feld sagt warum. Die Datei wird nur in
  deinem Browser gelesen und nirgends hochgeladen. Stehen Landeskoordinaten
  (UTM, auch mit vorangestellter Zone) in der Datei, steht der Entwurf
  gleich an seinem Ort, mit seinen NHN-Höhen, wenn sie zum Gelände passen;
  sonst wird er vor dir aufs Gelände gesetzt — mit seinem Nullpunkt (±0),
  wenn er ein Untergeschoss darunter hat. *Hierher holen*, *Aufs
  Gelände*, *Ost*, *Nord*, *Höhe* und *Drehung* verschieben, setzen und
  drehen ihn; *Maßstab* liest die Datei in einer anderen Einheit (m, cm,
  mm, Zoll, Fuß) und mit einem Faktor, etwa für ein OBJ, das keine
  Einheit kennt, oder ein Modell im Maßstab 1:100; ist ein Entwurf kleiner
  als 4 m oder größer als 3 km, schlägt das Feld das vor (Landschaftspläne
  haben keinen Maßstab: ihre Koordinaten sagen ihn). *Lage sichern* speichert die Lage samt Maßstab als kleine Datei
  (`….lage.json`), die beim nächsten Mal mit dem Entwurf zusammen geladen
  wird. Gebäude, deren Grundriss der Entwurf zu mehr als der Hälfte
  überdeckt, treten beiseite (*Bestand im Umriss ausblenden*); flache
  Bodenplatten am tiefsten Punkt des Entwurfs zählen dabei nicht. Der
  Entwurf steht in den *Farben der Datei*, wenn sie welche mitbringt,
  sonst modellweiß; er wirft
  Schatten, man läuft nicht durch ihn hindurch, und Modell und
  Verschattungsstudie zeigen ihn mit. Auf dem Handy darf er höchstens
  250 000 Dreiecke und 40 MB haben (am Rechner 3 Millionen und 400 MB);
  Texturen, die nicht hineinpassen, bleiben weg. Mit den Gebäuden
  verschwinden auch Bäume, Hecken, Laternen und Stadtmöbel im Grundriss
  des Entwurfs (seine Bodenplatte eingeschlossen), und das Gelände, Mauern,
  Bordsteine, Treppen, Gleise, Bahnsteige und Wasser liegen dort unter
  seinem Boden (eine Strecke auf einer Brücke darüber bleibt). Ein Klick
  auf den Entwurf befragt ihn wie ein Gebäude: Die Karte nennt das
  Bauteil — ein IFC-Element mit Typ und GlobalId, eine Fläche des Plans
  nach ihrer Art, ein Objekt aus glTF oder OBJ mit seinem Namen —, seine
  Maße, wie hoch der gefragte Punkt über Gelände oder Wasser liegt, und
  wo der Entwurf steht. Bringt ein glTF einen *Steckbrief* mit (der Name
  seiner Szene, ihre `extras` und die seines obersten Knotens, sein
  Copyright), zeigt ihn das Feld unter dem Dateinamen, und die Karte
  nennt den Titel; was eine Reihenfolge hat, steht dort als Liste, nicht
  als Paare (JSON hält die Reihenfolge von Schlüsseln nicht). Mehrere
  `.glb`-, `.ifc`- oder `.3dm`-Dateien auf einmal gewählt werden
  *Varianten* für einen Platz, jede mit ihrer Lage (eine `….lage.json`
  mit demselben Namen gehört zu ihrer Variante; nennt eine Datei keinen
  Ort, steht sie dort, wo die vorige stand).
  Sobald ein Entwurf geladen ist, steht oben über dem Bild die
  *Entwurfsleiste*: *Heute* zeigt die Stadt ohne Entwurf, *A*, *B*, …
  jeden Entwurf, einen Druck voneinander entfernt (an der Tastatur `,`
  und `.`), das Flugzeug fliegt hin, der Regler öffnet das Feld hier.
  *Vergleichen* (bei einem einzigen Entwurf: *Steckbrief*) stellt alle
  in einer Tabelle nebeneinander; ein Druck auf den Kopf einer Spalte
  stellt diesen Entwurf in die Stadt. *Sichtachsen von hier* rechnet
  dabei ständig mit, während du dich bewegst: für die Wahrzeichen in
  Reichweite, ab welcher Höhe über ihrem Fuß sie heute zu sehen sind —
  an den Gebäuden in der Nähe der Kamera und dem Gelände vorbei; fernere
  Gebäude und Bäume zählen nicht —, und wie viele Meter jeder Entwurf
  davon verdeckt. Das Handy hält nur einen Entwurf bereit und rechnet nur
  bei offener Tabelle; *Für alle rechnen* geht dort die Entwürfe einmal
  durch. Auch das geschieht nur in deinem Browser. *Entwurf befragen*
  (die Funken in der Leiste) legt die naheliegenden Fragen für
  [*Frag die Stadt*](#einen-entwurf-befragen) bereit; die Karte eines
  Bauteils bietet eigene an („Wie fügt sich das in die Umgebung ein?“).
- **Werkzeuge** — *Gebäude abreißen* entfernt das Gebäude in der Bildmitte
  (`R` das unter dem Mauszeiger), auf jeder Kachel im Blick; das
  lässt sich nicht rückgängig machen. *Immersiver Modus* fängt den
  Mauszeiger für ein Ego-Perspektive-Gefühl ein; `Esc` verlässt ihn.
- **Steuerung** — die vollständige Tastentabelle, eingeklappt, bis du
  sie öffnest (die Zeile über der Szene zeigt die ersten).
- **Snapshot** (eingeklappt) — *Kopieren* kopiert deine genaue Position, Datum und
  Uhrzeit, den Bildstil, den *Nebel* und die
  Datenebenen als kleinen JSON-Text; einen solchen Text in das Feld
  einfügen und *Anwenden* drücken stellt ihn wieder her. So wird eine
  bestimmte Ansicht geteilt oder für einen Screenshot reproduziert. Ein
  Snapshot von vor dem festen Look lädt weiter; die Regler, die er nennt,
  werden übergangen. Ein fehlerhafter Snapshot wird mit einer Meldung
  abgelehnt, statt die Szene zu zerstören.
- **Qualität und Statistik** (eingeklappt) — die Stufe, auf der der Viewer auf deinem Gerät zeichnet
  (*Volle Qualität* oder *Sparstufe 1 bis 3*, siehe
  [Wenn es abstürzt](#wenn-es-abstürzt)), was sie hier bedeutet
  (Auflösung, Schattenkarte, Speicher für die Kacheln) und wann sie von
  selbst sinkt. *Volle Qualität* setzt sie zurück und lädt die Stadt mit
  allen Details neu, dort, wo du gerade bist; fällt die Grafik danach
  wieder aus, geht es wieder eine Stufe leichter weiter.
  Darunter die Anzahl der Gebäude und Geländepunkte, die gerade im
  Blick sind, geschätzter Grafikspeicher und die Bildrate.

Die Fußzeile hat zwei Zeilen. Die erste nennt OpenStreetMap und die
Landesvermessung (in Dresden die sächsische); ein Klick darauf klappt alle
Datenquellen mit ihren Lizenzen auf – die amtlichen Datensätze, die
OpenStreetMap-Mitwirkenden unter anderem für Lampen, Mauern und Zäune,
Bahnsteige, Brückentragwerke, Läden und Baudenkmale (und die
Landbedeckung, wo das Land kein Basis-DLM veröffentlicht) und die übrigen
Register. Die zweite führt zu *Impressum*, *Datenschutz* und *Wissen*
(jeweils in einem neuen Tab) und zu *Unterstützen*, der Ko-fi-Seite des
Projekts; es ist ein einfacher Link, der erst beim Klick etwas von Ko-fi
lädt.

## Tipps

- Beurteile das Bild aus **schrägen Blickwinkeln**, nicht senkrecht von
  oben; so prüfen es auch die Betreiber.
- Goldene Stunde (Sonne wenige Grad über dem Horizont) und blaue Stunde
  (wenige Grad darunter) geben die reichsten Farben; probiere 07:00 oder
  20:00 im Sommer.
- Auf einem Laptop ohne eigene Grafikkarte bringt ein kleineres
  Browserfenster mehr Bilder pro Sekunde: Die Szene kostet mit jedem
  Pixel, das sie zeichnet.
- `?scene=lite` hinter der Adresse der Stadt (`/dresden?scene=lite`)
  streamt nur die Startkachel, mit groben Schatten. Das ist für automatische Tests gedacht und nicht, wie
  die Szene aussehen soll.

## Wenn es abstürzt

Ein Telefon kann die Seite beenden, wenn die Stadt mehr Speicher braucht,
als es ihr zugesteht; die Seite verschwindet dann einfach oder lädt neu.
Beim nächsten Besuch sagt eine Karte, dass die letzte Sitzung unerwartet
beendet wurde, und zeigt ihr Protokoll: was geladen war, die Bildrate und
den Speicher ihrer letzten Sekunden.

Fällt die Grafik aus – ein Telefon entzieht dem Browser den
Grafikspeicher –, baut sich der Viewer dort, wo du standest, **eine Stufe
leichter** wieder auf: ein etwas weicheres Bild, gröberes Gelände in der
Ferne, weniger Teile der Stadt im Speicher und ab der zweiten Stufe ohne
den Bildstil oder das *Modell*, in dem du warst. Das merkt er sich für
dein Gerät (auch ein Absturz, der den letzten Besuch beendet hat, zählt)
und kehrt nach ein paar Tagen von selbst zu vollen Details zurück, alle
drei Tage um eine Stufe. Fällt die Grafik auf der leichtesten Stufe
wieder aus, sagt eine Karte *Die Grafik ist ausgefallen* und bietet
*Leichter weiter* (eine Stufe leichter, zurück, wo du standest) und *Neu
laden* an. Welche Stufe gerade gilt, steht unter
*Erkunden › Mehr › Qualität und Statistik*; dort geht es auch sofort zurück zu vollen
Details. Auch einer Seite, die eine Weile im Hintergrund lag, kann ein
Telefon die Grafik nehmen; dann lädt der Viewer einfach auf derselben
Stufe neu.

**Wenn die Verbindung abreißt**, versucht es der Viewer von selbst
weiter: Teile der Stadt, die nicht laden konnten, fehlen vorerst oder
sind nur grob da, oben steht kurz *Keine Verbindung zum Server — ein Teil
der Stadt fehlt, neuer Versuch folgt.*, und die Lücken schließen sich,
sobald die Verbindung wieder da ist. Ein Start ohne Verbindung wartet,
solange dein Gerät offline ist; antwortet der Server auch online nicht,
sagt der Viewer nach einer Weile (20 Sekunden bis eine Minute) *Keine
Verbindung zum Server* und bietet *Erneut versuchen* an.

Wo diese Seite dafür eingerichtet ist, geht dieses Protokoll auch von
selbst an einen Fehlerdienst (Sentry), dazu Fehler, auf die der Viewer
stößt, und zu jedem Besuch ein paar Zahlen darüber, wie er lief: wie lange
bis zum ersten Bild und bis alles geladen war, die Bildrate, der meiste
belegte Speicher und ob er normal oder mit einem Absturz endete. So werden die langsamen und die abstürzenden Telefone
sichtbar. Ein Bericht enthält Browser- und Gerätetyp, die
Bildschirmgröße, welche Stadt (ohne den Rest der Adresse), die Stufe, auf
der der Viewer auf deinem Gerät läuft, und diese Zahlen
— nie deinen Standort oder wo in der Stadt du warst, keinen Namen, keine
IP-Adresse und kein Cookie. Sendet dein Browser *Global Privacy Control*,
wird nichts geschickt, und der Schalter auf der Datenschutzseite
(*Datenschutz*, verlinkt am Fuß jeder Seite und der
von *Erkunden*) schaltet die Berichte für deinen Browser sofort aus. Dort
steht auch, wer die Seite betreibt, wo die Berichte liegen und wie lange.
Ist kein Fehlerdienst eingerichtet, bietet die Karte das Protokoll
stattdessen zum Kopieren an.
