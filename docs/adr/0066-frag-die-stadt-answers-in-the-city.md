# ADR 0066: Frag die Stadt answers in the city, not in a chat window

- **Status:** accepted
- **Date:** 2026-12

## Context

*Frag die Stadt* (ADR 0056) stood as a tall card at the bottom left, in
the column where the selection's Detailansichten stand; while it was
open the cards moved right, into the city. What an answer shows — the
camera's glide, the places it selects, a changed view — matters more
than its text, which is the reassurance behind it.

## Decision

- **The question stands beside the cards.** On a desktop the card is a
  dock at the bottom, right of the selection's column (the same widths)
  and left of the toolbar or the open sidebar; the cards never move for
  it. Where the screen has no room beside the column, the dock covers
  the column rather than shrink below 24rem. While it is open the
  controls' hint bar is hidden; the Hörmodus's way out moves to the top.
- **The last turn only.** The dock shows the last question with its
  answer, chips and evidence. *Verlauf* (the clock button) shows the
  whole conversation: the dock rises to the top of the screen.
- **Notices, not rows.** What an answer did is said in one line at the
  top of the screen with its way back, through UI SDK's toasts
  (`app/_components/ask-notices.tsx`): a changed view (*Zurück zu meiner
  Ansicht*, for a trial *Übernehmen*) stays while the change does; an
  answer that selected its places over the visitor's selection offers
  *Vorherige Auswahl* for 12 s.

- **On a phone one sheet speaks at a time.** The question is a bottom
  sheet (`app/_components/ask-sheet.tsx`, UI SDK's drawer, the page live
  behind it) whose content is the same at every height, only more of
  it: the field and one status line (the bar), the answer and its
  places (half), the conversation (full). It sets itself: an answer
  raises it from the bar, a touch on the city lowers it, the field's
  focus takes it to the top, clear of the keyboard; above the bar the
  scene's controls yield. The notices are its status line, not toasts;
  what is rarely needed (the voice, a new conversation, the key) is a
  menu at the field. The Detailansicht is a sheet of its own that lies
  over it and hides it; its × leads back. The selection's tools
  (*Mehrere*, *Alle zeigen*, the count) are that sheet's first row
  (`pick-tools.tsx`): nothing of the selection floats beside it.
- **An answer's own selection is quiet.** `pickPlaces(places, quiet)`
  marks a selection the answer made (`picked.quiet`,
  `detailShows`): over the open question a phone keeps its card closed,
  the places outlined in the city, until the visitor taps one of them
  or asks the scene.
- **Which sheet speaks is one rule** (`detailShows`, `AskOver`): the
  key's form takes the screen; a question typed over an open card
  hands the screen to its answer until something is selected anew; a
  question the card asked itself keeps the card, which tells the
  answer back.

- **The answer's places carry their chips' numbers in the picture.**
  Each place of the last answer that the settled view shows gets a
  numbered disc in its stand-in (ADR 0065, `answerMarks`); a tap
  selects it. A place that is picked or a landmark stands as that, with
  its own height and reach, so its walls do not hide the answer's bare
  point.

## Alternatives

- **One sidebar for the chat and the cards.** Orderly, but the city
  loses a third of its width and the text stays in front.
- **The answer as the stack's front card.** One column, but the text
  still takes the card's place.
- **A Popover anchored to each named place.** A popup per place is
  more than a number needs; the marks sit in the stand-ins instead.

## Consequences

- An e2e reads the notice in the top layer, not in the card.
- The sheets' heights are shared numbers: the question's bar
  (`ASK_BAR`) lifts the scene's controls, the Detailansicht's fold the
  ray's chips above it.
- The question's field is 16 px on a phone, so its browser does not
  zoom into it.
