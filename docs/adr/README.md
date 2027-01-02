# Architecture decision records

One file per decision that constrains future work: a dependency, a data
format, a rendering approach, a workflow rule, or a rejected alternative
that must not be retried blindly. ADRs record **why** the code is the way it
is; the ledger [transformations.md](../transformations.md) records **what**
each data → look transformation does, and
[rendering.md](../rendering.md) and [data-pipeline.md](../data-pipeline.md)
how it is built.

## Index

| # | Decision |
|---|---|
| [0001](./0001-client-only-static-app.md) | Static where possible: no database server, no accounts, nothing kept about a visitor; stateless server functions only where a source or service needs one |
| [0002](./0002-imperative-threejs-in-a-react-shell.md) | Imperative three.js inside a React shell, not react-three-fiber |
| [0005](./0005-one-projected-crs-and-a-rotated-world-group.md) | Data stays in its provider's UTM zone, under one recenter offset and a rotated `world` group |
| [0009](./0009-shadow-recipe.md) | Light, shadows and post: soft PCF redrawn on demand, four concentric rings, a baked horizon for the far field, a fixed lamp pool, DoF dropped while moving, AO never |
| [0010](./0010-opaque-clay-buildings-only.md) | The look: opaque clay on a painted ground, colours within one palette, windows drawn by the shader, detail soft, water matte |
| [0012](./0012-openstreetmap-for-what-official-data-lacks.md) | Sources: official data first, OSM and Wikidata for what it lacks, named stand-ins marked per city, no look switch per city |
| [0018](./0018-lite-profile-for-headless-tests-real-gpu-for-visuals.md) | Headless tests run a lite profile and count frames; a picture is judged on a real GPU, and compared with its base in two tiers (CI's software renderer as a tripwire, a real GPU); the Snapshot is a validated contract |
| [0021](./0021-docs-published-under-wissen-with-prerendered-diagrams.md) | docs/ is published as /wissen, and its diagrams are prerendered SVG |
| [0024](./0024-site-streams-as-3d-tiles.md) | The build bakes each city into a 3D Tiles tileset that streams around the camera, content-hashed, its bytes the same from every machine, first frame before the rest |
| [0027](./0027-webgpu-renderer-and-tsl.md) | WebGPURenderer and TSL node materials, one path, public API only |
| [0030](./0030-terrain-tin-and-wall-snap.md) | The ground: a TIN of the native DGM, its static parts baked in, every part meeting it by one set of rules |
| [0032](./0032-camera-never-inside-a-building.md) | The camera is never below the ground or inside a building |
| [0034](./0034-picture-styles-as-one-post-pass.md) | Picture styles are one post pass over the clay scene, reading the light and the world |
| [0036](./0036-lod2-roofs-that-miss-the-scan-are-rebuilt.md) | Buildings are LoD2; geometry beyond it only where a measurement and a name agree; roofs that miss the scan are rebuilt in its form |
| [0037](./0037-sites-providers-and-per-site-data.md) | Cities, providers and the pipeline: fetch, bake, build; one deployment, a route per city |
| [0040](./0040-data-layers-and-live-city-data.md) | Data layers are switches, off at start, drawn as glass; optional features start on first use |
| [0041](./0041-line-levels-along-the-whole-line.md) | Rails, trams and bridges: decks measured in the surface model, every line on a drivable profile solved by the build |
| [0042](./0042-inquiry-cards-on-demand-facts-in-the-tileset.md) | The twin answers on demand: facts and provenance ride in the tileset, text appears only in a card |
| [0043](./0043-crash-and-page-reports-to-an-error-tracker.md) | Crash and page reports go to an error tracker without an SDK; the privacy page says what the code does |
| [0044](./0044-modell-parallel-projections.md) | Modell: the city in parallel projection, every pass reading the camera through a lens |
| [0047](./0047-phone-memory-budget-in-true-bytes.md) | Every device gets a budget in true bytes, a phone's memory never grows, a device that lost its GPU gets a lighter page |
| [0048](./0048-network-failures-are-retried.md) | A network failure is retried for a budget of the page's visible time, never decided at once |
| [0054](./0054-a-design-is-loaded-on-the-device.md) | A planner's design is read on the device, never uploaded, placed by its coordinates or by hand, and stands in for the buildings it covers |
| [0055](./0055-stadtwissen-and-written-walks.md) | What the twin knows is baked as files for agents; walks are written ahead, checked against the data, their narration marked as Claude's |
| [0056](./0056-frag-die-stadt-runs-on-the-visitors-key.md) | *Frag die Stadt* runs on the visitor's own key through one stateless function with a fixed prompt and fixed tools; the key stays in the browser, the answers are marked |
| [0057](./0057-the-sprachfuehrer-speaks-with-the-browsers-voice.md) | The Sprachführer speaks and listens with the browser's own voice, and the scene rests while it does |
| [0059](./0059-one-schema-per-file-a-bake-hands-over.md) | Every file a bake hands over to TypeScript has one strict zod schema; the build parses it and fails on a mismatch, a test parses every committed file, the viewer takes the types only |
| [0060](./0060-glass-fronts-read-from-street-photos-by-an-image-model.md) | Glass fronts are read from street photos of any camera by an open image model at fetch time, never in the viewer; the photos' glass is the material where no source names one |
| [0061](./0061-the-scene-runs-in-a-worker.md) | The scene runs in a worker on an OffscreenCanvas and touches no DOM; the page hosts it; a browser whose worker cannot draw is told so, and the page runs the same server only for debugging (`?thread=main`, `?inspect=1`) |
| [0063](./0063-the-hud-is-built-on-ui-sdk.md) | The HUD's parts are our code on UI SDK's headless behaviours: no generated files, no second behaviour library, popups in the top layer, the phone's sheets as drawers with snap points |
| [0064](./0064-the-page-is-one-action-surface-for-people-and-agents.md) | The page is one action surface: Frag die Stadt changes the view through UI SDK's agent bridge (`bediene`, the Stadtansicht), checked on the server from what the card sent, undone with *Zurück*; one palette; WebMCP where the browser offers it |
| [0065](./0065-the-scene-has-stand-ins-on-the-page.md) | The places worth reaching in the picture have invisible stand-ins over the canvas, placed by the scene when the view settles (at most 24, never under a panel, no pointer): the keyboard, a screen reader and the agent bridge reach into the 3D view through them |
| [0066](./0066-frag-die-stadt-answers-in-the-city.md) | Frag die Stadt answers in the city: the last turn shows (on a desktop see 0067) (*Verlauf* for all), says what an answer changed in a notice with its way back |
| [0067](./0067-frag-die-stadt-is-a-line-and-a-caption-on-a-desktop.md) | On a desktop Frag die Stadt is a line at the bottom centre and, talking, a caption over a soft veil; first questions stand over the field and as flags at landmarks in view |
| [0068](./0068-a-tiles-buildings-come-in-quarters.md) | A tile's buildings come in its four quarters, each a far/near pair with its own box; the quarters keep the tile's feature ids and draw with one object table per tile, a file of its own, shared in the viewer by every quarter and level |
| [0069](./0069-frag-die-stadt-directs-a-scene.md) | Frag die Stadt directs a scene: framed into the picture the HUD leaves free, shots (mark, facade, overview, view from here), layers' stages, fixed ways on, the course under each question, first questions only with evidence |
| [0070](./0070-facade-hue-read-from-street-panoramas.md) | A facade's hue and saturation are read from street panoramas where OSM maps no colour; its lightness stays the palette's, baked into the tint |
| [0071](./0071-the-hand-holds-the-city.md) | The hand holds the city: a drag keeps the point it took, zooming lands and lifts off, a click or tap asks, pointing answers quietly; every button stands in one rail, the panel is closed at the start |
| [0072](./0072-what-the-city-knows-is-one-database-file.md) | What the city knows is one read-only SQLite file per city, normalised, that a model asks in SQL through one of five tools; gaps travel with the rows, known answers guard the bake (decided, not built yet) |

## Numbering

Numbers missing from the index belonged to records merged into others;
they are never reused. A new record takes the next number after the
highest ever used (0072; 0062 is taken by the tile packs' open PR), checked against main and the open PRs' branches.

## Format

```markdown
# ADR NNNN: Title (a decision, not a topic)

- **Status:** proposed | accepted
- **Date:** when it was decided (month precision is fine)

## Context        — the forces, in a few sentences
## Decision       — the rule, in the active voice and the present tense
## Consequences   — what must now be kept true
## Alternatives   — only what someone would otherwise retry, with the reason
```

Rules:

- An ADR states today's decision. When it changes, rewrite the text; do
  not append an "Update" or "Amendment". The history is in git.
- A superseded ADR is deleted; code that cited it cites its successor.
- About a page, at most ~600 words. Measurements, constants, file lists
  and tuning stories belong in code comments or the developer docs.
