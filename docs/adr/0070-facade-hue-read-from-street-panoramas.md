# ADR 0070: A facade's hue is read from street panoramas, its lightness stays the palette's

- **Status:** accepted
- **Date:** 2026-12

## Context

OpenStreetMap maps a wall colour for few buildings (Dresden: 8 % of the
LoD2 objects), so nearly every house took a hashed swatch of its use's
palette: a yellow clinker front or a grey slab block drew as the same
light sand. The weekly comparison with street photos (the `model-faults`
routine) found that fault in most pairs. The panoramas the facade traits
are read on see the plaster. Tried on one tile (2026-12-17): two drives
past the same wall agree on its hue and saturation (Δa*b* 4, against 11
between two houses), and where both the photo and a mapper's colour are
clearly coloured the hues agree within 30° for about three in four
buildings. The photos' lightness does not agree with anything: it is the
camera's exposure, the shade and the light behind the house.

## Decision

1. **The panoramas give the hue and saturation, never the lightness.**
   The fetch measures the plaster per photo and wall on the rectified
   upper wall (the openings cut out); the bake keeps a Building's colour
   where at least two drives agree, a wall in the sun read before one in
   shade, leaves read as no plaster. The building bake puts that hue and
   a capped saturation on the lightness of the swatch the palette would
   have drawn, so the city keeps its register (ADR 0010).
2. **OSM's `building:colour` comes first**; the photos come before the
   palettes of a mapped material, a brick neighbourhood or a use. A
   Building's colour is its parts' (one plaster per house). A glass or
   metal wall keeps its palette: its photo shows what it mirrors.
3. **Baked into the tint, nothing new in the viewer**: the tint column
   carries it, so a phone's memory does not grow (ADR 0047). The inquiry
   card names the street photos as the source of the wall colour.
4. **The file is Mapillary's** (CC BY-SA 4.0), a file of its own per
   tile beside the facade readings, never joined to OSM's table on disk.

## Consequences

- About a third of the street-front houses of a tile with many panoramas
  draw in their own hue; courtyards, and Unna (no panoramas), keep the
  palette.
- A changed measurement needs a fetch, which runs for hours per city;
  the bake reads the cache and stays deterministic.
- Rejected: the photo's lightness (exposure, not the wall); grey-world or
  white-patch white balance per panorama (no better against mapped
  colours); a colour per wall (a house is one plaster, and one drive's
  wall is too little).
