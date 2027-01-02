# ADR 0071: The hand holds the city, and every control stands in one rail

- **Status:** accepted
- **Date:** 2026-12

## Context

A drag turned the view by a fixed angle a pixel: from the air the point
under the pointer ran away from it four to five times over. Walking,
flying and Modell each had gestures of their own, landing and taking off
needed a button, and a tap did nothing.
The controls lay in five places (a folding toolbar, a sidebar open at
start, a switch inside it, a stick, Modell's instruments), and the
sidebar covered a quarter of the first picture.

## Decision

1. **What the hand takes hold of stays under it.** In the air a drag moves
   the city: the point pressed stays under the pointer. On foot, where the
   city cannot be moved, a drag looks about, the picture following the
   pointer one to one. The second hand (the right button, `Ctrl`/`⌘`, two
   fingers turned) circles the point it took.
2. **Zooming goes from the air to the street and back.** Zooming in on the
   ground lands, zooming out on foot lifts off. Between the two stands a
   small resistance the HUD shows, so neither happens by accident. A
   landing looks for a place to stand from which its target is in view
   (`lib/city/landing.ts`), never a wall in front of the nose.
3. **A click and a tap mean the same: ask.** Looking about, moving and
   asking no longer share a gesture with a time in it; a long press stays
   as another way to ask.
4. **Motion is short and stops when touched.** A drag let go of runs out in
   about a quarter of a second, any touch ends it, and with *reduced
   motion* there is none: the view lands where it was going.
5. **Pointing answers quietly.** A building the mouse rests on gets one
   thin, faint outline that fades in and out; nothing while the pointer
   or the view moves, never two, none beside a selection. A ring marks
   where a journey ends, for as long as it lasts; none follows the
   pointer.
6. **The card leads on:** the thing asked can be circled, stood before,
   seen from above, a building taken away, from the row under its title.
   Every jump can be taken back (*Zurück*).
7. **One rail.** Everything that is pressed stands in one rail at the
   right: at its top what opens something (*Erkunden*, *Fragen*), at
   its bottom what moves the view (*Zurück*, *Standort*, *Live*, *Fliegen*,
   *Modell*, the compass, *Näher*, *Weiter*), the same buttons in every
   view as far as they apply. It does not fold, and no switch of the view
   stands anywhere else. Searching has no button of its own: the field
   over *Orte* in the panel, *Fragen*, and `⌘K` for both at a keyboard.
   Under a finger the icons stand alone, their words left to a screen
   reader: on a small screen the rail covers the most.
8. **The panel is closed at the start** and opens beside the rail (in a
   window too low for both, the rail's lower end gives way to it). It holds
   what one chooses or reads, in three tabs by purpose: where to
   (*Karte*), how it looks (*Darstellung*), and the rest (*Mehr*).
9. **A phone shows what the mode needs,** at the left foot: the stick on
   foot (pushed past its rim it runs), the height slider in the air, since
   straight up and down is the one way no gesture goes. No *Näher* and
   *Weiter* where two fingers do it.
10. **One bar over the picture, for loaded designs only.** Choosing
    between designs and today is neither a move of the view nor a
    setting: it is what one came for, done again and again with the eye
    on the picture. So it stands at the picture's top in the middle
    (`design-bar.tsx`), from the first design loaded to the last one
    gone; what else speaks there moves below it.
11. **One material, light and dark.** What floats over the city is thin
    glass (`hud-glass.ts`) in the panel's own paper: light or dark as the
    device asks (`prefers-color-scheme`, `theme-dark` in `globals.css`),
    and dark over a night in both, where a light pane would glare. A
    pressed button is a shade of the glass, not a white block.

## Consequences

- A gesture is decided in `touch-controls.ts` on the page and carried out
  in `scene-gestures.ts`, `camera-grip.ts` and `camera-zoom.ts` in the
  scene; the pose stays `camera-pose.ts`'s (ADR 0032), Modell's the rig's
  (ADR 0044).
- A new control that acts at once is a `RailButton`; one that is set or
  read belongs in a tab of the panel. Neither gets a float of its own;
  the designs' bar is the one exception, and takes what belongs to
  comparing designs.
- What a hover may outline must be what a click there would ask about.
- Nothing announces itself over the picture unasked: hints yield to a
  card, a question and the panel, and are gone once dismissed.

## Alternatives

- **Turning by angle, only scaled with the height:** right for one
  distance in the picture, wrong for every other.
- **A mode key or a button for landing only:** kept (`F`, *Fliegen*), but
  who scrolls towards a square expects to arrive there.
- **A highlight that follows the pointer at once, or a cursor ring on the
  ground:** the picture flickers with every move of the mouse.
- **The designs switched in the panel:** it is as wide as a phone, covers
  the picture being compared, and hid the switch under the first design's
  facts.
- **The panel open at the start on a desktop:** it showed what there is to
  set before there was anything to see.
