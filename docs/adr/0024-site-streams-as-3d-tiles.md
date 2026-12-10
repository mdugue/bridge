# ADR 0024: The build bakes each city into a 3D Tiles tileset that streams around the camera

- **Status:** accepted
- **Date:** 2026-09, rewritten 2026-11

## Context

Decoding a GeoTIFF or parsing CityJSON in the browser cost seconds per
tile, and the results are deterministic functions of committed files. A
city is too large to load whole, and a fixed block of tiles ended at a
visible edge. Data files change rarely but must reach every client when
they do.

## Decision

- **Everything heavy is baked at build time** by `scripts/prepare-data.ts`:
  the browser decodes no GeoTIFF and parses no CityJSON. The build caches
  each artifact by content (inputs, the modules that bake it, the locked
  package versions). CI and a desk bake; the host's web build pulls what CI
  published for the same checkout
  ([ADR 0037](./0037-sites-providers-and-per-site-data.md)).
- **The city is an OGC 3D Tiles 1.1 tileset of glTF 2.0 content**
  (meshopt, quantised), streamed by 3DTilesRendererJS; each glTF travels
  as a pack the viewer unpacks to it
  ([ADR 0062](./0062-tile-files-travel-as-packs.md)). Per
  site tile: the buildings (one mesh, a feature id per vertex, a property
  table per object — `EXT_mesh_features`, `EXT_structural_metadata`) over
  the terrain at two levels, coarse far off and fine near the camera.
  Distance, not a role, decides which tile is detailed.
- **A bake's bytes are a function of the tree, on any machine.** A file
  is published once under its content hash and checked against what the
  commit bakes, so the machine that baked it is no input. A module the
  build bakes with computes in exactly rounded operations
  (`lib/city/portable-math.ts`) and never calls the C library's maths
  through `Math` — its last bits differ between library versions and
  processors, and a comparison that reads one decides differently.
- **Content-hashed names and one manifest.** Every file is published as
  `<stem>.<hash>.<ext>` and served `immutable`; `manifest.json` (no-cache)
  names the hashed tileset, which names everything else: each glTF and,
  on its tile, the side files it is dressed with — a glTF's bytes do not
  change when a side file's name does.
- **Everything a tile brings is built and freed with it** in the dressing
  plugin (`processTileModel` / `disposeTile`), compiled before it shows;
  what lands after the tile itself — its dressing, a city tile's murals,
  a data layer's bodies — goes through one lifecycle (`late-parts.ts`):
  built in its turn, compiled before it hangs, weighed from its build,
  freed once its compile has ended.
- **Two phases.** The first frame waits on the spawn tile's buildings and
  any of its terrain levels; the dressing (trees, lamps, rails, furniture)
  then streams tile by tile, and the HUD flips to *ready* when the spawn
  tile is dressed and the stream is idle.
- **What streams is decided by a twin camera** whose far plane ends where
  the fog does, plus the sun's shadow camera while the sun is up, at a low
  resolution of its own.

## Consequences

- The world is bounded by the data, not by boot cost; collision, picking
  and demolish work on every loaded tile.
- The content the bake writes (and its cache keeps) opens in any glTF /
  3D Tiles tool; the per-object table is inspectable metadata. The
  published file is its pack (ADR 0062).
- Anything that builds a `/data` URL goes through the manifest.
- A bake module's maths goes through `PMath`; a test holds the modules to
  it, and CI's ledger check compares every baked byte with a file another
  machine wrote.
- Anything added after the first frame redraws the shadow map and respects
  disposal, or it shows as a missing shadow or a leak; what a tile gains
  after it landed is a late part (`late-parts.ts`), which weighs, frees
  after the compile and reports for it.
- A new streaming need registers against the twin camera, not the camera.

## Alternatives

- **A hand-written tile manager with a loader worker and 1 km cells**
  (never accepted): 1–1.5 k lines of what the library has.
- **CesiumJS, giro3d, iTowns:** a second renderer or a framework that owns
  the scene, against the stylised look and ADR 0002.
- **Runtime decode with a resolution knob:** the grid size is a bake-time
  property.
- **Terrain as a custom heightmap content type:** smaller, but a private
  format again.
- **`Math`'s functions with the results rounded before every
  comparison:** the comparisons are spread over forty modules and a
  rounded value still ties; a tolerance in the byte check hides a moved
  vertex.
- **Query-string cache busting, or mtime copies with revalidation:**
  inconsistent caches, or a round trip per file per visit.
