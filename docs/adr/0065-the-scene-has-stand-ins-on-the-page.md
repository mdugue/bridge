# ADR 0065: The scene's places have stand-ins on the page

- **Status:** accepted
- **Date:** 2026-12

## Context

The scene is pixels on a canvas the page does not own (ADR 0061): a
keyboard, a screen reader or an agent reading the page (the UI SDK
bridge, WebMCP) finds nothing in it. The HUD's behaviours — arrow keys
by position, typing a name, announcements, the agent's actions — work
on elements of the page only (ADR 0063).

## Decision

- The places worth reaching in the picture have **stand-ins**: one
  invisible option each in a listbox „Im Bild“ laid over the canvas, at
  the point where the thing stands. Which places: what is picked, what
  the last answer showed, the stops of the walk under way and the site's
  landmarks.
- The **scene places them**, with the camera that draws the frame (the
  walker's or Modell's parallel one), once the view has settled, and
  reports them to the page; while the camera moves the page fades them.
  A place stands only where a sight line from the eye reaches it past
  the buildings whose BVH is built, and never under a HUD panel. Nothing
  is projected per frame.
- At most **24** stand-ins exist at once, picks first, then the answer's
  places, the stops, the landmarks, the nearest first (a design's
  handle before all): a phone's DOM
  stays small whatever the site holds (ADR 0047).
- A stand-in takes **no pointer**: a tap, a drag or a pinch on the
  canvas stays the canvas's. Focus shows its ring and its name. The one
  exception is a loaded design's stand-in, a visible handle: a drag on
  it moves the design over the ground (`createMove`), with the screen's
  axes as they lie on the ground there, which the scene reports with
  its point.
- A mouse drag with **Shift** over the canvas is the list's lasso
  (`createLasso`), not a look: the places it touches join the picks.
- The list is one tab stop. The arrows go to the nearest place on
  screen that way, typing finds a place by its name, Enter or Space
  picks it as a click on it would, and the keys the list uses never also
  walk the camera. A view that settles on other places while focus is
  among them is announced.
- In Modell, + and − in the list zoom about the place in focus through
  the Modell rig. UI SDK's `createViewport` is not used: it pans a page
  element, while here the scene's camera owns pan and zoom (ADR 0032),
  which Modell already gives to drag, wheel, pinch and keys.
- The list is a UI SDK primitive: the agent bridge reads its places as
  items and may `select` one, as it does any other part of the page.

## Alternatives

- **The page projects the places itself** from the mirrored camera
  state: it knows neither Modell's camera nor what hides a place, and
  would redo the projection on every move.
- **One element per building or per frame**: a phone's DOM and the
  worker's messages would grow with the city.
