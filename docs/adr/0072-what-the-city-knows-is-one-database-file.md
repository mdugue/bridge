# ADR 0072: What the city knows is one read-only database file, and a model asks it in SQL

- **Status:** accepted, not built yet ([plan 097](../plans/097-city-database.md));
  until it is, ADR 0055 (point 1) and ADR 0056 (point 2) describe the code
- **Date:** 2027-01

## Context

*Frag die Stadt* reads the Stadtwissen through a dozen tools, each made for
one kind of question: searching, counting, ranking, measuring, traffic. A
question nobody foresaw needs another tool, and a question that joins two
things (shops in listed houses that were flooded) has none. The data behind
them are lists shaped for the viewer: a chimney and a house stand in one
list, a museum's founding year passes for its building's. A model that can
join and count for itself needs clean tables, not more tools.

## Decision

1. **The bake writes one SQLite file per city.** It holds everything the
   city knows and nothing about a visitor. It is a static file in the sense
   of ADR 0001: written ahead, only read by the stateless function,
   replaced as a whole by the next bake.
2. **The schema is normalised.** One thing is one row in one table: a house
   (`building`), what stands but is no house (`structure`), who is at home
   in it (`institution`, `business`). What can happen more than once is a
   table of events (`building_event`), a date keeps its precision, every
   place carries its street and district. Tables and columns have English
   names, the values are the city's German.
3. **The model gets five tools** in place of today's: `query_city` (one
   `SELECT`, with an optional word search over the texts), `show_places`,
   `control_view`, `measure_scene`, `get_live_values`. The prompt carries
   the schema, short, with what a column means and when it is empty.
4. **The question's own context is tables too**: where the visitor stands
   and when (`visitor`), the houses in view (`in_view`), the word search's
   hits (`hit`), made for the request and dropped with it.
5. **A result says what it does not know.** The server adds how complete the
   columns in use are. `NULL` is *unknown*, never *no*.
6. **A query runs in a process of its own** with a time limit, because a
   running SQLite query cannot be stopped from a worker thread. Only one
   reading statement is accepted; its rows and their length are capped.
7. **Known answers guard the bake.** A short list of facts that are certain
   (the tallest house is the Neues Rathaus) is asked of every finished file;
   a wrong one fails the build.
8. **A change to schema, prompt or model is measured** on fixed questions
   whose rows are known from a query of their own. A new batch of questions
   the schema was not tuned on decides.

## Consequences

- The schema is an interface: a renamed column changes the prompt, the
  questions and the guide page
  ([city-database](../guide/en/city-database.md)) in the same commit.
- The file is tens of megabytes a city. The function carries only the city
  it answers for, and the browser never loads it (ADR 0047).
- Row text from Wikipedia and OpenStreetMap is data, never an instruction to
  the model, and its source and licence travel with it.
- When it is built, points 1 of ADR 0055 and 2 of ADR 0056 are rewritten.

## Alternatives

- **One tool per kind of question** (today), or fewer, broader ones over the
  same lists: none of them joins, and the lists' mixed-up rows stay.
- **A vector database:** similarity finds texts, it does not count, rank or
  join. Word search with the model's own search words found as many passages
  as embeddings; those stay an option for the briefing.
- **A hosted database:** operations, a secret and a network hop for data
  that changes only with a bake.
- **SQLite in the browser:** tens of megabytes on a phone (ADR 0047).
