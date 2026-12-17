# ADR 0067: On a desktop, Frag die Stadt is a line and a caption, not a card

- **Status:** accepted
- **Date:** 2026-12

## Context

The desktop's dock (ADR 0066) still read as a chat window: a white card
beside the selection's column, too large and in the wrong place for
what it says, and the first questions were hidden until it opened.
The phone's sheets (ADR 0066) stay as they are.

## Decision

- **One place, bottom centre.** Frag die Stadt stands in the middle of
  the city's free width (`ask-stage.ts`): between the selection's cards,
  when they show, and the toolbar or the open sidebar. The cards and the
  sidebar never move for it; it moves for them.
- **Hidden until asked for.** While Frag die Stadt is closed nothing of
  it stands in the picture: no field, no flags. The toolbar's *Fragen*
  (or the sidebar's entry) shows the field and the flags, and hides them
  again.
- **Talking, a caption over a veil.** The last turn is a caption: the
  question as a quiet line, the answer large and white, its chips
  centred, over a soft blurred shade that rises from the bottom of the
  screen and fades out at its edges (`AskVeil`; the theme's dark tokens
  inside). No card, no head: the field is a pill under it, with a menu
  (voice, *Verlauf*, a new conversation, the key, the Prüfstand) and a
  ×. *Verlauf* raises the veil; older turns stand fainter, like credits.
  The key's form and the Prüfstand keep the card (ADR 0066).
- **First questions where they belong.** Opened, the drawn first
  questions stand over the field. Up to three
  landmarks in view near the picture's middle carry one question each
  as a small flag (`place-prompts.ts`, from the stand-ins, ADR 0065),
  fixed per landmark: one the twin holds the answer to (its `belege`),
  else a look from above. The landmarks are the tileset's dozen and
  every one the Stadtwissen names (a few hundred), so a small city has
  some too. While the camera moves the flags fade out; they fade back in
  once it stands. A press flies to the place at once and morphs the
  whole flag into the field (`prompt-flight.ts`) while the question is
  asked, without selecting anything (the answer selects); a drawn
  question over the field morphs the same way. The answer's own flight
  to the same place, whatever shot it names, is skipped while the
  press's flight is under way or the camera still stands where it
  ended: one flight per place;
  without a key the key's form holds the question and asks it once a
  key stands. They follow the view during a
  conversation too, so turning away brings new ones. Place links in the
  caption are white with a magenta underline. Not on a phone, not on a walk.

## Alternatives

- **The answer at its place, a glass label on a line.** Strong for one
  place, but an answer with none (time, style) or several has no
  anchor, and it moves with the camera.
- **A lighter card.** Still a card; over a bright sky it loses its edge.

## Consequences

- An e2e reaches *Neues Gespräch* through the field's menu on a desktop
  too, and the caption by its turn, not by a card.
- The veil is a backdrop blur under the caption only while it shows.
