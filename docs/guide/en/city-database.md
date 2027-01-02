# What the city knows, and how Frag die Stadt looks it up

*Deutsch: [Was die Stadt weiß, und wie Frag die Stadt nachschlägt](../de/city-database.md)*

*Frag die Stadt* answers questions about the city with a language model.
What such a model remembers about a city is patchy and often wrong, so
what it says here has to come from data. This page shows how that data is
stored, how the model gets at it, and what happens when something is
missing.

**Status: decided, not built yet.** What is described here exists as a
prototype for Dresden, and every number on this page was measured on it on
2 January 2027. Today's viewer still works the older way: twelve separate
tools that read prepared lists. The reasons for the change are in
[ADR 0072](../../adr/0072-what-the-city-knows-is-one-database-file.md),
the steps to it in [plan 097](../../plans/097-city-database.md).

## The whole thing in one picture

```mermaid
flowchart TB
  S["Open data<br/>surveys, register, OpenStreetMap,<br/>Wikidata, Wikipedia"] --> B["Prepared once<br/>cleaned, joined, checked"]
  B --> D[("<b>One file per city</b><br/>24 tables")]
  Q["Your question"] --> M["Language model"]
  M -->|"asks in SQL"| D
  D -->|"rows, and<br/>what is missing"| M
  M --> A["Answer"]
  M --> V["The view flies there"]
```

Everything the city knows lies in **one file**: a small database that is
prepared ahead of time, like the 3D model itself. It can only be read.
There is no database server, and nothing about you is written into it.

The model asks this file in **SQL**, a language made for putting
questions to tables. Language models write it well, and one language covers
questions nobody thought of when the viewer was built. Before, every kind of
question needed a tool of its own.

## The way of one question

You stand in Alaunstraße and ask: *Which houses in this street are older
than 150 years?*

```mermaid
sequenceDiagram
  participant Y as You
  participant M as Language model
  participant D as City database
  Y->>M: question, with place and time
  M->>D: an SQL query
  Note over M,D: The server in between allows<br/>reading only, 2 s at most
  D-->>M: 4 rows, and: year known<br/>for 39 of 103 houses
  M-->>Y: the answer, with the gap named
  M-->>Y: the view shows the four houses
```

The query the model writes looks like this (shortened):

```sql
select house_number, built_year, built_year_precision, building_type
from building join street on street.id = building.street_id
where street.name = 'Alaunstraße' and built_year < 1877
order by built_year
```

And this is what comes back:

| house_number | built_year | built_year_precision | building_type |
|---|---|---|---|
| 71b | 1860 | about | Villa |
| 49 | 1862 | exact | Mietshaus |
| 82 | 1875 | about | Mietshaus |
| 80 | 1875 | about | Mietshaus |

The answer then says: four houses, the oldest a villa from around 1860, and
that the year is known for only 39 of the street's 103 houses. Half of all
queries took no more than 1 ms in the prototype; what you wait for is the
model.

## Where the knowledge comes from

```mermaid
flowchart LR
  A["Survey<br/>3D buildings"] --> H["Houses"]
  W["Wikipedia's<br/>heritage lists"] --> H
  K["Wikidata"] --> H
  K --> P["People, lost places"]
  O["OpenStreetMap"] --> L["Shops, benches,<br/>monuments, streets"]
  C["City of Dresden"] --> T["Trees, traffic counts,<br/>floods, districts"]
  Z["Census 2022"] --> G["Age of the<br/>housing stock"]
  F["Timetable"] --> X["Trams"]
  I["Wikipedia articles"] --> E["Texts to search"]
```

The biggest gain came from Wikipedia's **lists of cultural monuments**.
Saxony's heritage office names every listed building, and volunteers keep
133 such lists for Dresden. 5,187 of their entries lie in the area the model
shows. Each was matched to its house by street and number, and by position
where the address was not enough. Before, the building year was known for
294 of 32,865 houses. Now it is known for 4,982, nearly all of them listed.
For an ordinary house the year is still unknown.

Even a good list has to be read closely. At first a hospital wing counted as
the oldest house in the city, built in 1415. The year belonged to a Madonna
that stands inside. Since then a building year is only what the list says of
a building, not of a statue, a garden or a weathervane.

## How the database is built

The tables fall into five groups. Streets and districts tie them together,
so that *in this street* and *in this district* work for everything.

```mermaid
flowchart TB
  O["<b>Place</b><br/>district<br/>street"]
  H["<b>Houses and<br/>their history</b><br/>building<br/>building_event<br/>heritage · passage"]
  P["<b>People and<br/>memory</b><br/>person · lost_place<br/>monument<br/>stolperstein"]
  A["<b>Everyday life</b><br/>business<br/>opening_time<br/>facility · institution"]
  G["<b>Green, traffic,<br/>numbers</b><br/>tree · open_space · bridge<br/>structure · tram_stop<br/>traffic_count · census_cell"]
  O --- H
  O --- G
  H --- A
  H --- P
  O --- A
  O --- P
```

### One house, seen up close

At the centre is the house. What there can be several of has a table of its
own: a house can have burnt and been rebuilt, hold three shops and have two
architects.

```mermaid
erDiagram
  street ||--o{ building : "stands in"
  district ||--o{ building : "lies in"
  building ||--o{ building_event : "was built, rebuilt"
  building ||--o{ building_heritage : "is listed as"
  heritage ||--o{ building_heritage : "covers"
  building ||--o{ building_person : "has to do with"
  person ||--o{ building_person : "architect, patron"
  building ||--o{ business : "houses"
  business ||--o{ opening_time : "is open"
  building ||--o{ passage : "is told in"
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

### All the tables

| Table | One row is | Rows |
|---|---|---|
| `district` | a district with its area | 64 |
| `street` | a street: length, whom it is named after, earlier names | 1,256 |
| `building` | a house: height, storeys, roof, building year, use, floods of 2002 and 2013 | 32,865 |
| `building_event` | a thing that happened to a house: built, rebuilt, fitted out | 6,192 |
| `heritage` | an entry of the heritage list, in its own words | 5,187 |
| `building_heritage` | which entry belongs to which house | 6,147 |
| `building_person` | who designed or commissioned a house | 163 |
| `person` | a person a house, a street or a lost place has to do with | 835 |
| `lost_place` | something that is gone: from when, until when | 364 |
| `monument` | a statue, a memorial, a mural, with its inscription | 613 |
| `stolperstein` | a memorial stone for a person persecuted by the Nazis | 304 |
| `institution` | a museum, a school, a collection, apart from its house | 125 |
| `business` | a shop, a café, a surgery | 6,083 |
| `opening_time` | one opening slot on one weekday | 20,940 |
| `facility` | a bench, a playground, a toilet, a drinking fountain | 7,859 |
| `open_space` | a park, a square, a cemetery | 289 |
| `tree` | a tree: species, height, year planted | 60,026 |
| `bridge` | a bridge | 136 |
| `structure` | a chimney, a mast, a water tower: tall, but no house | 216 |
| `tram_stop` | a tram stop | 130 |
| `tram_departure` | one departure in the timetable | 140,039 |
| `traffic_count` | a counted stretch of road, vehicles per day | 1,877 |
| `census_cell` | 100 × 100 m with its residential buildings by age | 2,188 |
| `passage` | a section of a Wikipedia article about a building | 1,621 |

The file is 35 MB. Table and column names are English, the values in them
German, because the answers are German.

### Three rules that keep it honest

- **One thing, one row, in the right table.** Asked for the tallest house,
  an early test answered with a chimney. Chimneys and masts now have their
  own table, and a museum is kept apart from the house it is in.
- **A date says what it dates.** The Frauenkirche was begun in 1726 and
  finished again in 2005. Both are right, so a house has events and not only
  one year. *Around 1900* stays *around 1900*.
- **Known answers stop a broken file.** Some facts are certain: the tallest
  house is the Neues Rathaus with 100.3 m. If the finished file says
  otherwise, it is not published.

## What the model can do

Five tools replace today's twelve. Only the first reads the database.

```mermaid
flowchart LR
  M["Language model"] --> Q["query_city<br/>ask the database"]
  M --> P["show_places<br/>mark places, fly there"]
  M --> C["control_view<br/>style, time, layers"]
  M --> G["measure_scene<br/>distance, shade, sight"]
  M --> L["get_live_values<br/>river level, bicycles"]
  Q --> D[("City database")]
  P --> S["The 3D city"]
  C --> S
  G --> S
  L --> N["Live sources"]
```

For each question the server lays a few small tables beside the city's:
where you stand and what time it is (`visitor`), which houses you see
(`in_view`), and what a word search in the texts found (`hit`). They exist
for that one question and then they are gone. That is how *here*, *now* and
*in front of me* become part of a query.

## When something is missing or goes wrong

- **Gaps travel with the answer.** With the rows the server sends how
  complete the columns are: *built_year known for 4,982 of 32,865*. The model
  is told to pass that on, and an empty field means *unknown*, never *no*.
- **Nothing can be changed.** The file is opened read-only, and only a single
  reading query is accepted.
- **Nothing runs for ever.** A query that takes too long is stopped. The
  model is told why and can ask for less.
- **Errors come back as text.** If the SQL is wrong, the model reads the
  message and corrects itself. That happened in 9 of the last 273 queries.
- **Numbers are checked.** Every number in an answer has to occur in what the
  database returned, or be computed from it.

## Does it work? The measurement

Whether a model can write these queries was the open question. 81 questions
were put to two models, with the prototype's tables and without any other
help. For each question the right rows were fixed beforehand by a query of
its own, so no second model had to play the judge. Every answer was then read
against them. 20 of the questions were new: they were written after the
tables had last been improved.

| Model | 61 questions used while improving | 20 new questions |
|---|---|---|
| Claude Sonnet 5.6 | 60 right, 1 openly incomplete | **20 right** |
| Claude Haiku 5.5, thinking more | 55 right, 4 openly incomplete, 2 wrong | 18 right, 2 openly incomplete |
| Claude Haiku 5.5, thinking little | 55 right, 4 openly incomplete, 2 wrong | 15 right, 2 openly incomplete, 3 wrong |

*Openly incomplete* means the answer says itself what it did not look at.
*Wrong* means it does not, and that is the case that matters. One example: a
model cut its own list off after ten rows and concluded that no tram runs
after midnight.

An answer took 4 to 6 seconds (median). It cost about 1 cent with Sonnet and
a tenth of a cent or less with Haiku.

What this does not say:

- The right rows and the reading both come from Claude. No person has
  checked them yet, and four of the prepared queries turned out to be wrong
  themselves and were corrected.
- Each model answered each question once. How much the results vary is not
  known.
- Sonnet answered the 61 questions before the last improvements; ten of them
  were repeated afterwards, all right.
- Only Dresden was tried, and only answering, not steering the view.

## What is still open

- **Other cities.** Their files are not built. Where a city publishes no
  tree register or no traffic counts, those tables are empty, and the model
  has to say so.
- **Opening hours.** For 630 of 4,090 businesses the prototype could not
  take the written hours apart, among them the Verkehrsmuseum.
- **Licences.** Wikipedia's texts and OpenStreetMap's data ask for credit
  and for passing them on under the same terms. What that means for one file
  that holds both has to be settled before it is published.
