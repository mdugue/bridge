# Wie gut Frag die Stadt antwortet

*English: [How well Frag die Stadt answers](../en/answer-quality.md)*

*Frag die Stadt* beantwortet Fragen mit einem Sprachmodell, das du mit
deinem eigenen Schlüssel auswählst. Wie gut die Antworten sind, misst ein
Prüfstand: Er stellt dieselben Fragen an dieselben Orte, lässt mehrere
Modelle antworten und lässt jede Antwort bewerten. Diese Seite zeigt den
letzten Lauf, wie er gemessen wurde und was er nicht sagt.

**Die Zahlen sind vorläufig.** Die Antworten bewertet ein zweites
Sprachmodell, der Richter. Ob er so urteilt wie ein Mensch, ist noch
nicht geprüft. Bis dahin zeigen die Zahlen, wo es hakt, aber nicht, wie
gut die Antworten wirklich sind.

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
| `antwort` | Ist die Antwort richtig, belegt, knapp, und zeigt sie den Ort? | 0–2 |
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
- **Jev erkennt schwache Antworten recht gut.** Gegen das Urteil des
  Richters gemessen sind 81 % der Antworten, die Jev anzweifelt, wirklich
  nicht gut (Precision), und Jev findet 73 % der nicht guten (Recall). Das
  kostet für den ganzen Lauf rund einen Cent und im Median 131 ms.
- **Fragen nach dem Moment scheitern an den Daten.** „Wo fährt hier
  gerade eine Straßenbahn?“, „Wo wird hier gerade am meisten Rad
  gefahren?“ und „Welche Straße ist am stärksten befahren?“ waren bei
  Haiku 0 von 19 Mal gut, bei Sonnet 2 von 19. Kein Werkzeug liefert
  heute Zählwerte oder Bahnpositionen. Diese Fragen bietet der Viewer an,
  sobald die passende Datenebene an ist.
- **Die Ortsfragen tragen.** Bei Fragen zu einem Gebäude oder Platz (27
  Fälle) war Haiku 15 Mal gut, Sonnet 11 Mal.

## Was der Lauf nicht sagt

- **Der Richter ist nicht geprüft.** Er nennt rund die Hälfte aller
  Antworten beider Modelle „erfunden“. Ob die Modelle so viel erfinden
  oder der Richter zu streng ist, zeigt erst der Abgleich mit Urteilen
  von Hand.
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

Als Nächstes wird der Richter gegen Urteile von Hand abgeglichen. Danach
läuft der Prüfstand auf einem festen Satz Fragen, deren richtige
Antworten aus dem Stadtwissen bekannt sind, mit Wiederholungen. Erst dann
entscheidet eine Messung, ob *Frag die Stadt* das Modell selbst wählen
sollte. Im Betrieb zählen die Fehler- und Leistungsberichte seit dem 28.
Dezember nur, wie die Antworten liefen, nie ihren Inhalt
([Datenschutz](/datenschutz#frag-die-stadt)).
