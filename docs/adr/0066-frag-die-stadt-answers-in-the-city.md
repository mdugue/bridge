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
  whole conversation: the dock rises to the top of the screen, and on a
  phone the card grows.
- **Notices, not rows.** What an answer did is said in one line at the
  top of the screen with its way back, through UI SDK's toasts
  (`app/_components/ask-notices.tsx`): a changed view (*Zurück zu meiner
  Ansicht*, for a trial *Übernehmen*) stays while the change does; an
  answer that selected its places over the visitor's selection offers
  *Vorherige Auswahl* for 12 s.

## Alternatives

- **One sidebar for the chat and the cards.** Orderly, but the city
  loses a third of its width and the text stays in front.
- **The answer as the stack's front card.** One column, but the text
  still takes the card's place.
- **Marks at the named places in the scene** (Popover anchored to a
  projected point) wait for the scene's stand-ins (ADR 0065).

## Consequences

- An e2e reads the notice in the top layer, not in the card.
- A phone keeps its card at the top and the selection's sheet at the
  bottom; one sheet for both is open.
