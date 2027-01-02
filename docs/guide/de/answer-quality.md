# Wie gut Frag die Stadt antwortet

*English: [How well Frag die Stadt answers](../en/answer-quality.md)*

*Frag die Stadt* beantwortet Fragen mit einem Sprachmodell, das du mit
deinem eigenen Schlüssel auswählst. Wie gut die Antworten sind, misst ein
Prüfstand: Er stellt dieselben Fragen an dieselben Orte, lässt mehrere
Modelle antworten und lässt jede Antwort bewerten. Diese Seite zeigt den
letzten Lauf, wie er gemessen wurde und was er nicht sagt.

**Die Zahlen sind vorläufig.** Die Antworten bewertet ein zweites
Sprachmodell, der Richter. Der erste Abgleich mit Urteilen von Hand
(unten) zeigt: Er nennt zu oft etwas erfunden. Die Zahlen zeigen also, wo
es hakt, aber nicht, wie gut die Antworten wirklich sind.

## So wird gemessen

Der Prüfstand (`?pruefstand=1` in der Adresse) nimmt die ersten Fragen,
die der Viewer Besuchern anbietet, an Orten in Dresden und zu
verschiedenen Tageszeiten. Jede Frage läuft durch denselben Server wie
eine Frage von dir: gleiche Anweisungen, gleiche Werkzeuge, gleiches
Stadtwissen. Für jeden Fall bewertet der Richter (Claude Opus 5.5) mit
festen Kriterien:

| Kriterium | Frage an den Richter | Skala |
|---|---|---|
| `ort_passt` | Passt die Frage zu Ort und Uhrzeit? | 0–2 |
| `daten_reichen` | Liefern die Werkzeuge, was die Antwort braucht? | 0–2 |
| `antwort` | Ist die Antwort richtig und belegt, und zeigt sie den Ort? (Im Lauf unten zählte auch, ob sie knapp ist.) | 0–2 |
| `erfunden` | Behauptet die Antwort etwas, das in keinem Werkzeugergebnis steht und nicht als allgemeines Wissen gekennzeichnet ist? | ja / nein |

Als **gut** zählt eine Antwort mit `antwort` 2, in der nichts erfunden
ist. Das 95 %-Intervall kommt aus einem Bootstrap über die Fälle: Es sagt,
wie weit die Quote bei einer anderen Auswahl gleich vieler Fälle
schwanken würde.

## Der Lauf vom 28. Dezember 2026

Claude Haiku 5.5 und Claude Sonnet 5.5 beantworteten dieselben Fälle über
das Vercel AI Gateway. Gezählt sind die 76 Fälle, in denen der Richter
beide Antworten bewertet hat. Bei 24 von 188 Antworten (13 %) gab er
kein gültiges Urteil ab. Der Lauf kostete rund 7 US-Dollar.

Verglichen sind vier Arten, das Modell zu wählen. Bei der *Kaskade*
antwortet zuerst Haiku. Dann prüft Jev, ein kleines Entscheidungsmodell,
ob die Antwort die Frage beantwortet und von den Daten gedeckt ist.
Zweifelt Jev, antwortet Sonnet noch einmal. Die *Obergrenze* ist keine
echte Strategie: Sie nimmt Sonnet genau dann, wenn Haiku nicht gut war,
und zeigt, was eine perfekte Weiche erreichen könnte.

| Strategie | gut (Fälle) | 95 %-Intervall | Anteil Sonnet | Zeit (Median) |
|---|---|---|---|---|
| nur Haiku | 32 % (24) | 21–42 % | 0 % | 5,4 s |
| nur Sonnet | 30 % (23) | 20–41 % | 100 % | 6,3 s |
| Kaskade, Sonnet wenn Jev zweifelt | 37 % (28) | 26–47 % | 62 % | 10,0 s |
| Obergrenze | 47 % (36) | 37–58 % | 68 % | 6,0 s |

## Was der Lauf zeigt

- **Sonnet antwortet nicht besser als Haiku.** Die beiden Quoten liegen
  fast gleich, ihre Intervalle decken sich weitgehend.
- **Die Kaskade bringt bisher wenig.** Sie liegt fünf Punkte über Haiku
  allein, aber innerhalb der Streuung, und sie braucht fast doppelt so
  lange, weil oft zwei Modelle antworten.
- **Jev findet die Antworten, die auch der Richter schwach fand.** Gegen das Urteil des
  Richters gemessen sind 81 % der Antworten, die Jev anzweifelt, wirklich
  nicht gut (Precision), und Jev findet 73 % der nicht guten (Recall). Das
  kostet für den ganzen Lauf rund einen Cent und im Median 131 ms. Mit den
  Urteilen von Hand (unten) stimmt Jev seltener überein: bei 29 von 44
  Antworten (Kappa 0,30), neuere Fassungen bei 31 und 32.
- **Fragen nach dem Moment scheitern an den Daten.** „Wo fährt hier
  gerade eine Straßenbahn?“, „Wo wird hier gerade am meisten Rad
  gefahren?“ und „Welche Straße ist am stärksten befahren?“ waren bei
  Haiku 0 von 19 Mal gut, bei Sonnet 2 von 19. In diesem Lauf lieferte kein
  Werkzeug Zählwerte oder Bahnpositionen. Seit Januar 2027 gibt es eines
  für die Verkehrszählung und den Straßenbahnfahrplan, für Radzählungen
  noch nicht; neu gemessen ist das nicht. Diese Fragen bietet der Viewer
  an, sobald die passende Datenebene an ist.
- **Die Ortsfragen tragen.** Bei Fragen zu einem Gebäude oder Platz (27
  Fälle) war Haiku 15 Mal gut, Sonnet 11 Mal.

## Der Richter gegen Urteile von Hand

Am 1. und 2. Januar 2027 hat ein Mensch 50 zufällig gezogene Antworten aus
dem Lauf bewertet, ohne das Urteil des Richters oder das Modell zu
sehen. Gezogen wurde nur aus Antworten ohne eigenes Nachschlagen, weil die
Ergebnisse der anderen Werkzeuge nicht gespeichert waren. Cohens Kappa sagt,
wie weit zwei Urteile über den Zufall hinaus übereinstimmen: 0 ist
Zufall, 1 ist immer gleich.

| Urteil | gleich | Kappa | 95 %-Intervall |
|---|---|---|---|
| gut oder nicht | 34 von 44 | 0,54 | 0,27–0,77 |
| `antwort` 0–2 (quadratisch gewichtet) | 28 von 50 | 0,39 | 0,17–0,59 |
| `erfunden` | 23 von 44 | nicht aussagekräftig | – |

Sechs Antworten fehlen in der ersten und dritten Zeile: Dort war der
Mensch bei `erfunden` unsicher. „Ja“ hat er nie gesagt, deshalb sagt
Kappa dort nichts. Der Richter sagte bei denselben 50 Antworten 24 Mal
„erfunden“. Nachgelesen an den Belegen:

- **16 Mal lag er falsch.** Er kannte die Anweisung nicht, aus der die
  Modelle wissen, wie eine Datenebene oder ein Bildstil aussieht, und
  hielt richtige Beschreibungen für ausgedacht. Seitdem bekommt er sie.
- **8 Mal hatte er einen Grund**, zum Beispiel bei einer falschen
  Entfernung (3,8 statt 5,2 km). Davon hat der Mensch fünf übersehen und
  war bei dreien unsicher. Er hat die Fakten nicht nachgeschlagen.

Seither kennt der Richter die Beschreibungen der Ebenen und Stile, zitiert
die Stelle, die er für erfunden hält, und bewertet getrennt, ob die
Antwort im ersten Satz steht und ob sie knapp ist. Am 2. Januar 2027 hat
er dieselben 50 Antworten noch einmal bewertet, jetzt mit Claude Opus 5.6:

| Richter | „gut oder nicht“ gleich | Kappa | 95 %-Intervall | „erfunden“ |
|---|---|---|---|---|
| 28. Dezember (Opus 5.5) | 34 von 44 | 0,54 | 0,27–0,77 | 24 von 50 |
| geändert, Länge zählte mit (Opus 5.6) | 27 von 44 | 0,20 | 0,04–0,41 | 13 von 50 |
| geändert, Länge getrennt (Opus 5.6) | 33 von 44 | 0,50 | 0,23–0,73 | 13 von 50 |

Er stimmt also nicht öfter mit dem Menschen überein als vorher, aber er
beanstandet weniger, und das mit Grund: Claude hat die 13 Stellen an den
Belegen nachgelesen und fand jede unbelegt oder falsch. Das Modell macht
wenig aus: Opus 5.5 und 5.6 kamen mit derselben Anweisung bei 41 von 44
Antworten zum selben Urteil.

Zwei Einschränkungen: Die Anweisung wurde an denselben 50 Antworten
verbessert, an denen sie hier gemessen ist. Und die Ergebnisse von
Kamerafahrten und Ebenen waren nicht gespeichert, der Richter las dort
nur einen Platzhalter.

## Was der Lauf nicht sagt

- **Die Quoten stammen vom alten Richter.** Viel ändert sein Fehler an
  ihnen wohl nicht: 14 der 16 falschen Urteile trafen Fragen nach dem
  Moment, und die fand auch der Mensch nie gut. Nachgemessen ist es nicht.
- **Ein Lauf, keine Wiederholung.** Jedes Modell antwortete auf jeden
  Fall einmal. Wie stark dieselbe Frage zwischen zwei Läufen schwankt, ist
  nicht gemessen.
- **Wenige Fälle je Art.** Neben den Orts- und Momentfragen haben die
  meisten Arten nur zwei bis sechs Fälle. Für sie lässt sich noch nichts
  sagen.
- **Nur zwei Modelle eines Anbieters.** Die anderen Modelle, die
  *Frag die Stadt* anbietet, sind in diesem Lauf nicht gemessen. Auch
  Claude Sonnet 5.6 nicht, das Sonnet 5.5 in der Auswahl seither
  abgelöst hat.

## Wie es weitergeht

Als Nächstes bewertet der geänderte Richter Antworten, die er noch nicht
kennt, auch solche mit dem neuen Werkzeug für den Verkehr. Danach
läuft der Prüfstand auf einem festen Satz Fragen, deren richtige
Antworten aus dem Stadtwissen bekannt sind, mit Wiederholungen. Erst dann
entscheidet eine Messung, ob *Frag die Stadt* das Modell selbst wählen
sollte. Im Betrieb zählen die Fehler- und Leistungsberichte seit dem 28.
Dezember nur, wie die Antworten liefen, nie ihren Inhalt
([Datenschutz](/datenschutz#frag-die-stadt)).

Ein erster Satz solcher Fragen besteht für die Datenbank, die *Frag die
Stadt* künftig fragen soll: 81 Fragen, verglichen mit bekannten Zeilen statt
durch einen Richter. Was dabei herauskam, steht in
[Was die Stadt weiß](./city-database.md#funktioniert-das-die-messung).
