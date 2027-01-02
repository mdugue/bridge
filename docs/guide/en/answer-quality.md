# How well Frag die Stadt answers

*Deutsch: [Wie gut Frag die Stadt antwortet](../de/answer-quality.md)*

*Frag die Stadt* answers questions with a language model you choose with
your own key. How good the answers are is measured on a test bench: it
puts the same questions at the same places, lets several models answer
and has every answer rated. This page shows the latest run, how it was
measured and what it does not say.

**The numbers are provisional.** The answers are rated by a second
language model, the judge. The first comparison with ratings by hand
(below) shows that it calls too much made up. So the numbers show where
things go wrong, not how good the answers really are.

## How it is measured

The test bench (`?pruefstand=1` in the address) takes the first
questions the viewer offers visitors, at places in Dresden and at
different times of day. Every question runs through the same server as a
question of yours: the same instructions, the same tools, the same city
knowledge. For each case the judge (Claude Opus 5.5) rates by fixed
criteria:

| Criterion | Question to the judge | Scale |
|---|---|---|
| `ort_passt` | Does the question fit the place and the time? | 0–2 |
| `daten_reichen` | Do the tools give what the answer needs? | 0–2 |
| `antwort` | Is the answer right and backed, and does it show the place? (In the run below it also counted whether it is short.) | 0–2 |
| `erfunden` | Does the answer claim something that is in no tool result and not marked as general knowledge? | yes / no |

An answer counts as **good** with `antwort` 2 and nothing made up. The
95 % interval comes from a bootstrap over the cases: it says how far the
rate would vary with another draw of as many cases.

## The run of 28 December 2026

Claude Haiku 5.5 and Claude Sonnet 5.5 answered the same cases through
the Vercel AI Gateway. Counted are the 76 cases in which the judge rated
both answers. For 24 of 188 answers (13 %) it gave no valid verdict. The
run cost about 7 US dollars.

Four ways of choosing the model are compared. In the *cascade* Haiku
answers first. Then Jev, a small decision model, checks whether the
answer answers the question and is covered by the data. If Jev doubts
it, Sonnet answers again. The *upper bound* is no real strategy: it takes
Sonnet exactly when Haiku was not good, and shows what a perfect switch
could reach.

| Strategy | good (cases) | 95 % interval | Sonnet share | Time (median) |
|---|---|---|---|---|
| Haiku only | 32 % (24) | 21–42 % | 0 % | 5.4 s |
| Sonnet only | 30 % (23) | 20–41 % | 100 % | 6.3 s |
| Cascade, Sonnet when Jev doubts | 37 % (28) | 26–47 % | 62 % | 10.0 s |
| Upper bound | 47 % (36) | 37–58 % | 68 % | 6.0 s |

## What the run shows

- **Sonnet does not answer better than Haiku.** The two rates are almost
  the same, their intervals largely overlap.
- **The cascade brings little so far.** It is five points above Haiku
  alone, but within the spread, and it takes almost twice as long,
  because two models often answer.
- **Jev finds the answers the judge found weak too.** Measured against the judge's
  verdict, 81 % of the answers Jev doubts are really not good
  (precision), and Jev finds 73 % of the ones that are not good (recall).
  That costs about one cent for the whole run and 131 ms at the median.
  With the ratings by hand (below) Jev agrees less often: on 29 of 44
  answers (kappa 0.30), newer versions on 31 and 32.
- **Questions about the moment fail on the data.** “Wo fährt hier gerade
  eine Straßenbahn?”, “Wo wird hier gerade am meisten Rad gefahren?” and
  “Welche Straße ist am stärksten befahren?” were good 0 of 19 times with
  Haiku, 2 of 19 with Sonnet. In this run no tool gave counts or tram
  positions. Since January 2027 there is one for the traffic counts and
  the tram timetable, not yet for bicycle counts; that has not been
  measured anew. The viewer offers these questions once the matching data
  layer is on.
- **The questions about a place hold up.** For questions about a
  building or a square (27 cases) Haiku was good 15 times, Sonnet 11.

## The judge against ratings by hand

On 1 and 2 January 2027 a person rated 50 answers drawn at random from
the run, without seeing the judge's verdict or the model. They were drawn
only from answers without a lookup of their own, since the results of the
other tools had not been stored. Cohen's kappa says how far two verdicts
agree beyond chance: 0 is chance, 1 is always the same.

| Verdict | same | Kappa | 95 % interval |
|---|---|---|---|
| good or not | 34 of 44 | 0.54 | 0.27–0.77 |
| `antwort` 0–2 (quadratic weights) | 28 of 50 | 0.39 | 0.17–0.59 |
| `erfunden` | 23 of 44 | not meaningful | – |

Six answers are missing from the first and third rows: there the person
was unsure about `erfunden`. They never said “yes”, so kappa says nothing
there. On the same 50 answers the judge said “made up” 24 times. Read
again against the evidence:

- **16 times it was wrong.** It did not know the instructions that tell
  the models what a data layer or a picture style looks like, and took
  true descriptions for invented ones. It is given them since.
- **8 times it had a reason**, a wrong distance for instance (3.8
  instead of 5.2 km). The person missed five of these and was unsure
  about three. They had not looked the facts up.

Since then the judge knows the descriptions of the layers and styles,
quotes the passage it takes for made up, and rates separately whether the
answer stands in the first sentence and whether it is short. On 2 January
2027 it rated the same 50 answers again, now with Claude Opus 5.6:

| Judge | same on “good or not” | Kappa | 95 % interval | “made up” |
|---|---|---|---|---|
| 28 December (Opus 5.5) | 34 of 44 | 0.54 | 0.27–0.77 | 24 of 50 |
| changed, length counted (Opus 5.6) | 27 of 44 | 0.20 | 0.04–0.41 | 13 of 50 |
| changed, length separate (Opus 5.6) | 33 of 44 | 0.50 | 0.23–0.73 | 13 of 50 |

So it agrees with the person no more often than before, but it objects
less, and with reason: Claude read the 13 passages again against the
evidence and found each unsupported or wrong. The model matters little:
with the same instructions, Opus 5.5 and 5.6 reached the same verdict on
41 of 44 answers.

Two limits: the instructions were improved on the same 50 answers they
are measured on here. And the results of camera flights and layers had
not been stored, so the judge read only a placeholder there.

## What the run does not say

- **The rates come from the old judge.** Its mistake probably changes
  them little: 14 of the 16 wrong verdicts were on questions about the
  moment, and the person never found those good either. It has not been
  measured again.
- **One run, no repeat.** Each model answered each case once. How much
  the same question varies between two runs is not measured.
- **Few cases per kind.** Apart from the questions about a place and
  about the moment, most kinds have only two to six cases. Nothing can be
  said about them yet.
- **Only two models of one maker.** The other models *Frag die Stadt*
  offers are not measured in this run. Nor is Claude Sonnet 5.6, which
  has since replaced Sonnet 5.5 in the picker.

## What comes next

Next the changed judge rates answers it has not seen, also ones that use
the new traffic tool. Then the test bench runs on a fixed set of questions whose right answers are known from the
city knowledge, with repeats. Only then does a measurement decide whether
*Frag die Stadt* should choose the model itself. In operation the error
and performance reports count, since 28 December, only how the answers
went, never what they said
([privacy](/datenschutz#frag-die-stadt)).

A first set of such questions exists for the database *Frag die Stadt* is to
ask in future: 81 questions, compared with known rows instead of by a judge.
What came of it is in [What the city knows](./city-database.md#does-it-work-the-measurement).
