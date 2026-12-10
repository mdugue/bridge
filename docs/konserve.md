# Writing the Konserve

*Frag die Stadt* answers a few questions ahead, so a visitor without a
key sees what the city guide can do
([ADR 0056](./adr/0056-frag-die-stadt-runs-on-the-visitors-key.md)).
They are a file, `data/<site>/frag/konserve.json` (`lib/city/konserve.ts`
is its shape). The build publishes it as `konserve.json`, with each
answer's landmarks resolved to the places it shows. The card offers the
four answers whose landmark stands nearest the visitor above the key form,
and *Alle zeigen* lists the rest. A tap plays one: its text, its sources,
and a flight to its places. It is marked "Vorab erzählt von <by> (KI),
<written>".

## The file

- `by`, `written`: the model that wrote it, and the day.
- One entry in `antworten` per question:
  - `id`: lower-case words joined by `-`.
  - `frage`: the question as the card offers it.
  - `text`: the answer's paragraphs.
  - `orte`: the landmarks it is about, as Wikidata ids, the main one first.
  - `quellen`: each with a label and an https URL.
  - `folgefragen`: optional; the card suggests the first one for asking with a key.

## What an answer may say

Only what its landmarks' facts hold. `scripts/konserve.test.ts` reads
the committed Wikidata excerpt (`data/<site>/wissen/wikidata.json`) and
weighs every sentence with the check the card runs on a live answer
(`lib/city/ask-evidence.ts`). It is stricter here, and every sentence must
pass on at least one of these:

- a number or year the facts hold (a year exactly, a measure within 6 %);
- a century that fits such a year;
- a name the facts hold, as whole words: the landmark's label, or a
  Wikidata statement such as the architect, the style or the material.

A sentence that is true but bears none of these fails the check. Write it
so it names what the facts name ("im Stil der Neorenaissance", not "im
historistischen Stil"), or leave it out. Wikidata's labels are the
vocabulary: the excerpt's "Entstehung" is a year, and an answer says
"als Entstehung nennt Wikidata 1711", not "1711 fertiggestellt".

## When the data moves

A new Wikidata excerpt or a re-bake can drop a fact or a landmark. The
test then names the answer and the sentence. A landmark the bake no
longer holds is left out of the answer's places, the build logs it, and
the answer itself stays.
