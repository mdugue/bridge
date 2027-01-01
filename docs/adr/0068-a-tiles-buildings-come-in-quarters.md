# ADR 0068: A tile's buildings come in quarters, with one object table

- **Status:** accepted
- **Date:** 2026-12

## Context

A site tile is 2 km square, and its baked buildings were one glTF of up
to 4.3 MB: a camera within ≈ 260 m of any edge fetched and held all of
it, though it saw a corner. On a phone at 5 Mbit the near buildings
around the start were most of the line. Both building levels also
carried the same object table (≈ 0.35 MB a tile), fetched twice. A
quadtree of finer tiles was rejected (plan 093): one more level of
cutting buys most of the gain.

## Decision

- A tile's buildings are cut into its four **quarters** (1 km). Each
  building goes whole to the quarter its ensemble's middle stands in, its
  parts (plinth, doors, dormers, a named building's trees) with it
  (`scripts/city-quarters.ts`). A quarter without buildings is left out.
- Each quarter is a **far/near pair** in the tileset under the tile's ADD
  node, with a box around its own buildings: the near level is asked for
  where the camera comes near that quarter. The far level is quartered
  too: a REPLACE parent would otherwise refine all of its children.
- The quarters keep the **tile's feature ids**. Their glTF carry no
  table; the tile's object table is a file of its own,
  `objects_<tile>.glb.gz`, named on every building content's node
  (`CityFiles.objects`) and fetched once for all of them
  (`lib/city/object-table-glb.ts`). Everything that names an object by
  its index (footprints, demolitions, facade readings, the inquiry card,
  the Stadtwissen) reads it as before.
- The viewer holds **one table and one object texture per tile**
  (`city-objects.ts`), shared by its quarters and both levels: what a
  content marks in it (asked, niched) is the union of its users', and the
  tile's facade readings are applied to it once. A
  layer answers `holds(i)` for the objects its mesh draws; a scan over
  the table that counts or outlines objects asks it.

## Consequences

- A phone holds no more table than before (one per tile where it held
  one per level), and fetches a quarter's buildings where it fetched a
  tile's (ADR 0047).
- The boot's first contents are the start tile's far quarters, its coarse
  ground and its object table (`firstContents`).
- A mural hangs on the quarter that draws its building; one whose
  building no quarter draws does not hang.
- The terrain is not quartered: its fine level is one TIN and one set
  of rasters. It switches at ≈ 0.8 km on foot and in the air
  (`ground-switch.ts`), at 2.5 m a pixel in Modell.

## Alternatives

- **Local ids per quarter**: every reader of an object index (footprints,
  demolitions, facade files, the inquiry card) would translate; rejected.
- **The table in each quarter's glTF**: four copies a tile on the wire
  and, unshared, in memory.
