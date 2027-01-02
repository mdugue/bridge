# 097 — What the city knows as one database file, asked in SQL

**Status:** TODO (decided 2027-01-02, ADR 0072; prototype and measurement
done for Dresden, nothing in the repository yet)

> **Executor instructions.** Read
> [ADR 0072](../adr/0072-what-the-city-knows-is-one-database-file.md),
> 0055, 0056 and 0024, the guide page
> [city-database](../guide/en/city-database.md), and the `new-bake-step`
> and `docs-upkeep` skills first. Each step is a PR of its own and leaves
> `bun run verify` green. A run against a paid model needs the maintainer's
> yes with its price. Honour the STOP conditions. Update this plan's row in
> [README.md](./README.md) when you stop.

## Context

*Frag die Stadt* answers through twelve tools over the Stadtwissen's JSON
files (ADR 0055, 0056). Each tool covers one kind of question, and none
joins two things. The maintainer chose one normalised database per city and
SQL instead, with new English tool names and five tools. A prototype of the
file and a measurement with real models came first, because the open question
was whether a small, cheap model writes the SQL reliably.

## Findings (Dresden, 2027-01-02)

### The file

- 24 tables, 35 MB (11 MB gzipped), built in well under a minute. The row
  counts are in the guide page. **Only part of it comes from files the
  repository already has**; the prototype fetched the rest by hand:

  | Source | Fills | In the repository |
  |---|---|---|
  | LoD2, OSM's facts on buildings, landmarks with their Wikidata excerpt | `building`, `structure`, part of `institution` and `building_person` | yes |
  | tree cadastre, bridges, monuments, traffic counts, tram timetable | `tree`, `bridge`, part of `monument`, `traffic_count`, `tram_stop`, `tram_departure` | yes |
  | heritage lists | `heritage`, `building_heritage`, `building_event`, most building years | no |
  | the OSM extract's streets, businesses, benches, memorials, open spaces | `street`, `business`, `opening_time`, `facility`, `stolperstein`, `open_space`, part of `monument` | the extract is fetched, no step reads these |
  | Wikidata beyond the landmarks | `person`, `lost_place`, `street.named_after`, part of `institution` | no |
  | the city's districts and flood areas, the 2022 census grid | `district`, `building.flooded_*`, `census_cell` | no |
  | Wikipedia's articles | `passage` | no |
- Joining found faults the lists had hidden: 56 of 130 tram stops had no
  position (names differ between timetable and OSM; the timetable's own
  geometry has them all), no tree knew its street, chimneys ranked as the
  tallest houses, a museum's founding year stood as its building's.
- Building years: 294 houses from OSM and Wikidata, 4 982 with the heritage
  lists ([data-streams](../data-streams.md), "Wikipedia's lists"). A dating
  counts only if its bracket names a building: 55 houses had first taken the
  year of a statue, a weathervane or a garden, and a hospital wing stood as
  the oldest house (1415). Found after the measurement; the rows of all 81
  gold queries stayed the same. Still open: a house takes the *first* phase
  of its entry, so the Albertinum reads 1559 for the armoury at its core and
  1884–1889 is only in `building_event`.
- Of 4 090 businesses with written opening hours, 630 stayed without a slot
  (month ranges, `Dec 24 off`, open ends). The npm parser `opening_hours`
  is LGPL-3.0-only: decide before using it.

### The query

- 273 stored queries, run again: median 1 ms, nine in ten under 18 ms. Three
  hit the 2 s limit, all for one question (benches near tall trees, a join
  without a box around the visitor).
- A running query does not stop when its worker thread is terminated (still
  running 8 s later). A child process starts in 25 ms and dies in 2 ms.
  Tried locally, not on Vercel.
- `node:sqlite` (Node 22, still marked experimental) and `bun:sqlite` both
  open the file read-only and have FTS5.

### The measurement

81 questions, each with its own gold query; no judge model. 61 were used to
improve the schema's text between two runs, 20 were written after that.
Setting: the schema text (5 KB) and one tool, at most five queries.

| Model, effort | 61 questions | 20 new | Queries / SQL errors | Median |
|---|---|---|---|---|
| Sonnet 5.6, low | 60 right, 1 openly incomplete (first run) | 20 right | 96 / 3 | 4.6–6.0 s |
| Haiku 5.5, medium | 55, 4 openly incomplete, 2 wrong | 18, 2 openly incomplete | 125 / 4 | 5.6–5.7 s |
| Haiku 5.5, low | 55, 4 openly incomplete, 2 wrong | 15, 2 openly incomplete, 3 wrong | 111 / 3 | 3.8–4.6 s |

All runs together cost about 1.60 USD: 1.0 to 1.4 cents a question with
Sonnet, 0.1 cent or less with Haiku. Ten of Sonnet's 61 were repeated on the
improved text, all right (14 queries, 1 error, beside the table's).

What the wrong answers had in common, and what follows for the build:

- **A limit read as the whole.** A model's own `LIMIT 10` cut the night
  trams off; it then said there were none. The result must say that a limit
  was reached.
- **A cut radius read as the whole.** The tallest house *within 1.5 km* of
  each district was given as the district's tallest.
- **Looking in one place only.** Works of one architect sought in
  `building_person` (4) and not in the heritage texts (36). Names found in
  texts should become rows at bake time.
- **Hedging where nothing is missing**, and the reverse. The coverage note
  counts a whole column; it should count the rows the query was about.

The gold queries and the reading against them are Claude's. Four gold
queries were wrong and were corrected. The maintainer has not checked them.

## The schema

`→` is a reference. `x`, `y` are metres in the site's UTM zone; every table
of places has them, and a `district_id`.

| Group | Table | Columns beyond `id`, `x`, `y`, `district_id` |
|---|---|---|
| Place | `district` | name, area_km2 |
| | `street` | name, named_after, named_after_person_id → person, former_names, length_m, vehicles_per_day |
| Houses | `building` | name, description, building_type, official_use, street_id → street, house_number, height_m, height_basis, floors, roof_form, built_year, built_year_precision, built_year_source, style, is_heritage, flooded_2002, flooded_2013, ground_m, fame, wikidata_id |
| | `building_event` | building_id → building, year_from, year_to, precision, what, source |
| | `heritage` | official_id, name, kind, dating, description, address, street_id → street, url |
| | `building_heritage` | building_id → building, heritage_id → heritage |
| | `building_person` | building_id → building, person_id → person, role |
| | `passage` | building_id → building, title, heading, text, url |
| People and memory | `person` | name, description, born_year, died_year, gender, occupations |
| | `lost_place` | wikidata_id, name, type, description, built_year, lost_year, architect_id → person |
| | `monument` | name, type, artist, year, material, inscription |
| | `stolperstein` | name, inscription, born_year, laid_year, street_id → street, house_number |
| Everyday | `business` | name, category_group, category, cuisine, street_id → street, house_number, building_id → building, wheelchair, vegan, outdoor_seating, opening_hours_text |
| | `opening_time` | business_id → business, weekday, opens, closes |
| | `facility` | type, name, wheelchair, fee |
| | `institution` | wikidata_id, name, type, description, founded_year, building_id → building |
| Green, traffic, numbers | `tree` | species, species_latin, genus, height_m, planted_year, street_id → street |
| | `open_space` | name, type, area_m2 |
| | `bridge` | name, type, length_m, structure, over_water_m |
| | `structure` | type, height_m |
| | `tram_stop` | name |
| | `tram_departure` | stop_id → tram_stop, line, towards, day_type, departs, after_midnight |
| | `traffic_count` | street_id → street, street_name, vehicles_per_day, year, method |
| | `census_cell` | residential_buildings, built_before_1919, built_1919_1949, built_1950_1979, built_1980_1999, built_since_2000 |

Two word indexes (FTS5) stand beside them, over `passage` and `heritage`.
Per request: `visitor` (x, y, weekday, time, day_type), `in_view`
(building_id, distance_m, bearing_deg), `hit` (source, source_id,
building_id, title, text, score) and `last_result` (the rows the previous
answer stood on, for *and the oldest of them?*; not tried yet).

What a Stolperstein's inscription says of a person's fate stays a quotation.
A column derived from it called 13 people murdered wrongly.

## Steps

The file can start with the tables the repository can fill and grow source by
source: an absent table is absent from the schema text, so the model is never
told of it. Steps 1 and 2 are the first slice.

1. **The heritage lists as a source.** A fetch step that reads the dump's
   index and byte ranges, a parser with a unit test on a dozen awkward rows,
   a zod schema (ADR 0059), the credit in `NOTICE`, the guide's
   `data-sources` (EN and DE) and the HUD's footer. *Verify:* 5 187 ± 1 %
   entries inside Dresden's extent, no house with two contradicting first
   years from one entry.
2. **The bake of the file.** One module in `scripts/prepare/`, its entry in
   `scripts/bake-entries.ts`, output beside `.stadtwissen/`. The same bytes
   from every machine (ADR 0024): fixed page size, insert order and no
   timestamp; `PMath` for the distances. Known answers as a test over the
   finished file, the oldest house among them (Residenzschloss, 1468). *Verify:* two builds give the same hash; the known answers
   hold. Then one fetch or bake step per missing source of the table above,
   each with its licence and credit.
3. **`query_city` beside the old tools**, behind a switch in the query only:
   the child process with its limits, the per-request tables, the coverage
   note per query, the note that a limit was reached. Unit tests against a
   small file: a write, two statements, an endless query, a broken one.
   *Verify:* on a Vercel preview, not only locally.
4. **The questions as a fixed set** with their gold queries in the
   repository, checked by the maintainer in a sample, and a runner that
   compares rows. *Verify:* the set runs against the new file without a
   model first; then, with a yes, at least three repeats per question.
5. **The other four tools**, renamed and merged; the twelve go; the
   Stadtwissen's agent files that nothing reads go too. ADR 0055 and 0056,
   the guide page and the privacy page are rewritten.
6. **The other cities**, each with its own known answers and the tables its
   sources can fill.

## STOP conditions

- **Licence.** The file would join OSM's data (ODbL) with Wikipedia's text
  (CC BY-SA 4.0). If the two cannot lie in one published file, the texts get
  a file of their own. Settle it before step 1 commits any text.
- **Size.** Vercel's limit is 250 MB unpacked per function by default.
  Dresden's file is 35 MB, so the file of every city in one function may not
  fit: one function per city, or a file unpacked on first use. Measure
  before step 3.
- **Quality.** On questions not used for tuning: fewer than nine in ten
  right, or a silently wrong answer to one of the first questions the viewer
  offers itself. Then the model in question is not offered for free
  questions. Haiku 5.5 at low effort misses this today.

## Open questions

- Which model answers by default. Sonnet 5.6 was right throughout on the new
  questions at about ten times Haiku's price, which is still around a cent
  and is paid on the visitor's key.
- Whether persons and events should be read from the heritage texts and
  articles by a model at bake time (estimated 15 USD once for Dresden).
- Steering the view was not part of the measurement.
