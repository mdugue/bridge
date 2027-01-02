# ADR 0069: Frag die Stadt directs a scene: free picture, shots, stages, ways on

- **Status:** accepted
- **Date:** 2026-12

## Context

Frag die Stadt was a chat with a camera attached: every answer flew to
the same aerial view framed into the whole screen (half of it under a
phone's sheet), switching a layer on showed nothing when none of its
data stood in view, follow-ups were written by the model without
knowing what the view had become, and first questions named the answer
or asked for what the twin cannot tell (concept "Regie statt Chat").

## Decision

- **Framed into the free picture.** The framing fits the places into the
  largest rectangle no HUD panel covers (`free-view.ts`, from the same
  `data-scene-cover` boxes as the stand-ins, the desktop caption now
  one of them) and turns the eye about itself so they stand in its
  middle. Panels under 3 % of the screen are buttons, not covers.
- **Shots.** `zeige` takes `bild` (`ask-shots.ts`): *markieren* (in the
  picture and in sight already: no flight), *fassade* (low, 14°, the sun
  weighed three times as much), *ueberblick* (no steeper than 45°),
  *blick* (the eye stays and turns). Without `bild` the places are
  marked where they stand in the picture, else the aerial view as
  before. A heading that sees under 60 % of the places loses to one that
  sees enough.
- **Stages.** A layer `bediene` switches on flies to where it is seen
  when none of its stages is in the picture (`layer-stages.ts`): the
  bicycle counter with the most riders, the loaded tiles' busiest
  counted street, worth halved every 600 m. The trams have none (a
  timetable, no place to stand).
- **Ways on and the course.** Under an answer, fixed chips from what it
  changed (`ask-ways.ts`): two other styles and *Wie vorher* (after
  Papier *Als Modell ansehen* before them), where the
  layer is seen and *Ebene aus*, an hour later and *Wie vorher*. Each
  runs `bediene` steps without the model. The model writes two
  follow-ups at most; each question gets a note of the course before it
  (`ask-history.ts`: asked, shown, changed, offered), built from the
  rows before it alone so the prompt cache holds, and a chip repeating
  one asked or offered is dropped.
- **First questions with evidence.** A landmark's first question only
  where the Stadtwissen holds its answer (`belege` on `GET /api/wissen`'s
  landmarks: architect, inception, named after, style, nickname); the
  one ahead is asked by what is seen, not by its name. No curiosities
  (no curated list), at most one game among four.

## Consequences

- The phone's sheet no longer hides the place an answer flew to.
- Old answers without `bild` frame as before unless the places are in
  the picture already.
- Unchecked: real devices, the shots' look from many places.
