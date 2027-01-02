# How street photos correct the model

*Deutsch: [Wie Straßenfotos das Modell verbessern](../de/model-check.md)*

The city in the viewer is built by rules: a roof comes from the building
model and the surface model, a wall colour from OpenStreetMap, a street
photo or the neighbourhood. A rule can be wrong, and the data it reads
will not show that. A photo taken on the street does. So once a week an
AI agent puts current street photos beside the viewer's picture and looks
for the rule behind each difference. This page shows how that works, what
it has changed so far and what it does not say.

## How a run goes

1. **Choose photos.** Dresden is divided into cells of 400 m. The run
   visits them in an order that changes every week and takes the newest
   usable photo of a cell from
   [Panoramax](https://panoramax.fr), an open collection of street photos,
   until it has about eight. Photos an earlier run compared are left out,
   as are close-ups and photos whose recorded position lies inside a
   building or right at a wall.
2. **Draw the same view.** The viewer draws the city from the photo's
   place, in its direction and at its time of day.
3. **Compare.** The agent looks at both pictures and notes what differs,
   by fixed criteria (below). What the viewer simplifies on purpose does
   not count: plain surfaces, no signs, no people.
4. **Find the rule.** For a difference the agent looks for the rule that
   made it, and counts how many buildings that rule touches.
5. **Report.** Every run is a public comment (in German) on
   [issue 234](https://github.com/mdugue/bridge/issues/234), with links to
   the photos. The photos themselves are never stored in the project.
6. **A human decides.** A small change may come as a draft with a test.
   The agent never adopts a change by itself.

One principle holds throughout: the rule is corrected, never the single
building. A building that is wrong is a clue, not a task.

| Criterion | What is compared |
|---|---|
| Roof | form (gabled, hipped, flat), direction of the ridge, colour |
| Height | the building's height and its number of storeys |
| Facade | colour, material, the rhythm of the windows |
| Missing or invented | a building, tree, wall or chimney only one of the two pictures shows |
| Position | an object standing metres off |

## What has changed so far

Ten runs, from the end of October to the end of December 2026, compared
38 pairs of photo and picture. These changes to the model came of them:

- **Facade colours from street photos.** The first runs kept finding
  walls in the wrong colour, because OpenStreetMap names a colour for only
  a few buildings. Where at least two drives by a camera car agree on a
  wall's hue, the viewer now uses it. That is 2,374 buildings: 1,339 in
  Munich, 561 in Leipzig, 438 in Dresden, 27 in Hamburg and 9 in Grimma
  ([change 387](https://github.com/mdugue/bridge/pull/387)).
- **One house, one wall colour.** The building model splits many houses
  into parts, and each part used to draw its own shade. Parts of one house
  now share one. That touches 14,290 buildings in five cities, 7,739 of
  them in Dresden
  ([change 403](https://github.com/mdugue/bridge/pull/403)).
- **Sheet-metal sculptures are flat.** Where nobody measured a sculpture
  and OpenStreetMap names only steel, iron or metal, it is a thin plate
  instead of a rounded block: 58 in all cities, 10 in Dresden.

The runs also showed faults in the check itself. It compared some photos
twice, drew some views from inside a wall, and gave up when the photo
service asked it to slow down. Those are fixed.

## What is still open

These proposals come from the same runs and are not decided:

- **Sculptures nobody measured** stand as a rounded block. Those of sheet
  metal are now a thin plate, 10 in Dresden. For the others the data does
  not say what they look like.
- **Ribbon windows** on offices, clinics and university buildings are
  drawn as single windows, on at least 61 buildings in Dresden.
- **Sheds with a gabled roof** become flat boxes. 5,922 of Dresden's 6,625
  small buildings are drawn flat; how many of them have a gable is not
  known.
- **Dark stone** is drawn lighter than OpenStreetMap says, on 7 buildings
  in Dresden.
- **Chimneys** are missing where OpenStreetMap draws them as an outline
  (up to 10 in Dresden), and 22 of 82 in all cities are as thick as the
  rule allows, probably too thick.

## What the check does not say

- **It is a small sample.** 38 pairs cannot say what share of the city is
  right. They show kinds of faults, not a rate.
- **Only Dresden is compared.** A corrected rule also works in the other
  cities, but nobody looks at street photos there.
- **The agent can be wrong.** How often its statements are right has not
  been measured yet.
- **The view only fits roughly.** A photo's position can be metres off and
  its direction a few degrees. Pairs in which the same building cannot be
  found are left out.
- **Light and shadow are not judged.** The pictures are drawn without a
  graphics card, and that is not accurate enough for it.
- **Old and new are compared by eye.** Each changed rule has a test of its
  own, and twelve fixed places are drawn before and after a change (next
  section). Whether they still fit is judged by looking, not measured.

## How a fix stays fixed

A later run knows nothing of an earlier one, so it could report a
deliberate change as a fault. Three things are there to prevent that:

- **A list of decided rules**, each with its reason, which every run reads
  first.
- **Counterexamples instead of new faults.** A photo that contradicts a
  decided rule is counted against that rule. Only a human reverses it.
- **Twelve fixed places in Dresden**, drawn before and after every change
  to a rule. What was right there has to stay right.

## Where to go next

- [How the viewer comes by what it shows](./methods.md): which values are
  measured and which are inferred by a rule.
- [How well Frag die Stadt answers](./answer-quality.md): the other place
  where the project checks an AI's work.
- For developers: [the scheduled routines](../../routines.md).
