# Wie Straßenfotos das Modell verbessern

*English: [How street photos correct the model](../en/model-check.md)*

Die Stadt im Viewer entsteht nach Regeln: Ein Dach kommt aus dem
Gebäudemodell und dem Oberflächenmodell, eine Wandfarbe aus
OpenStreetMap, einem Straßenfoto oder der Nachbarschaft. Eine Regel kann
danebenliegen, und den Daten, die sie liest, sieht man das nicht an. Einem
Foto von der Straße schon. Deshalb legt ein KI-Agent einmal pro Woche
aktuelle Straßenfotos neben das Bild des Viewers und sucht zu jedem
Unterschied die Regel dahinter. Diese Seite zeigt, wie das geht, was sich
dadurch geändert hat und was die Prüfung nicht sagt.

## So läuft eine Prüfung

1. **Fotos auswählen.** Dresden ist in Zellen von 400 m geteilt. Der Lauf
   besucht sie in einer Reihenfolge, die jede Woche wechselt, und nimmt aus
   einer Zelle das neueste brauchbare Foto von
   [Panoramax](https://panoramax.fr), einer offenen Sammlung von
   Straßenfotos, bis er etwa acht hat. Fotos, die ein früherer Lauf
   verglichen hat, fallen weg, ebenso Nahaufnahmen und Fotos, deren
   angegebener Standort in einem Gebäude oder direkt an einer Wand liegt.
2. **Dieselbe Ansicht zeichnen.** Der Viewer zeichnet die Stadt vom Ort
   des Fotos aus, in dessen Blickrichtung und zu dessen Tageszeit.
3. **Vergleichen.** Der Agent sieht sich beide Bilder an und notiert die
   Unterschiede nach festen Kriterien (unten). Was der Viewer absichtlich
   vereinfacht, zählt nicht: glatte Flächen, keine Schilder, keine
   Menschen.
4. **Die Regel finden.** Zu einem Unterschied sucht der Agent die Regel,
   aus der er entstanden ist, und zählt, wie viele Gebäude sie betrifft.
5. **Berichten.** Jeder Lauf ist ein öffentlicher Kommentar in
   [Issue 234](https://github.com/mdugue/bridge/issues/234), mit Links zu
   den Fotos. Die Fotos selbst werden nie im Projekt gespeichert.
6. **Ein Mensch entscheidet.** Eine kleine Änderung darf als Entwurf mit
   einem Test kommen. Der Agent übernimmt nie selbst eine Änderung.

Dabei gilt ein Grundsatz: Korrigiert wird die Regel, nie das einzelne
Gebäude. Ein falsches Gebäude ist ein Hinweis, kein Auftrag.

| Kriterium | Was verglichen wird |
|---|---|
| Dach | Form (Sattel-, Walm-, Flachdach), Richtung des Firsts, Farbe |
| Höhe | Höhe des Gebäudes und Zahl der Geschosse |
| Fassade | Farbe, Material, Rhythmus der Fenster |
| Fehlt oder zu viel | ein Gebäude, Baum, eine Mauer oder ein Schornstein, den nur eines der beiden Bilder zeigt |
| Lage | ein Objekt, das Meter danebensteht |

## Was sich dadurch geändert hat

Zehn Läufe von Ende Oktober bis Ende Dezember 2026 haben 38 Paare aus Foto
und Bild verglichen. Daraus entstanden diese Änderungen am Modell:

- **Fassadenfarben aus Straßenfotos.** Die ersten Läufe fanden immer
  wieder Wände in der falschen Farbe, weil OpenStreetMap nur bei wenigen
  Gebäuden eine nennt. Wo sich mindestens zwei Fahrten eines Kamerawagens
  über den Farbton einer Wand einig sind, übernimmt ihn der Viewer jetzt.
  Das sind 2.374 Gebäude: 1.339 in München, 561 in Leipzig, 438 in
  Dresden, 27 in Hamburg und 9 in Grimma
  ([Änderung 387](https://github.com/mdugue/bridge/pull/387)).
- **Ein Haus, eine Wandfarbe.** Das Gebäudemodell teilt viele Häuser in
  mehrere Teile, und jeder Teil bekam früher seinen eigenen Ton. Jetzt
  teilen sich die Teile eines Hauses einen. Das betrifft 14.290 Gebäude in
  fünf Städten, davon 7.739 in Dresden
  ([Änderung 403](https://github.com/mdugue/bridge/pull/403)).
- **Skulpturen aus Blech sind flach.** Hat niemand eine Skulptur vermessen
  und nennt OpenStreetMap nur Stahl, Eisen oder Metall, ist sie eine dünne
  Platte statt eines abgerundeten Blocks: 58 in allen Städten, 10 in
  Dresden.

Die Läufe zeigten auch Fehler an der Prüfung selbst. Sie verglich manche
Fotos doppelt, zeichnete manche Ansicht aus einer Wand heraus und gab auf,
wenn der Fotodienst um langsamere Anfragen bat. Das ist behoben.

## Was noch offen ist

Diese Vorschläge stammen aus denselben Läufen und sind nicht entschieden:

- **Skulpturen, die niemand vermessen hat,** stehen als abgerundeter Block
  da. Die aus Blech sind jetzt eine dünne Platte, in Dresden 10 Stück. Bei
  den anderen sagen die Daten nicht, wie sie aussehen.
- **Fensterbänder** an Büros, Kliniken und Universitätsgebäuden werden als
  einzelne Fenster gezeichnet, in Dresden an mindestens 61 Gebäuden.
- **Schuppen mit Satteldach** werden zu flachen Quadern. In Dresden sind
  5.922 von 6.625 Kleinbauten flach gezeichnet; wie viele davon einen
  Giebel haben, ist nicht bekannt.
- **Dunkler Stein** wird heller gezeichnet, als OpenStreetMap ihn angibt,
  in Dresden an 7 Gebäuden.
- **Schornsteine** fehlen, wo OpenStreetMap sie als Umriss zeichnet (in
  Dresden bis zu 10), und 22 von 82 in allen Städten sind so dick, wie die
  Regel es höchstens erlaubt, also wahrscheinlich zu dick.

## Was die Prüfung nicht sagt

- **Die Stichprobe ist klein.** Aus 38 Paaren lässt sich nicht ablesen,
  welcher Anteil der Stadt stimmt. Sie zeigen Arten von Fehlern, keine
  Quote.
- **Verglichen wird nur Dresden.** Eine korrigierte Regel wirkt auch in den
  anderen Städten, aber dort sieht niemand auf Straßenfotos nach.
- **Der Agent kann sich irren.** Wie oft seine Aussagen stimmen, ist noch
  nicht gemessen.
- **Die Ansicht passt nur ungefähr.** Der Standort eines Fotos kann um
  Meter, seine Richtung um einige Grad danebenliegen. Paare, in denen sich
  dasselbe Gebäude nicht finden lässt, fallen weg.
- **Licht und Schatten werden nicht beurteilt.** Die Bilder entstehen ohne
  Grafikkarte, und dafür ist das nicht genau genug.
- **Alt und neu werden mit dem Auge verglichen.** Jede geänderte Regel hat
  ihren eigenen Test, und zwölf feste Orte werden vor und nach einer
  Änderung gezeichnet (nächster Abschnitt). Ob sie noch passen, wird
  angesehen, nicht gemessen.

## Damit eine Korrektur bleibt

Ein späterer Lauf weiß nichts von einem früheren. Er könnte also eine
bewusste Änderung als Fehler melden. Drei Dinge sollen das verhindern:

- **Eine Liste entschiedener Regeln** mit Begründung, die jeder Lauf
  zuerst liest.
- **Gegenbeispiele statt neuer Fehler.** Ein Foto, das einer entschiedenen
  Regel widerspricht, zählt als Gegenbeispiel zu ihr. Zurücknehmen kann
  sie nur ein Mensch.
- **Zwölf feste Orte in Dresden**, die vor und nach jeder Änderung an
  einer Regel gezeichnet werden. Was dort gestimmt hat, muss weiter
  stimmen.

## Wie es weitergeht

- [Wie der Viewer zu einer Angabe kommt](./methods.md): welche Werte
  gemessen sind und welche eine Regel erschließt.
- [Wie gut Frag die Stadt antwortet](./answer-quality.md): die andere
  Stelle, an der das Projekt die Arbeit einer KI prüft.
- Für Entwickler: [die geplanten Routinen](../../routines.md) (englisch).
