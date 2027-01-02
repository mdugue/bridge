# docs/ — the project knowledge base

Durable, version-controlled documentation for the 3D city walker (one
deployment, a route per built site; Dresden is the reference site, the one
whose data is committed): what it shows, where the data
comes from, how it is built, which decisions were taken and why, and what
is still open. It lives in the repository so it
survives across chat threads and contributors.

The site publishes this folder as it is: the guide under `/wissen`, the rest
under `/wissen/dev` ([ADR 0021](./adr/0021-docs-published-under-wissen-with-prerendered-diagrams.md)).
Write for GitHub – relative `.md` links, Mermaid in fenced blocks – and the
pages follow.

## Start here

| You are… | Read |
|---|---|
| a **user** or a curious non-developer | the [guide](./guide/README.md) — in English and German: [how it works](./guide/en/how-it-works.md), [where the data comes from](./guide/en/data-sources.md), [from download to browser](./guide/en/data-journey.md), [using the viewer](./guide/en/using-the-viewer.md), [what the city knows](./guide/en/city-database.md) (the planned database behind *Frag die Stadt*), [glossary](./guide/en/glossary.md) |
| a **developer** new to the repo | [AGENTS.md](../AGENTS.md) for stack, commands and the hard rules, then [rendering.md](./rendering.md) and [data-pipeline.md](./data-pipeline.md); the architecture's decisions are the [ADRs](./adr/README.md), starting with [0024](./adr/0024-site-streams-as-3d-tiles.md) (the tileset), [0027](./adr/0027-webgpu-renderer-and-tsl.md) (WebGPURenderer, TSL), [0037](./adr/0037-sites-providers-and-per-site-data.md) (cities and the pipeline) and [0010](./adr/0010-opaque-clay-buildings-only.md) (the look) |
| about to **change a data → feature transformation** | [data-flow.md](./data-flow.md) + [transformations.md](./transformations.md) (and the rule below) |
| about to **render another place** | [portability.md](./portability.md), the site config ([ADR 0037](./adr/0037-sites-providers-and-per-site-data.md)) and [plan 017](./plans/017-germany-wide-sites.md) |
| about to **write the Konserve** (*Frag die Stadt*'s answers told ahead) | [konserve.md](./konserve.md): the file, what an answer may say, the check ([ADR 0056](./adr/0056-frag-die-stadt-runs-on-the-visitors-key.md)) |
| about to **write a walk** (the *Spaziergänge*) | [walks.md](./walks.md): what makes a walk worth taking, the file, the Stadtwissen to write from, the checks ([ADR 0055](./adr/0055-stadtwissen-and-written-walks.md)) |
| looking at what the **scheduled agents** do (Sentry, open data, OSM gaps, street photos) | [routines.md](./routines.md): each routine's skill, script, schedule and the issue it reports to |
| wondering **why** something is the way it is | [adr/](./adr/README.md), the architecture decision records — including the move to WebGPU + TSL node materials ([ADR 0027](./adr/0027-webgpu-renderer-and-tsl.md)) |
| looking for **what is planned or was rejected** | [plans/](./plans/README.md), the implementation plans, backlog and audit history — open now: [019](./plans/019-gpu-verification.md) (the one GPU checklist), [021](./plans/021-wissen-astro-starlight.md) (`/wissen` on Astro Starlight) and the plans of the 2026-10-01 audit — the [index](./plans/README.md) gives their order |
| looking for **data we do not use yet** | [data-streams.md](./data-streams.md), a measured survey of every source with a ranking |
| a **coding agent** doing rendering, data or perf work | the [city-walker skill](../.claude/skills/city-walker/SKILL.md); for a new layer, bake step or city the checklists in [new-scene-layer](../.claude/skills/new-scene-layer/SKILL.md), [new-bake-step](../.claude/skills/new-bake-step/SKILL.md), [add-city](../.claude/skills/add-city/SKILL.md) |

## Map

```
docs/
├── README.md              this page
├── guide/                 user-facing, EN + DE (no jargon; every term in the glossary)
│   ├── en/  how-it-works · data-sources · sources-by-city · methods · data-journey ·
│   │        using-the-viewer · answer-quality · city-database · glossary
│   └── de/  the same pages in German
├── rendering.md           how data becomes pixels: scene graph, visual-encoding codebook, light, post, budget, streaming boot
├── data-pipeline.md       the Python bakes, the tileset build step, artifact contracts, sizes, provenance, regeneration
├── data-flow.md           source → feature provenance diagram + feature table
├── transformations.md     the ledger: every transformation built / experimental / planned / discontinued, with why
├── portability.md         degradation matrix + porting checklist for other locations
├── walks.md               writing a walk: what makes one worth taking, the file, the checks
├── konserve.md            writing Frag die Stadt's answers told ahead
├── routines.md            the scheduled agents: skills, scripts, what they may and never do
├── data-streams.md        what the sources carry that no bake reads yet (survey, 2026-09-27)
├── adr/                   architecture decision records (one decision per file, numbered)
├── plans/                 implementation plans: open work, condensed history, backlog, audit findings
└── diagrams/              the Mermaid blocks above, rendered to SVG (generated: bun run docs:diagrams)
```

Roles at a glance: **AGENTS.md** = orientation and the hard rules, the
**skills** = how the tricky parts are built and the checklists for common
additions, **ADRs** = the decisions and why, the rest of **docs/** = what it
shows, what maps to what, and what is next. Each fact has one home; the
`docs-upkeep` skill lists them. Personal
agent memory is a scratchpad; anything durable belongs here.

## Keeping these docs current

Docs are only useful if they do not rot. Treat them as part of "done":

> **Definition of Done** — a change that **adds, alters, or drops a
> data → feature transformation** is not complete until:
> 1. [transformations.md](./transformations.md) has the entry with the right
>    status (✅ active · 🧪 experimental · 📋 planned · 🗃️ discontinued —
>    and *why*, especially for discontinued) and, if active or experimental,
>    its method badge (`❝ taken` · `= computed` · `◎ detected` ·
>    `≈ assumed`, `lib/city/methods.ts`); the guide's
>    [methods page](./guide/en/methods.md) (EN and DE) and the inquiry card's
>    lineage (`lib/city/lineage.ts`) say the same;
> 2. [data-flow.md](./data-flow.md)'s diagram and table reflect any new
>    source, feature or edge;
> 3. [portability.md](./portability.md) records the fallback if a new
>    optional source was introduced;
> 4. the [visual-encoding table](./rendering.md#visual-encoding--which-data-drives-which-pixel)
>    in rendering.md and, if a user can see the difference, the guide's
>    layer table (EN and DE) follow.

> A change that **adds or reshapes a part that stands on the ground**
> (a kerb, a wall, a deck, a shed, a bench …) follows
> [ADR 0030](./adr/0030-terrain-tin-and-wall-snap.md): its feet and edges come
> from `lib/city/ground-join.ts`, its builder reports its joins, and
> `scripts/ground-joins.test.ts` (baked parts) or its own unit test
> (runtime parts) checks them.

> A change that **adds a dataset or edition** updates the guide's
> [data-sources](./guide/en/data-sources.md) page (both languages: download
> route, strengths and weaknesses, edition, licence) and
> [data-pipeline.md](./data-pipeline.md).

> A change that **sends a visitor's data somewhere new** — a request from
> the browser to a third party (a live feed, a font, an embed), a new field
> in the crash reports, a new key in the browser's storage — updates the
> site's privacy page, `app/(legal)/datenschutz/page.mdx`
> ([ADR 0043](./adr/0043-crash-and-page-reports-to-an-error-tracker.md)).

> A decision that **constrains future work** (a dependency, a format, a
> rendering approach, a rejected alternative) gets an
> [ADR](./adr/README.md). A rejected idea is worth as much as a shipped
> feature: write it down as 🗃️ discontinued in the ledger so the next thread
> does not retry it blindly.

> Numbers in the guide (download sizes, feature counts, dates) are measured,
> not estimated; [data-pipeline.md](./data-pipeline.md#measuring-what-the-browser-downloads)
> says how.

> A change to a **Mermaid diagram** re-renders it: `bun run docs:diagrams`
> writes the SVG the site shows into `diagrams/` and prunes the old one;
> commit both. `bun run verify` fails while they disagree.

Plans follow their own lifecycle, described in
[plans/README.md](./plans/README.md).
