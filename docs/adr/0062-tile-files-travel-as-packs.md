# ADR 0062: A tile's files travel as packs, and the viewer unpacks them to what the bake wrote

- **Status:** accepted
- **Date:** 2026-11

## Context

A visit downloads what the tiles in view weigh: Dresden's fifteen tiles
were 190 MB, two thirds of it glTF, the rest rasters. Both were already
packed by their formats (meshopt and gzip, PNG), and a better transport
compression alone moves little: brotli at its highest level saved 6 % of
the site, and a host must pass it through
([plan 088](../plans/088-rewrite-tiles-as-a-data-product.md)). What the
formats cannot see is what the files say twice. A flat-shaded building
brings every corner once per face that meets there, and a normal per
vertex that its triangles already imply. A PNG ends in deflate, which
pays at least a bit a symbol and knows no context, on fields whose low
bits are a bake's rounding.

## Decision

- **The bake's formats stay.** The build writes, caches and tests glTF
  ([ADR 0024](./0024-site-streams-as-3d-tiles.md)) and greyscale PNG
  rasters as before. What it *publishes* is a pack of each
  (`scripts/prepare/mesh-wire.ts`, `side-bakes.ts`), cached on the baked
  bytes and the packer's modules: a changed packer packs anew and re-bakes
  nothing.
- **A mesh pack is lossless, and proves it.** `lib/city/mesh-pack.ts`
  keeps each position once, leaves a normal to its prediction from the
  triangles and keeps only what the baked one differs by, and keeps an
  attribute's repeating tuples once. A tile's object table, a glb that
  holds nothing else ([ADR 0068](./0068-a-tiles-buildings-come-in-quarters.md)),
  travels as a pack too. Unpacked, it is a
  plain glb whose every buffer view holds, bit for bit, what the baked
  glb's decodes to. The build unpacks every pack it writes and compares;
  one differing byte is a build error, never a file.
- **A raster arrives exactly, unless its kind is given a `near`.**
  `lib/city/raster-pack.ts` codes each channel through a range coder under
  contexts of its decoded neighbours. Ids, bits and codes are exact. A
  soft field may arrive within `near` steps of its packed value, never
  further: the edge distances do. Those numbers are a look decision in
  one table (`scripts/raster-wire.ts` `RASTER_WIRE`), each with what it
  costs, and are changed only with plates of the base and the head.
- **One tolerance a raster.** What the build halves and rounds where it
  packs a raster (`pack` in the artifact table, since 2027-01: the sky
  view, the horizon, the NDVI, which had a `near` here before) arrives as
  that left it. A `near` on top would be a picture nobody looked at.
- **A raster goes as the smaller of its forms:** the pack, or the PNG
  the build packed (`scripts/pack-raster.ts`). The viewer tells them
  apart by their first bytes.
- **Unpacking is never the scene thread's work.** The fetch hands packs
  to the wire workers (`wire-client.ts`: two on a desktop, one on a
  phone, in place of meshopt's decode workers), which hand back the plain
  glb the renderer parses and the bytes a texture holds — what it parsed
  and uploaded before. Where no worker starts, the work runs on the
  scene's thread, a raster's in slices.
- **A pack is ours.** A published `.glbp.gz` or `.rpk` opens in no
  third-party tool; the glb in the bake's cache and
  `unpackMesh` / `unpackRaster` do.

## Consequences

- Dresden's tiles are 96.5 MB where main's are 142.0 (−32.1 %; the near
  buildings −40 %, the set a tile costs from afar −31 %, a fine level
  −18 %): `qa/ledger.json`, and per kind in
  [data-pipeline.md](../data-pipeline.md#packs-on-the-wire). When the
  packs were built, before the build rounded its rasters and stored the
  normals octahedrally, they were 105 MB of 189 (−44.5 %).
- The picture is the one the bake drew but for the soft rasters, whose
  difference is measured, not assumed (the same section).
- A tile's content costs its unpacking: 0.05–0.15 s for a building tile,
  0.1–0.4 s for a raster, on a worker.
- A phone's memory does not grow: the geometry and the textures are the
  same bytes, and the workers take the place of the ones they replace
  ([ADR 0047](./0047-phone-memory-budget-in-true-bytes.md)).

## Alternatives considered

- **A stronger transport compression instead** (brotli, zstd): 9–15 % of
  the gzipped kinds on top of the packs, 6 % without them. No browser
  inflates either from a stream today, so it takes a decoder in the
  bundle or a host that passes `Content-Encoding` through for binary
  files; worth taking up with either, beside the packs, not in their
  place.
- **A file a tile's far and near buildings share** (their table and the
  facade's tuples, once): built first, when a tile's buildings were two
  contents. [ADR 0068](./0068-a-tiles-buildings-come-in-quarters.md) gave
  the table a file of its own and cut the buildings into quarters; a
  shared file a quarter would be a request each for the tuples alone.
- **Normals recomputed, none kept.** The positions are quantised to 3 cm:
  a face of a kerb or a cornice a few centimetres wide tilts by degrees.
  The pack keeps the difference, so the baked normal arrives.
- **Coarser geometry** (15-bit positions, a looser TIN, a simplified near
  level): each changes what is drawn, and a 6 cm grid flattens what
  stands 3 cm proud of its wall.
- **A context model for the mesh streams, parallelogram prediction of the
  TIN:** 1.5 % and 10 % of their streams; not built.
- **The browser's image codecs for the soft rasters:** they colour-manage
  what they decode (the reason `png-raster.ts` exists).
- **Block-compressed rasters:** they save GPU bytes and grow on the wire
  ([plan 091](../plans/091-rewrite-rasters.md)).
