# How well Frag die Stadt answers

*Deutsch: [Wie gut Frag die Stadt antwortet](../de/answer-quality.md)*

*Frag die Stadt* answers questions with a language model you choose with
your own key. How good the answers are is measured on a test bench: it
puts the same questions at the same places, lets several models answer
and has every answer rated. This page shows the latest run, how it was
measured and what it does not say.

**The numbers are provisional.** The answers are rated by a second
language model, the judge. Whether it judges as a person would has not
been checked yet. Until then the numbers show where things go wrong, not
how good the answers really are.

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
| `antwort` | Is the answer right, backed, short, and does it show the place? | 0–2 |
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
- **Jev spots weak answers fairly well.** Measured against the judge's
  verdict, 81 % of the answers Jev doubts are really not good
  (precision), and Jev finds 73 % of the ones that are not good (recall).
  That costs about one cent for the whole run and 131 ms at the median.
- **Questions about the moment fail on the data.** “Wo fährt hier gerade
  eine Straßenbahn?”, “Wo wird hier gerade am meisten Rad gefahren?” and
  “Welche Straße ist am stärksten befahren?” were good 0 of 19 times with
  Haiku, 2 of 19 with Sonnet. No tool gives counts or tram positions
  today. The viewer offers these questions once the matching data layer
  is on.
- **The questions about a place hold up.** For questions about a
  building or a square (27 cases) Haiku was good 15 times, Sonnet 11.

## What the run does not say

- **The judge is not checked.** It calls about half of all answers of
  both models “made up”. Whether the models make up that much or the
  judge is too strict only a comparison with verdicts by hand will show.
- **One run, no repeat.** Each model answered each case once. How much
  the same question varies between two runs is not measured.
- **Few cases per kind.** Apart from the questions about a place and
  about the moment, most kinds have only two to six cases. Nothing can be
  said about them yet.
- **Only two models of one maker.** The other models *Frag die Stadt*
  offers are not measured in this run. Nor is Claude Sonnet 5.6, which
  has since replaced Sonnet 5.5 in the picker.

## What comes next

Next the judge is compared with verdicts by hand. Then the test bench
runs on a fixed set of questions whose right answers are known from the
city knowledge, with repeats. Only then does a measurement decide whether
*Frag die Stadt* should choose the model itself. In operation the error
and performance reports count, since 28 December, only how the answers
went, never what they said
([privacy](/datenschutz#frag-die-stadt)).
