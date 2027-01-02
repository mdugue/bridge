# Was die Stadt weiß, und wie Frag die Stadt nachschlägt

*English: [What the city knows, and how Frag die Stadt looks it up](../en/city-database.md)*

*Frag die Stadt* beantwortet Fragen zur Stadt mit einem Sprachmodell. Was
so ein Modell von einer Stadt im Gedächtnis hat, ist lückenhaft und oft
falsch. Deshalb muss das, was es hier sagt, aus Daten kommen. Diese Seite
zeigt, wie diese Daten abgelegt sind, wie das Modell an sie herankommt und
was passiert, wenn etwas fehlt.

**Stand: beschlossen, noch nicht gebaut.** Was hier beschrieben ist, gibt es
als Prototyp für Dresden, und jede Zahl auf dieser Seite wurde am 2. Januar
2027 daran gemessen. Der heutige Viewer arbeitet noch auf die ältere Art:
mit zwölf einzelnen Werkzeugen, die vorbereitete Listen lesen. Die Gründe
für den Wechsel stehen in
[ADR 0072](../../adr/0072-what-the-city-knows-is-one-database-file.md), die
Schritte dorthin in [Plan 097](../../plans/097-city-database.md) (beide
englisch).

## Das Ganze in einem Bild

```mermaid
flowchart TB
  S["Offene Daten<br/>Vermessung, Kataster, OpenStreetMap,<br/>Wikidata, Wikipedia"] --> B["Einmal vorbereitet<br/>bereinigt, verknüpft, geprüft"]
  B --> D[("<b>Eine Datei je Stadt</b><br/>24 Tabellen")]
  Q["Deine Frage"] --> M["Sprachmodell"]
  M -->|"fragt in SQL"| D
  D -->|"Zeilen, und<br/>was fehlt"| M
  M --> A["Antwort"]
  M --> V["Die Ansicht fliegt hin"]
```

Alles, was die Stadt weiß, liegt in **einer Datei**: einer kleinen
Datenbank, die vorab erzeugt wird wie das 3D-Modell selbst. Man kann sie nur
lesen. Es gibt keinen Datenbankserver, und nichts über dich wird
hineingeschrieben.

Das Modell fragt diese Datei in **SQL**, einer Sprache, mit der man Fragen
an Tabellen stellt. Sprachmodelle schreiben sie gut, und eine Sprache deckt
auch Fragen ab, an die beim Bau des Viewers niemand gedacht hat. Vorher
brauchte jede Art von Frage ihr eigenes Werkzeug.

## Der Weg einer Frage

Du stehst in der Alaunstraße und fragst: *Welche Häuser in dieser Straße sind
älter als 150 Jahre?*

```mermaid
sequenceDiagram
  participant Y as Du
  participant M as Sprachmodell
  participant D as Stadt-Datenbank
  Y->>M: Frage, mit Ort und Uhrzeit
  M->>D: eine SQL-Abfrage
  Note over M,D: Der Server dazwischen erlaubt<br/>nur Lesen, höchstens 2 s
  D-->>M: 4 Zeilen, dazu: Baujahr bekannt<br/>bei 39 von 103 Häusern
  M-->>Y: die Antwort, mit der Lücke
  M-->>Y: die Ansicht zeigt die vier Häuser
```

Die Abfrage, die das Modell schreibt, sieht so aus (gekürzt):

```sql
select house_number, built_year, built_year_precision, building_type
from building join street on street.id = building.street_id
where street.name = 'Alaunstraße' and built_year < 1877
order by built_year
```

Und das kommt zurück:

| house_number | built_year | built_year_precision | building_type |
|---|---|---|---|
| 71b | 1860 | about | Villa |
| 49 | 1862 | exact | Mietshaus |
| 82 | 1875 | about | Mietshaus |
| 80 | 1875 | about | Mietshaus |

Die Antwort lautet dann: vier Häuser, das älteste eine Villa von etwa 1860,
und das Baujahr ist nur für 39 der 103 Häuser der Straße bekannt. Die Hälfte
aller Abfragen brauchte im Prototyp höchstens 1 ms; worauf du wartest, ist
das Modell.

## Woher das Wissen kommt

```mermaid
flowchart LR
  A["Vermessung<br/>3D-Gebäude"] --> H["Häuser"]
  W["Denkmallisten<br/>der Wikipedia"] --> H
  K["Wikidata"] --> H
  K --> P["Personen,<br/>verlorene Orte"]
  O["OpenStreetMap"] --> L["Läden, Bänke,<br/>Denkmäler, Straßen"]
  C["Stadt Dresden"] --> T["Bäume, Verkehrszählung,<br/>Hochwasser, Stadtteile"]
  Z["Zensus 2022"] --> G["Alter der<br/>Wohnhäuser"]
  F["Fahrplan"] --> X["Straßenbahnen"]
  I["Wikipedia-Artikel"] --> E["Texte zum Durchsuchen"]
```

Den größten Gewinn brachten die **Denkmallisten der Wikipedia**. Das
Landesamt für Denkmalpflege führt jedes geschützte Haus, und Freiwillige
pflegen daraus 133 Listen für Dresden. 5.187 ihrer Einträge liegen in dem
Gebiet, das das Modell zeigt. Jeder wurde über Straße und Hausnummer seinem
Haus zugeordnet, und über die Lage, wo die Adresse nicht reichte. Vorher war
das Baujahr bei 294 von 32.865 Häusern bekannt. Jetzt ist es bei 4.982
bekannt, fast alle davon Denkmale. Für ein gewöhnliches Haus fehlt es
weiterhin.

Auch gute Listen muss man genau lesen. Im ersten Anlauf galt ein Trakt eines
Krankenhauses als ältestes Haus der Stadt, gebaut 1415. Das Jahr gehörte zu
einer Madonna, die darin steht. Seitdem zählt als Baujahr nur, was die Liste
einem Gebäude zuschreibt, nicht einer Statue, einem Garten oder einer
Wetterfahne.

## Wie die Datenbank aufgebaut ist

Die Tabellen bilden fünf Gruppen. Straßen und Stadtteile verbinden sie,
damit *in dieser Straße* und *in diesem Stadtteil* für alles funktionieren.

```mermaid
flowchart TB
  O["<b>Ort</b><br/>district<br/>street"]
  H["<b>Häuser und<br/>ihre Geschichte</b><br/>building<br/>building_event<br/>heritage · passage"]
  P["<b>Menschen und<br/>Erinnerung</b><br/>person · lost_place<br/>monument<br/>stolperstein"]
  A["<b>Alltag</b><br/>business<br/>opening_time<br/>facility · institution"]
  G["<b>Grün, Verkehr,<br/>Zahlen</b><br/>tree · open_space · bridge<br/>structure · tram_stop<br/>traffic_count · census_cell"]
  O --- H
  O --- G
  H --- A
  H --- P
  O --- A
  O --- P
```

### Ein Haus aus der Nähe

Im Mittelpunkt steht das Haus. Wovon es mehrere geben kann, das hat eine
eigene Tabelle: Ein Haus kann abgebrannt und wieder aufgebaut sein, drei
Läden enthalten und zwei Architekten haben.

```mermaid
erDiagram
  street ||--o{ building : "steht in"
  district ||--o{ building : "liegt in"
  building ||--o{ building_event : "wurde gebaut, umgebaut"
  building ||--o{ building_heritage : "ist gelistet als"
  heritage ||--o{ building_heritage : "umfasst"
  building ||--o{ building_person : "hat zu tun mit"
  person ||--o{ building_person : "Architekt, Bauherr"
  building ||--o{ business : "beherbergt"
  business ||--o{ opening_time : "hat offen"
  building ||--o{ passage : "wird erzählt in"
  building {
    text name
    text house_number
    real height_m
    int built_year
    text built_year_precision
    int is_heritage
    int flooded_2002
  }
  building_event {
    int year_from
    int year_to
    text what
    text source
  }
  heritage {
    text dating
    text description
    text url
  }
  business {
    text category
    text cuisine
    text wheelchair
  }
```

### Alle Tabellen

| Tabelle | Eine Zeile ist | Zeilen |
|---|---|---|
| `district` | ein Stadtteil mit seiner Fläche | 64 |
| `street` | eine Straße: Länge, nach wem sie heißt, frühere Namen | 1.256 |
| `building` | ein Haus: Höhe, Geschosse, Dach, Baujahr, Nutzung, Hochwasser 2002 und 2013 | 32.865 |
| `building_event` | etwas, das mit einem Haus geschah: gebaut, umgebaut, ausgestattet | 6.192 |
| `heritage` | ein Eintrag der Denkmalliste im Wortlaut | 5.187 |
| `building_heritage` | welcher Eintrag zu welchem Haus gehört | 6.147 |
| `building_person` | wer ein Haus entwarf oder in Auftrag gab | 163 |
| `person` | ein Mensch, mit dem ein Haus, eine Straße oder ein verlorener Ort zu tun hat | 835 |
| `lost_place` | etwas, das es nicht mehr gibt: von wann bis wann | 364 |
| `monument` | eine Statue, ein Denkmal, ein Wandbild, mit Inschrift | 613 |
| `stolperstein` | ein Gedenkstein für einen Menschen, den die Nazis verfolgten | 304 |
| `institution` | ein Museum, eine Schule, eine Sammlung, getrennt von ihrem Haus | 125 |
| `business` | ein Laden, ein Café, eine Praxis | 6.083 |
| `opening_time` | eine Öffnungszeit an einem Wochentag | 20.940 |
| `facility` | eine Bank, ein Spielplatz, eine Toilette, ein Trinkbrunnen | 7.859 |
| `open_space` | ein Park, ein Platz, ein Friedhof | 289 |
| `tree` | ein Baum: Art, Höhe, Pflanzjahr | 60.026 |
| `bridge` | eine Brücke | 136 |
| `structure` | ein Schornstein, ein Mast, ein Wasserturm: hoch, aber kein Haus | 216 |
| `tram_stop` | eine Straßenbahnhaltestelle | 130 |
| `tram_departure` | eine Abfahrt im Fahrplan | 140.039 |
| `traffic_count` | ein gezählter Straßenabschnitt, Fahrzeuge am Tag | 1.877 |
| `census_cell` | 100 × 100 m mit ihren Wohnhäusern nach Alter | 2.188 |
| `passage` | ein Abschnitt eines Wikipedia-Artikels über ein Bauwerk | 1.621 |

Die Datei ist 35 MB groß. Tabellen und Spalten heißen englisch, die Werte
darin sind deutsch, weil auch die Antworten deutsch sind.

### Drei Regeln, die sie ehrlich halten

- **Ein Ding, eine Zeile, in der richtigen Tabelle.** Nach dem höchsten Haus
  gefragt, nannte ein früher Versuch einen Schornstein. Schornsteine und
  Masten haben jetzt eine eigene Tabelle, und ein Museum ist vom Haus
  getrennt, in dem es sitzt.
- **Ein Datum sagt, was es datiert.** Die Frauenkirche wurde 1726 begonnen
  und 2005 wieder vollendet. Beides stimmt, deshalb hat ein Haus Ereignisse
  und nicht nur ein Jahr. *Um 1900* bleibt *um 1900*.
- **Bekannte Antworten halten eine kaputte Datei auf.** Manches steht fest:
  Das höchste Haus ist das Neue Rathaus mit 100,3 m. Sagt die fertige Datei
  etwas anderes, wird sie nicht veröffentlicht.

## Was das Modell kann

Fünf Werkzeuge ersetzen die heutigen zwölf. Nur das erste liest die
Datenbank.

```mermaid
flowchart LR
  M["Sprachmodell"] --> Q["query_city<br/>die Datenbank fragen"]
  M --> P["show_places<br/>Orte markieren, hinfliegen"]
  M --> C["control_view<br/>Stil, Uhrzeit, Ebenen"]
  M --> G["measure_scene<br/>Abstand, Schatten, Sicht"]
  M --> L["get_live_values<br/>Elbpegel, Radzählung"]
  Q --> D[("Stadt-Datenbank")]
  P --> S["Die 3D-Stadt"]
  C --> S
  G --> S
  L --> N["Live-Quellen"]
```

Für jede Frage legt der Server ein paar kleine Tabellen neben die der Stadt:
wo du stehst und wie spät es ist (`visitor`), welche Häuser du siehst
(`in_view`) und was eine Wortsuche in den Texten fand (`hit`). Sie gelten für
diese eine Frage, danach sind sie weg. So werden *hier*, *jetzt* und *vor
mir* Teil einer Abfrage.

## Wenn etwas fehlt oder schiefgeht

- **Lücken reisen mit.** Mit den Zeilen schickt der Server, wie vollständig
  die Spalten sind: *built_year bekannt bei 4.982 von 32.865*. Das Modell
  soll das weitersagen, und ein leeres Feld heißt *unbekannt*, nie *nein*.
- **Nichts lässt sich ändern.** Die Datei wird nur zum Lesen geöffnet, und
  angenommen wird nur eine einzelne lesende Abfrage.
- **Nichts läuft ewig.** Eine Abfrage, die zu lange braucht, wird
  abgebrochen. Das Modell erfährt, warum, und kann nach weniger fragen.
- **Fehler kommen als Text zurück.** Ist das SQL falsch, liest das Modell die
  Meldung und verbessert sich. Das kam bei 9 der letzten 273 Abfragen vor.
- **Zahlen werden geprüft.** Jede Zahl in einer Antwort muss in dem
  vorkommen, was die Datenbank geliefert hat, oder daraus berechnet sein.

## Funktioniert das? Die Messung

Ob ein Modell solche Abfragen schreiben kann, war die offene Frage. 81 Fragen
gingen an zwei Modelle, mit den Tabellen des Prototyps und ohne weitere
Hilfe. Zu jeder Frage standen die richtigen Zeilen vorher fest, aus einer
eigenen Abfrage. Deshalb musste kein zweites Modell den Richter spielen. Jede
Antwort wurde dann daneben gelesen. 20 der Fragen waren neu: Sie entstanden
erst nach der letzten Verbesserung der Tabellen.

| Modell | 61 Fragen, an denen verbessert wurde | 20 neue Fragen |
|---|---|---|
| Claude Sonnet 5.6 | 60 richtig, 1 erkennbar unvollständig | **20 richtig** |
| Claude Haiku 5.5, denkt mehr nach | 55 richtig, 4 erkennbar unvollständig, 2 falsch | 18 richtig, 2 erkennbar unvollständig |
| Claude Haiku 5.5, denkt wenig nach | 55 richtig, 4 erkennbar unvollständig, 2 falsch | 15 richtig, 2 erkennbar unvollständig, 3 falsch |

*Erkennbar unvollständig* heißt: Die Antwort sagt selbst, was sie nicht
angesehen hat. *Falsch* heißt: Sie sagt es nicht, und darauf kommt es an. Ein
Beispiel: Ein Modell schnitt seine eigene Liste nach zehn Zeilen ab und
schloss daraus, dass nach Mitternacht keine Bahn mehr fährt.

Eine Antwort dauerte 4 bis 6 Sekunden (Median). Sie kostete mit Sonnet rund
1 Cent, mit Haiku höchstens ein Zehntel Cent.

Was das nicht sagt:

- Die richtigen Zeilen und das Nachlesen stammen beide von Claude. Ein Mensch
  hat sie noch nicht geprüft, und vier der vorbereiteten Abfragen waren
  selbst falsch und wurden berichtigt.
- Jedes Modell hat jede Frage einmal beantwortet. Wie stark die Ergebnisse
  schwanken, ist nicht bekannt.
- Sonnet beantwortete die 61 Fragen vor den letzten Verbesserungen; zehn
  davon wurden danach wiederholt, alle richtig.
- Erprobt ist nur Dresden, und nur das Antworten, nicht das Steuern der
  Ansicht.

## Was noch offen ist

- **Andere Städte.** Ihre Dateien sind nicht gebaut. Wo eine Stadt kein
  Baumkataster oder keine Verkehrszählung veröffentlicht, sind diese Tabellen
  leer, und das Modell muss das sagen.
- **Öffnungszeiten.** Bei 630 von 4.090 Betrieben konnte der Prototyp die
  angeschriebenen Zeiten nicht zerlegen, darunter das Verkehrsmuseum.
- **Lizenzen.** Die Texte der Wikipedia und die Daten von OpenStreetMap
  verlangen die Nennung und die Weitergabe unter gleichen Bedingungen. Was
  das für eine Datei heißt, die beides enthält, muss vor der Veröffentlichung
  geklärt sein.
