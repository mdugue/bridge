# ADR 0054: A planner's design is loaded on the device, placed by its coordinates or by hand, and stands in for the buildings it covers

- **Status:** accepted
- **Date:** 2026-10

## Context

Architects, landscape architects and planners want to see their designs
in the city: walk past them, see their shadows at a given hour, draw them
in Modell. Their formats differ, and their georeference is rarely
dependable: glTF has no place at all, architectural models often stand on
±0 with the NHN height only in the title block, and exports that write
the Land's coordinates into float32 vertices have rounded them. The page
keeps nothing about a visitor (ADR 0001), a phone's memory must not grow
(ADR 0047), and nothing the visitor does goes to a third party
unannounced (ADR 0043).

## Decision

1. **A design is a file read in the page, never uploaded**: glTF, IFC,
   OBJ, Rhino .3dm, or a landscape plan as DXF, Shapefile, GeoPackage or
   LandXML. Nothing it names is fetched; the WebAssembly readers load
   only when their format is picked, from the site's own `/wasm/`. Its
   parts become one geometry about its anchor, moved there in doubles
   before float32.
2. **It is placed by its coordinates where they say something**: UTM in
   the site's zone, an IFC's `IfcMapConversion` (its IfcSite roughly), a
   Rhino earth anchor. Its height is kept as NHN where the ground under
   it agrees, else it is set on the ground. A place more than 2 km
   beyond the site, or no place at all, puts it in front of the player,
   and the panel says why.
3. **It is read in metres unless the visitor sets a scale** (a unit times
   a factor; a hint when it is under 4 m or over 3 km). A plan is not
   scaled: its CRS gives its unit. The *Entwurf* panel moves, turns,
   lifts and scales it and saves all of it as a small JSON file.
4. **It stands in for the buildings it covers.** Each LoD2 object whose
   footprint its plan covers for at least half leaves its tile's index
   (`CityLayer.setHidden`) with all its parts, and comes back when the
   design moves or goes; collider, picks, shadows and minimap follow.
5. **Its site is cleared, and the ground closes up to its walls.** One
   raster of the design's plan and lowest height (`design-site.ts`),
   read by the vertex stages: instanced sets fold away what stands in
   it; ground, water and the tracks near the floor are pressed under it.
   Where the design goes into the ground (a pier's foot, an abutment, a
   cellar) the cells along its edge keep their ground and only what
   reaches inside is cut, so no trench shows around it. A plan's areas
   clear the site but take no house away.
6. **A plan is drawn in the city's own palette.** Its areas become
   land-cover classes by their attributes, then their layer's name;
   trees are low-poly crowns, a building with a height a block, a TIN a
   planned ground. Lines are not drawn: in a plan they are edges.
7. **A design is drawn in its file's own colours** where it brings any,
   else in a model-maker's white, and the visitor can have either; it
   casts and takes shadows, is walked against, and is asked like any
   thing: the card says what the file says (a part by the file's own
   name, the design's title and copyright from its brief), where it was
   placed, the part's size and the asked point's height over the ground.
   A glTF's brief is its scene's name (not one an exporter gave it, as
   "Scene") and the flat `extras` of its scene and root node; nothing
   deeper is read.
8. **Its bytes come out of the tile cache**, within a per-tier budget;
   past it the textures go first, then the design is refused with the
   numbers.
9. **Several whole designs picked at once are variants of one plot**,
   one in the city at a time, and *Heute* shows the city without any. On
   a desktop all of them stay read while they fit one design's budget
   together, so a switch is a change of what is drawn; on a phone, and
   past that budget, the others are the browser's handles to the picked
   files and are read again, the one in the city let go before the next
   is built. A variant keeps the placement it was moved to; one whose file
   names no place stands on the plot of the one in the city, its ±0 on the
   same ground. Files picked anew take the place of those before them once
   one of them was read; one that cannot be read holds none of the others
   back.
10. **They are compared over the picture, not in the panel.** A bar at
    the picture's top (ADR 0071) holds today and every design one press
    apart (`,` and `.` at a keyboard) and opens one table of all of
    them: the sight lines from here, and the facts of their briefs, what
    all share said once. It also holds the questions for *Frag die
    Stadt* and says what goes out with an answer. The panel keeps what
    is set: files, place, scale, look.
11. **Sight lines keep up with the visitor**: from where one stands
    (under Modell too) to the site's landmarks in reach, the lowest
    height over each one's foot seen past the buildings and the ground,
    and seen with each design kept in the scene in the way. They are
    worked out again when the eye, the design or the tiles changed, a
    few rays a tick (`design-sight-watch.ts`), and only while something
    on the page shows them: on a phone that is the open table, which
    there fills in as each design is looked at. Of the buildings the rays
    meet only tiles that have a BVH, the ones near the camera; none is
    built for them (ADR 0047). Trees are not counted.
12. **Frag die Stadt measures the design, on the device, and is told the
    figures.** Every question says that a design is loaded and how many
    variants; the rest goes out when the model asks for it. Its tool
    `miss_entwurf` (offered only then) runs in the browser
    (`design-ask.ts`): height, area seen from above, sides, the gaps to
    the nearest buildings; the hours of direct sun each neighbour's
    facade loses on a day, its shadow's length at an hour; the sight lines
    of decision 11 — of one design, or of up to four variants in turn,
    their differences subtracted there and not by the model. Meanwhile
    the designs are held: no switch and no other file comes between; a
    variant whose file cannot be read is passed over and counted. The
    result, with the design's title and its place to the metre, goes to
    the visitor's provider; never the file, its name or its geometry.
    When it fails the model hears that it did, and the bar says why: a
    file reader's words may name files. A question from a part's card
    takes along what the card shows (`askSelection`), marked as planned,
    not built.
13. **The figures are the scene's own.** The plan is the design's
    triangles laid flat; the sun is rays against the building tiles' BVHs
    near the design (waited for, built as for a walker beside it), from
    points a few metres apart on each facade, every ten minutes from 11°
    of sun on, with what the design replaces standing in "today". They
    run in slices between the frames and keep nothing. Trees and the
    terrain do not shade; it is no proof under DIN EN 17037, and the
    answer says both, and when tiles were missing. Noise and wind are
    not computed: no honest figure comes out of this geometry alone.
14. **Test bodies hold the figures to account.** Blocks whose measures
    follow by hand (`lib/city/design-norm.ts`, written as .glb by
    `scripts/design-norm.ts`) are measured by the units and in the
    viewer; the Prüfstand asks about them and checks the answer without
    a judge (ADR 0056).

## Consequences

- The privacy page says that a design stays on the device. Sharing one
  by link would need storage for the visitor's content and is not
  offered.
- One design is drawn at a time; a phone's memory does not grow with it,
  nor with its variants.
- What a design hides is told against the tiles with a BVH: a building
  farther off (some 400 m), one the design stands in for, or one of a
  tile whose buildings it just changed, is not counted as hiding
  anything, so "today" can be too free.
- A design's title, measures and place reach the visitor's AI provider
  when the visitor asks about it, a part's name when they ask from its
  card; a competition entry's title is the visitor's to share. The panel
  and the bar stay hidden from the agent bridge, so the model cannot
  load, move or switch a design; a question brings in what it measures
  (under *Heute* too) and leaves the picture as it was.
- A question about a design's surroundings flies the camera to it where
  it is more than some 500 m off: the buildings round it are loaded
  only there.
- A building hidden by a design and demolished meanwhile stays gone when
  the design leaves.

## Alternatives

- **An upload to a store**, so a design could be shared by link: a
  backend for the visitor's content, with questions of liability,
  deletion and confidentiality (competition entries are anonymous).
- **Hiding by a flag in the clay shader**: no index rebuild, but the
  collider and the picks would still meet the hidden buildings.
- **A convex hull as the design's plan**: an L-shaped design would take
  the house in its corner.
- **All variants kept on a phone too**: it would hold every variant's
  geometry at once.
- **Two designs side by side, or a slider between them**: two pictures of
  one scene are drawn twice, and half a picture hides the very thing a
  bridge is judged by, its whole line over the river.
- **A button that measures the sight lines**: the numbers on the page were
  those of a place one had already left.
- **Nothing of a design to the model**: no title or size could leave the
  device, but a question about a design would be answered blind.
- **The geometry to the model, or to the server**: the model would
  measure by eye, and the file would leave the device.
