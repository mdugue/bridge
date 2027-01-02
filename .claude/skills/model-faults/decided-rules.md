# Decided rules

What the model does on purpose. Read this before comparing: a difference
one of these rows explains is not a new fault. Where a photo contradicts a
row, report it as a **counterexample to that row**, with the count of
counterexamples so far; only the maintainer reverses a row.

A PR that changes a rule adds or rewrites its row in the same commit.

| Rule | Since | Why | What a photo may still show |
|---|---|---|---|
| A wall takes OSM's colour first, then a street photo's hue and saturation where two drives agree, then the palette | #387, [ADR 0070](../../../docs/adr/0070-facade-hue-read-from-street-panoramas.md) | a photo's lightness is the camera's exposure, its hue is the wall's | a darker or stronger wall of the same hue |
| The parts of one building share one wall colour, unless they name two addresses or more | #403 | the survey cuts a house into parts where its eaves step | a house whose wings really differ |
| A mapped wall colour is held pale: lightness 0.45 to 0.9, saturation up to 0.45 | `WALL_LIGHTNESS`, `lib/city/building-tint.ts` | the pastel look, and OSM colours that are only symbols | a stronger colour than the twin's |
| A monument without a mapped material stays clay | reported W45 | a guessed bronze would be invented | a dark bronze figure |
| An unmeasured flat-roofed office, clinic or university from 7 m, neither listed nor brick, has ribbon windows with a slim pier every 3.6 m | `ribbonWindows`, `lib/city/windows.ts` | such blocks are mostly from the 1950s on | such a building with single windows, a school or a shop with ribbons |
| Doors stand only where OSM maps an entrance | reported W52 | doors are never invented; a missing one is an OSM gap | an entrance the twin lacks |
| Balconies and loggias are not drawn | reported W48 | the building model has none | balconies on a plain wall |
| No panes, no mullions, no signs, no people, no parked cars | [ADR 0010](../../../docs/adr/0010-opaque-clay-buildings-only.md) | the clay look | all of them |
