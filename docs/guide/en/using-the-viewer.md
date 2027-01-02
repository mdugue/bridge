# Using the viewer

*Deutsch: [Bedienung](../de/using-the-viewer.md)*

The interface is in German. This page walks through it label by label. You
need a browser with **WebGPU** (the newer graphics interface: Chrome,
Edge, and Safari from iOS and macOS 26 offer it) and, for a smooth
picture, a
reasonably recent graphics card. Phones are supported: they automatically
get a lighter render budget.

## Choosing a city

The start page (`/`) shows one card for every city this deployment was
built with: the city's map in the viewer's ground colours, its Land, the
area it covers and how many viewpoints it has. A card opens that city's
viewer, which has an address of its own — `/dresden`, `/leipzig`, … — so a
link or bookmark leads straight into it. Inside the viewer, *Andere Stadt*
("another city") beside the city's name at the top of *Erkunden* leads back to the start page. The start page also links to the
knowledge base (`/wissen`).

Above the cards, *Sortieren* ("sort") orders them. *Empfohlen*
("featured") puts Dresden first — the best-kept city — and the rest by
name; the other orderings rank by a figure the build measured for every
city the same way, and each card then shows its figure: the most tree
crowns per km² (as the surface model sees them), the greenest (forest,
meadow and fields in the land cover), the most water, the tallest houses
(the median building's height), the most densely built (the share of the
ground under a roof), the hilliest (the ground's height range), the most
landmarks, the largest area.

## Loading

The loading screen is a sheet of clay drawn in contour lines: a magenta
ring in the middle widens as the city loads, the clay inside it takes on
colour, and a dashed line marks where the scene becomes walkable. Below
it are five stages (three on a phone). The first three
(buildings, terrain, light) end at a thin magenta divider, the point
where the scene becomes walkable (*begehbar*): from that moment the overlay dissolves and you can move,
while the remaining two (the surroundings in view, then trees, lamps,
rails and walls) stream in behind a small pill at the top of the screen.
*Alles geladen* means everything in your view is in – not the whole city.
After that the viewer keeps loading as you move: the city is streamed tile
by tile, detailed near you and coarse further away. When that takes a
moment, on a long flight for instance, a small *Umgebung lädt* ("loading
surroundings") hint shows at the top of the screen (see [how a visit unfolds](./how-it-works.md#how-a-visit-unfolds)).

The picture shows the same thing: while the city is still filling in, it
colours in outward from where you stand. What is complete keeps its
colours; beyond a slowly breathing magenta line the city lies as unfired
clay, grey and lined with contours, until the line has reached it. When
nothing is left to come, the line runs out to the horizon and the colours
follow.

While the city loads you can already open *Erkunden* ("explore") at the top right and
pick a place, click a spot on the map or apply a snapshot: the load starts
over at that place (the loading screen names it as *Start*), so you arrive
there instead of at the usual start and then travel. The sun, the time and
the look can be set too; the tools, *Sicht merken* (remember this view)
and saving a picture wait until the scene is up.

## Moving around

In the air your hand holds the city, on foot your gaze: what you take hold
of stays under the pointer or the finger.

| Mouse and keys | Flying | On foot |
|---|---|---|
| Drag | move the city | look around |
| Right-drag, or drag with `Ctrl` / `⌘` | circle (sideways) and tilt (up and down) about the spot under the pointer | look around |
| Mouse wheel, two fingers or pinching on a trackpad | towards the spot under the pointer, or back from it; all the way in: **land** | forward and back along the ground; far enough back: **take off** |
| `+` / `−`, *Näher* / *Weiter* | the same, towards the middle of the picture | the same, straight ahead |
| Click | ask what stands there | ask what stands there |
| Double-click | part of the way towards it | walk there |
| `W` `A` `S` `D` | fly | walk |
| `↑` `↓` / `←` `→` | forward and back / turn | forward and back / turn |
| `Q` / `E` | circle what lies in the middle of the picture | turn |
| `Space` / `C` | climb / sink | – |
| `Shift` | faster | run |
| `F`, *Fliegen* | land | take off |

| In every view | Does |
|---|---|
| `N`, a click on the **compass** | turn north |
| `Backspace`, *Zurück* ("back") | to the previous view, before the last jump |
| `1` – `9` | glide to the first to ninth place |
| Click on the minimap (under *Erkunden*) | glide there (on foot you land standing; flying, at the same height) |
| *Standort* | jump to where you really are |
| `I` | ask what stands under the mouse pointer (immersive: at the centre) |
| `R` | demolish the building under the mouse pointer (immersive: at the centre) |
| `⌘K` / `Ctrl+K` | one input for everything: fly to a landmark, switch the way of seeing, picture style and data layers, or hand what you typed to *Frag die Stadt* |
| `V` | switch to the next picture style (Pastell → Comic → Film noir → Sin City → Papier → Strich → Schwarzplan) |
| `M`, *Modell* | switch to the city in parallel projection and back (see [Modell](#modell-the-city-as-a-planner-draws-it)) |
| `Alt` + mouse wheel | focal length (narrows or widens the field of view) |
| `Esc` | leave immersive mode |

| Fingers | Flying | On foot |
|---|---|---|
| One finger drags | move the city | look around |
| Two fingers apart / together | towards the spot between the fingers, or back from it; all the way in: **land** | forward and back; far enough back: **take off** |
| Two fingers twist / slide up and down together | circle / tilt | – |
| Tap | ask what stands there | ask what stands there |
| Double-tap | part of the way towards it | walk there |
| Joystick (bottom left) | – | walk; pushed past its rim: run |
| Height slider (bottom left) | pushed up it climbs, pushed down it sinks, let go you stay at that height; the further the faster | – |
| *Live* (only with a compass) | view and position follow you and your phone until you switch it off or drag | the same, also until you use the joystick |

While walking you are held at eye height on the terrain and collide with
buildings and walls. Flying, you meet facades too, sinking stops at eye
height above the ground, and rising ground lifts you with it. You never
end up inside a building or below the ground: a double click on a facade,
a snapshot or your location inside a house sets you down in front of it,
in the air over its roof, and a glide climbs over whatever stands on its
way. Any input cancels a glide to a viewpoint that is in progress. Where a
glide you started ends, a pale ring lies on the ground until you arrive.

**Landing and taking off** need no button: zoom in on a square or a facade
and you end up there on foot; zoom back far enough on foot and you take
off. A small resistance lies between the two, so it does not happen by
accident: a hint at the bottom fills up (*Weiter scrollen: landen*,
"keep scrolling: land"), and who stops stays where they are. Landing, the
viewer looks for a spot beside the buildings from which you see what you
zoomed in on. `F` or *Fliegen* rise to about 30 m, looking slightly down
onto the street, or sink to the ground below you. During a landing or a
double-tap glide you can look around without stopping it. Flying, the
higher you are, the faster you go.

**Momentum:** let go while dragging and the movement runs out over a
quarter of a second; any touch stops it at once. With *reduce motion* set in
the operating system there is no run-out, no glide and no circling: the view
stands where it was going.

At the right stands a **rail** with every button, each with its name under
the icon; on a phone or tablet the icon stands alone, to leave more of the
city in view. At the top what opens something: *Erkunden* ("explore", the
folded map) and *Fragen* ("ask", the speech bubble,
[Frag die Stadt](#frag-die-stadt)). At the bottom what moves the view: *Zurück* (once there is a previous view), *Standort*,
*Live*, *Fliegen* and *Modell*, the compass, whose needle points north,
and on a computer *Näher* and *Weiter* ("closer", "farther"). On a phone
held sideways and in a low window it lies flat, and its lower part makes
room while *Erkunden* is open.

The controls are light or dark as your device is set; over a city at night
the buttons are always dark.

*Standort* ("location") asks the browser where you
are and puts you down there at eye height, on foot. On a phone with a
compass you then look the way the back of the phone points (its top edge
when it lies flat); without one the view keeps its direction. A short line
at the top reports the precision — GPS in a city is often 5–20 m off, a
phone compass a few degrees. If you stand outside the area, a small window
says how far and offers where to go instead: one of the vantage points, a
spot you pick on the map, or staying where you are. If you stand in
another city this site also shows, the window says so first and offers to
jump there: its viewer opens with you standing where you are (the
position travels in the link's query, `?at=`, so the host's request log
records it when you follow the link). Browsers ask for permission first
(iPhones for the compass too); otherwise the location never leaves the
device — not even in a crash report (see *When it crashes*).

*Live* appears as soon as your phone reports compass readings (an iPhone
asks for permission on the first tap; a computer without a compass never
shows it). Switched on, the city becomes a window you hold up: turn around
and the view turns with you; tilt the phone and you look up or down. And
when you start walking, the camera walks along — it follows your GPS
position, smoothed so the fix's scatter doesn't jolt. Outside the area, or
without a location, only the view follows. A second tap, dragging to look
around or the joystick hand the controls back to you. *Live* and
*Fliegen* combine: you then hover over your position like a drone, and the
height slider or two fingers apart and together take you higher or lower.

A line at the bottom shows the essential controls of the view you are in
until you dismiss it with *Verstanden* (once each on foot, flying and in
Modell); the full table stays available under *Erkunden › Mehr ›
Steuerung*.

## Modell: the city as a planner draws it

`M` or *Modell* in the rail switch to **Modell**: the city in parallel projection, the way
urban planners draw it. The view backs away and narrows in a short dolly
zoom until the perspective is gone; `M` again glides back to where you
were — or, if you have moved the picture far, to a view from the air over
its middle.

A parallel projection has a scale instead of a distance: equal lengths
stay equal wherever they stand in the picture, near or far. You move the
sheet, not yourself, and it stays parallel whatever you do — coming nearer
only changes the scale:

| Input | Does |
|---|---|
| Drag | move the picture (the ground under the pointer stays under it) |
| Mouse wheel / two fingers apart or together | scale, about the pointer |
| `+` / `−` | one step of the scale |
| Right-drag or `Ctrl`-drag / two-finger twist | turn (under two fingers the ground turns with them); on release it settles on the nearest 15° |
| `Shift` + right-drag | tilt (the view becomes *Vogelschau*) |
| `Q` / `E`, *Links* / *Rechts* | turn by 90° |
| `W` `A` `S` `D`, arrow keys | move the picture |
| Double-click / double-tap | centre the picture there |
| `1` – `9`, *Orte*, the minimap | centre the picture on that place, keeping scale and turn |
| Click / tap | ask, as always |
| `F` | leave Modell into flight |

Bottom left, where the joystick sits on foot, is the **scale bar** — a
round length in black and white segments, with the scale under it
("1 : 2 500 bei 96 dpi": a screen pixel taken as 0.26 mm). The **compass**
in the rail shows north in the picture, between two quarter-turn buttons; a
click on it turns north up. The minimap draws the ground the picture shows.

In Modell, *Erkunden* opens with **Projektion**: the views,
each on a card with the cube it draws:

| View | What it is |
|---|---|
| *Isometrie* | the 30° isometry: tilted 35.26°, all three axes shortened alike (lengths along them × 0.816), turned to the diagonals |
| *Vogelschau* | parallel from above at a free tilt (slider) and turn |
| *Militär* | the Militärperspektive: the ground plan undistorted and to scale, heights standing straight up over it — at 30°/60° or 45°/45° to the sheet's edges, heights × 1 or × ⅔ |
| *Lageplan* | straight down, north up |
| *Ansicht* | level, onto the line through the middle of the picture; everything in front of it is cut away |
| *Schnitt* | the same, with what the cut opens filled black (poché) and the ground drawn as a profile below it |

Beneath them: the current scale and the steps 1:500 … 1:10 000 (zoom is
free in between); *Ausschnitt mit Sockel* ("cut-out with plinth"), which
keeps only the middle of the picture and stands it on a dark plinth, like
a model cut from the city (*neu setzen* takes the current middle; it ends
with Modell; the first time it says *Wird vorbereitet …* for a moment
while the city's drawing is prepared for the cut, and the city keeps
moving meanwhile — buildings just outside the cut still cast their
shadows over its edge; should it fail to prepare, the line beneath says
so, with *noch einmal versuchen*, "try again"); and *Bild speichern*.

**Trees stand at every scale.** Close up every tree is in the picture;
where the city is drawn coarser — zoomed far out, the whole city at
once, or when the device has to save memory — a third of them stand, their
crowns drawn wider so a wood still reads as a wood, each where its tree
stood. The same happens in the distance on foot and in flight. The
bridges stand at every
scale, a road bridge with its footways, kerbs and carriageway, the stone
ones in courses of dressed stone.

Every picture style works in Modell; *Strich* and *Schwarzplan* are made
for it. Depth of field, the warm/cool grade and the vignette rest while
Modell is on, the distance haze opens, and the sky gives way to the
style's paper.

**Bild speichern** ("save picture", under *Erkunden › Mehr*) saves the
current view as a PNG with a legend strip under it: north arrow, scale
bar, the view and the scale the picture has when printed at 300 dpi, date
and time, and the data sources' credits (their licences ask for them). In
Modell the picture is rendered larger than the screen — on a computer
about three image pixels per screen point, on a phone two, in tiles, with
a veil over the city for the moment it takes; in Gehen and Fliegen it is
the frame as you see it, with the credits.

## Asking a building

The city carries no labels until you ask. Ask it: a **click** on a
building; on a touch screen, a **tap**. A mouse resting on a building shows
with a thin, faint outline which one you would ask; `I` asks what stands under the
mouse pointer (in immersive mode, which hides the pointer, what stands at
the centre; only there a dot marks it). The building gets a fine hatch and a line round its outline,
both in the controls' pink accent (in the other picture styles in that
style's lettering colour), and a card opens; a
click on nothing closes it again. Beside the building its **name** now
stands in the city itself, as long as the question does: a landmark's
large, with when it was built and by whom, when it was rebuilt and how
tall it is (from Wikidata, listed on the card too) underneath; a named building with its
address; an ordinary house just its address, small; a tree, a lamp or a
bench what it is. The letters are built: a little deep, lit by the sun
and casting a shadow wherever the sun reaches, down to the ground below. From the street they stand on the building's roof
(a church's on its nave),
turned to the facade you see best, or beside it;
looking steeply down from the air they lie on the ground beside it (from
a flatter angle they stand up, so they stay readable); close up they
stand before its facade like an inscription; from far off only the name.
A long name breaks over a few lines. It moves aside when another building would hide it or a panel covers it, but only once the new place has stayed better for a moment, shows as a pale outline where the city still
covers it, and is set in each picture style's own type — in Comic in a
yellow caption box that stays clear of the building, in Schwarzplan, seen from above, on the ground
like a plan's lettering. You need not hit a small house exactly:
when nothing stands right under your finger, the building most of the
ground around it belongs to answers. On a phone the card is a sheet at
the bottom: folded it says what the building is and where; swipe it up
(or tap *Angaben und Quellen*) for the rest, swipe it down to fold or
close it — the joystick and the rail step aside while it is open, and
the city stays live behind it.

Under the title stands what you can do with the thing you asked:
**Umrunden** ("circle") flies there and goes slowly round it until you touch
something; **Davorstellen** ("stand before it") puts you on foot in front of
it, looking at it; **Von oben** ("from above") looks steeply down on it and
its surroundings; **Abreißen** ("demolish") takes a building out of the city
for this visit. *Zurück* in the rail brings you back to where you were. (In
Modell only *Abreißen* stays: there you turn and move the picture
yourself.) Below stand questions about it for *Frag die Stadt*.

The card says only
what the data knows:

- the building's **name** (from OpenStreetMap) or its official **use**
  (the ALKIS building function of the city model; for most houses it is
  recorded as *not specified*, and the card says exactly that),
- its **address** (OpenStreetMap),
- **height** (measured), eave, **roof** form and pitch, ground area, the
  **storeys** where OpenStreetMap has them, how many parts the model
  divides it into, whether it is a listed monument or has a shop on the
  ground floor,
- its **identifier** in the official city model (to copy — other datasets
  know the building by it),
- and one **source line** per dataset the card quotes, with its edition
  and licence: for the city model the year of the model, the year its
  roofs were measured and its footprints drawn.

A shed or garden house the laser scan found but the city model lacks says
so. Esc, × or a swipe down closes the card and removes the hatch; the
next question asks the next building. Nothing is estimated: a building without mapped
storeys simply has no storey line.

Under **Daten** ("data", folded at the end of the card) the card says how
the viewer draws the building, value by value: storeys, the facade's
material and base colour, the windows, plinth and cornices, front doors,
passages, shopfronts, dormers and chimneys, the roof colour, the light at dusk and whether it is
a landmark. Each value names its source (say *Material Glas —
OpenStreetMap · building:material*), carries the badge of how the viewer
came by it, and links, where it can, to the place: the OpenStreetMap
objects there, the street photos on Mapillary, the Wikidata item. Here
estimates and assumptions do appear, marked as such (*≈ angenommen*,
assumed): storeys estimated from the height, say, or counted from the
eave in the storey height of the mapped houses nearby (*Geschosse: von
der Traufe gezählt, in der Geschosshöhe der kartierten Nachbarhäuser*,
source OpenStreetMap), or windows after the house's type where no photo
measured them. For a building of several parts it describes the part you
clicked.

Trees, monuments and fountains, and bridges answer the same way.
Whatever you asked is framed by a soft line on a pale fringe (pink, or
the picture style's lettering colour) —
along its outline as you see it now, the same width on screen near or
far. The fringe flashes briefly when you ask. A **street tree**
says its species (German and botanical), its street and number in the
city's tree register, the height, crown and trunk the register measured
(a size the register lacks is left out, not guessed) and the age it
records, with the date of that record. A **monument** says its official
name and, for a fountain, the basin's form; a **bridge** its name, its
structure and main span (from Wikidata, whose identifier you can copy),
its length and the shipping clearance under it.

The **traffic data** can be asked too, while its layer is on. A
**traffic flow** says its street, the vehicles counted a day both ways
and per direction (named by the compass point they head to, with the
heavy-goods share), the year and how they were counted — and where the
source counts both directions only together, the card says so rather
than inventing a split. It adds an estimate for the time set, labelled
as one, from a typical daily curve. A **bicycle counter** says the
bicycles of the last full hour per direction and when they were counted.
Both cards name their source and licence.

**Selecting several things at once:** `Shift`+click (or `Shift`+`I`)
adds what you ask to the selection instead of replacing it; a second
`Shift`+click on the same thing takes it out again. On a touch screen,
which has no `Shift`, *Mehrere* above the card switches this on: every
tap then adds. Everything selected carries the hatch and the
outline, and lies as a stack of slightly turned, numbered cards behind
the open one (on a phone as small cards above the sheet) — a click
brings one to the front, the × takes it out. You leaf through the
stack by swiping or flicking the front card aside (it flies off and the
next moves up, round and round), with the arrows beside the count
("2 / 5") or with ← and →; on a phone, swipe across the sheet. *Alle
zeigen* ("show all") sets the camera so that everything selected is in view. Each card
keeps its *Hier auch* ("here too"). A selection holds up to eight
things; a ninth pushes out the oldest. The places an answer of *Frag
die Stadt* shows are selected the same way.

**By keyboard and screen reader:** once the view stands still, the
things in it you can reach — what is selected, the places of the last
answer, the stops of a walk, the landmarks — are a list called *Im
Bild* ("in view") that `Tab` reaches. Focus shows a ring and the name at
the thing itself; the arrow keys go to the next one in that direction
on screen, typing the first letters of a name jumps to it, and `Enter`
or `Space` asks it as a click would. Inside the list the letters spell
and do not walk. A screen reader hears how many places the view holds
when it settles on others. Up to 24 are in the list; one hidden behind a
house or under a card is left out.

**The answer's places in the picture:** each place of Frag die Stadt's
last answer that the settled view shows carries its chip's number on a
disc where it stands; a tap selects it, as the chip would. A place the
answer names that is picked or a landmark carries the number on that.

**More at once, a design, Modell:** with the mouse, a drag with `Shift`
held draws a rectangle over the picture; the places it touches light up
and join the selection when you let go (a walk's stops are views, not
things, and stay out). A design you loaded shows a dashed handle at its
middle: drag it and the design follows the pointer over the ground; in
the list, `Alt` with an arrow moves it a metre that way on screen
(`Shift` too: ten). In Modell, `+` and `−` in the list zoom about the
place in focus, which stays where it is, and the new scale is said.

## Frag die Stadt

*Fragen* at the top of the rail opens **Frag die Stadt** ("ask the city"):
questions about the city in your
own words ("Who built the Frauenkirche?", "What is in front of me?",
"What does this look like in the evening?"). The four first
suggestions are drawn anew for each conversation and read the moment:
the landmark you look at, the time set, the season or the city's
data layers; the pen at the top starts a new conversation. A
language model searches
what the city model knows — the buildings' names, addresses, use and
height, the landmarks with what Wikidata says of them —, flies the view
to the place, sets the time, picture style, way of seeing, a data
layer or a control under *Erkunden* where it helps — with the same controls you
use, seeing what you changed on them since the last question — and
answers in a few sentences with its source. Where it changed something,
a notice at the top says so, and *Zurück zu meiner Ansicht* (back to
my view) puts your settings back; "what would it look like …" changes
them on trial only, with *Übernehmen* (keep) or *Zurück* (back). Where
the answer selected its places over yours, *Vorherige Auswahl*
(previous selection) in the notice brings yours back. On a desktop
*Fragen* shows the field *Frag die Stadt …* at the bottom in the middle
of the free width (and hides it again); up to three landmarks in view
then carry a small flag with a question that a click asks: the camera
flies there at once and the flag turns into the field. The flags
follow the view.
Opened, a few first questions stand over
the line. The answer shows as a caption over a soft shade, the last
one only; *Verlauf* in the line's menu (···) shows the whole
conversation, the older turns fainter. On a phone the question
is a sheet at the bottom: a bar with the field and one line that says
what is happening or what the answer changed; an answer raises it to
half the screen, at the top it shows the whole conversation, and a
touch on the city lowers it again. *Mehr* (···) at the field has
reading aloud, a new conversation and the key. An answer's places are
marked in the city; a tap on one opens its card as a sheet of its own
over the answer, and its × leads back to it. Above each
answer one line says what it looked up and did (a click lists every
step); every answer is marked *KI* (AI), and the places it shows are
buttons in the text itself that fly there. Once the answer is done,
each sentence whose numbers, years or names stand in what it looked up
carries its source in small type; a sentence with a number no source
holds is underlined with dots: the model said that on its own. The
Detailansicht of a building, monument, tree or bridge offers two
questions about it ("Erzähl mir von diesem Gebäude.", "Was steht
daneben?"); a tap asks in the conversation, the model gets the
selection with its facts, and the answer appears, shortened, in the
card too, marked "Erzählt von … (KI)" (told by … (AI)). The camera frames the places it names itself into the part of
the picture no panel covers: what stands well in the picture already is
only marked, a building is shown low from the front with the sun
behind, several places in an overview, and "what do I see" only turns
the view. An answer that switches a data layer on flies to where it is
seen (the counter with the most cyclists, the busiest street). Under
the answer each place
is a button (a click flies there, *Alle zeigen* shows them together
while they lie close enough), "nearby" shows the reach it took with
*enger* (narrower) and *weiter* (wider), after a new style, layer or
time fixed ways on (two other styles, *Wie vorher*, *Ebene aus*, *Eine
Stunde später*), and at most two follow-up questions that repeat
nothing asked before wait to be tapped. The first questions ask about
what is seen, and only where the Stadtwissen knows the answer. Questions of how many, which is first
and how far ("How many lime trees stand here?", "Which is the tallest
building?", "How far is it to the Kreuzkirche?") it answers by
counting, ranking and measuring in the city model — every LoD2
building, the trees of the street-tree register, the bridges, the
tram stops; a ranking stands under the answer as bars, each a button
that flies there. Questions about traffic ("Which street here is the
busiest?", "When does the next tram leave Postplatz?") it answers from
the city's traffic counts and the tram timetable, at the time set:
vehicles counted per day with the year of the count, an estimate for the
hour, the timetable for the trams, no live positions. Without a key, a few questions answered
ahead stand above the key field (those about the nearest landmark
first): a tap shows the answer with its sources and flies there,
marked "Vorab erzählt von … (KI)" (told ahead by … (AI)); every
sentence in it stands so in Wikidata. It runs on your own key from a provider (Anthropic, OpenAI,
Google Gemini, OpenRouter or the Vercel AI Gateway; the picker offers
a fast and a thorough model per maker) and at your cost, mostly under a
cent per question; the key stays in your browser
([privacy](/datenschutz#frag-die-stadt)). How well the models answer is
measured on a test bench:
[How well Frag die Stadt answers](./answer-quality.md). As a **voice guide**: *Sprechen* takes a question by
microphone (where the browser recognises speech), *Vorlesen* reads the
answers aloud (switched on, the last one at once), and the *Hörmodus*
softly darkens the edges and lets the scene rest — for walking with
the phone in your pocket, together with *Live* in the rail; ending
it ends the reading it switched on. Stopping an answer halts it, and
the view stays where it is. "What is that up ahead?" asks the city model
what stands at the centre of the view (in Modell: where it is aligned)
and opens its card.

### Asking about a design

With a design of your own in the city (*Erkunden* › *Mehr* › *Eigener
Entwurf*) you can ask about it as about a building. The likely questions
stand in the designs' bar over the picture (*Entwurf befragen*) and as the
chat's first suggestions: "Wem nimmt der Entwurf Sonne?" (whose sun does
it take), "Wie hoch und wie groß ist der Entwurf?" (how high and how
large), "Welche Wahrzeichen verdeckt der Entwurf von hier?" (which
landmarks does it hide from here). The figures are measured in your browser, not guessed by the language
model:

- **Sizes and gaps** — height, top above sea level (NHN), area seen from
  above, length and width, which buildings it replaces, how far off the
  nearest neighbours stand, and, when asked, the gap to a given place
  ("How far is it to the Kreuzkirche?"). A landscape plan without a
  building has only its extent here.
- **Shadow** — how many hours of direct sun it takes from which
  neighbour: on 21 March, the usual day for judging sunlight, or on the
  day you name; and how long its shadow is at a given hour. The model
  then sets the day and the hour at which you see it.
- **Sight lines** — which landmarks it hides from where you stand.
- **Variants** — with several designs picked at once, one question
  measures up to four of them in turn and sets them side by side
  ("Welche Variante nimmt den Nachbarn am wenigsten Sonne?", which
  variant takes the least sun). Afterwards the picture shows what it
  did before, *Heute* (today) too; while it measures, the bar does not
  switch. A variant whose file cannot be read is left out, and the bar
  says why.

With the camera far away it flies to the design first: only there are the
buildings round it loaded. The sums use the city model's buildings,
without trees and hills; it is an estimate, no proof under DIN EN 17037.
Noise and wind the city model does not compute, and the answer says so.
Title, place and figures go to your AI provider, never the file or its
geometry ([privacy](/datenschutz#entwurf)).

## Erkunden ("Explore")

*Erkunden* at the top of the rail opens a panel beside it with three tabs:
*Karte* ("map": where to go), *Darstellung* (how the city looks) and *Mehr*
(what you take along, bring along and look up). It is closed at the start;
on a phone it comes in from the right as a sheet over the picture.

### Karte ("Map")

- **Minimap** — the whole area from above, with the land-use colours, the
  bridges and the footprints of the buildings currently loaded. Your position and view
  direction are drawn on it; a click glides there.
- **Orte** ("places") — where to go, as one list: the hand-picked
  vantages and the city's landmarks together. The search field above them
  goes through every name; below it the first six show, and *Alle … Orte
  zeigen* ("show all places") opens the rest. A row glides there (in Modell it centres the picture on
  it); the icon says how you arrive — on foot, from the air, or at a
  landmark — and on a keyboard the first nine also answer to `1` – `9`.
  - *The vantages* come first, in the order they were chosen. In Dresden,
    *from the air*: *Altstadt-Silhouette* (the start view, low over the
    Elbe), views from above onto the *Frauenkirche*, the *Brühlsche
    Terrasse*, *Albertplatz*, *Alaunpark* and *Zwinger & Semperoper*, a
    low flight over the *Äußere Neustadt*, plus *Carolabrücke* (over the
    river), *Elbe-Panorama* (high above the bend), *Über den Dächern*
    (a low glide over the old town roofs), *Großer Garten* (above the
    Palais, the Palaisteich and the park's crowns behind it), *Blaues
    Wunder* (over the Elbe, the bridge spanning from Blasewitz to
    Loschwitz), *Waldschlößchenbrücke* (over the Elbe meadows, the old
    town's towers downstream) and *Hauptbahnhof* (down onto the platform
    halls, Prager Straße leading to the old town); *at eye level*:
    *Canaletto-Blick* (on the Elbe meadow, the old town across the
    grass), *Elbufer* (the tree-lined Neustadt bank), *Am Japanischen
    Palais* (on the Neustadt meadow where Canaletto painted), *Neumarkt*
    (in front of the Frauenkirche) and *Palais im Großen Garten* (at the
    south end of the Palaisteich, the baroque Palais across the water).
  - *The landmarks* follow: the city's best-known buildings and
    structures, up to twelve — the Hofkirche and the Kreuzkirche in
    Dresden, the Chilehaus and St. Michaelis in Hamburg. The list is not
    hand-picked: it comes from Wikidata (the buildings with the most
    Wikipedia articles, matched to the buildings the viewer draws), so
    every city gets its own. A landmark a vantage already shows is not
    listed twice — the Frauenkirche is the vantage *Frauenkirche*, the
    Zwinger and the Semperoper are *Zwinger & Semperoper* (the search
    finds them by their own names) — and an institution housed in a more
    famous building is that building (the Rüstkammer is the
    Residenzschloss). A landmark row glides up to a view from the
    south-south-west, a little above it and higher the taller it is.

  *Sicht merken* ("remember view") in the list's heading remembers where
  you stand: *Gemerkte Sicht* then heads the list and jumps back there,
  with an ✕ to forget it.
- **Spaziergänge** ("walks") — guided walks through the city, written by
  Claude, an AI, and marked as such on every stop (in German). Dresden
  has four: *Augusts Bühne* (the old town as a stage of power), *Narben
  und Nähte* (how the city lives with its wounds), *Gold, Milch und
  Eigensinn* (the Neustadt) and *Wunder am Elbhang* (upriver to
  Loschwitz); Leipzig, Hamburg, Munich, Meißen, Grimma and Unna have
  one each: *Messe, Musik und Montag*
  (Leipzig), *Backstein und Wasser* (Hamburg), *Teufel, Tanz und Löwen*
  (Munich), *Schloss, Dom und Porzellan* (Meißen), *Grimma an der Mulde*
  and *Licht unter der Stadt* (Unna). A walk opens a card over the
  scene: each stop glides slowly to its view, sets today's date at the
  hour the stop is best seen (a facade in evening light, a square at
  night) and, where the stop asks, a picture style; a walk leaves Modell
  once, since it tells what you see. The speaker at the top reads each
  stop aloud, already during the glide there; you can look around during
  the glide and it still lands on the stop, and the light travels with
  the glide to the next stop's hour. In Chrome Google's online voice
  "Google Deutsch" reads, elsewhere the device's best voice; another
  can be chosen, online voices marked as such
  ([privacy](/datenschutz#frag-die-stadt)). The title is read slower,
  "Genauer hingesehen" set off by a pause. The card tells the stop, adds
  what is special about today or this season, and names one detail to
  find in the picture. What the model does not show — a statue, a
  relief, an inscription, an interior — a Wikimedia Commons photo in the
  card shows, with its author and licence: a wide one across the top, a
  tall one beside the text (above it on a phone); a click shows it
  whole. It is served by this
  site, not by Wikimedia. Where the text names a building or monument of
  the stop, the name is a button that picks it and opens its card; what
  the text only points at is listed below it under *Im Bild*. *Belege* ("sources") folds out every claim the stop makes
  with the source it comes from — Wikipedia, an institution's page, the
  city model's own data; legends are told as legends. *Weiter* and
  *Zurück* move between the stops, × ends the walk and gives the picture
  style and the time back. On a phone the card is a sheet at the bottom
  that starts folded: tap or pull up its handle to open it, pull it down
  to fold it again; the joystick and the rail step aside while the
  walk runs. How they are written: [walks.md](../../walks.md).

### Darstellung ("Look")

- **Sonne und Zeit** ("sun and time") — a date picker and a time-of-day slider.
  The slider's colour band marks that day's real sunrise and sunset. The
  sun's position is computed for Dresden for the chosen instant; shadows,
  sky, fog colours and the dusk glow in buildings follow it. The scene
  opens on a summer day, 18 July of the current year, at 14:00: the trees
  in full leaf, the sun high but still casting readable shadows, sunset
  after 21:00. *Jetzt* ("now") sets today's date and the current time;
  *Sommertag* ("summer day") returns to the summer day at 14:00, the instant the
  default look is tuned for.
- **Bildstil** ("picture style") — the seven drawings of the city
  (described below).
- **Verkehr und Daten** ("traffic and data") — up to three data layers over the
  city, each with its own switch, all off at start; a city shows only those
  it has open data for (see [Sources by city](./sources-by-city.md) and
  [Where the data comes from](./data-sources.md)):
  - *Kfz-Verkehr* ("motor traffic"): the vehicles counted per day as
    glass flows on the carriageway, one per direction — wider, taller and
    deeper in colour (sage, peach, coral, rose, wine) where more traffic
    runs, light running through them. The flows follow the time set: each
    day's count is spread over the day on a measured typical daily curve
    (slim and nearly dark at night, full and slow at the rush hours);
    below the switch, how busy the hour is;
  - *Radverkehr (live)* ("cycling, live"): at each of the city's counters
    two glass columns, as tall as the last hour's bicycles per direction; below
    the switch the list of counters with their numbers, a click flies
    there;
  - *Straßenbahnen (Fahrplan)* ("trams, by timetable"): every one of the city's trams
    where the timetable has it at the time set, each in its operator's colours and
    length, trailing light — the clock runs on from there; below the switch, how
    many are out.

  From the air the flows, columns and trails widen and thicken so they
  stay legible. Each picture style draws them its own way: *Pastell* as
  glass, *Comic* in printing inks (blue, yellow, red by the amount) with a
  black contour, *Film noir* as light trails of a long exposure, *Sin
  City* red, *Papier* as coloured tissue paper (lit from inside at night),
  *Strich* in plan colours with a pen's edge (a warm light at night), the
  *Schwarzplan* as a band outlined in black.
- **Feinheiten** ("details", folded) — the one slider left, *Nebel* (the
  distance haze, a percentage).
  *Zurücksetzen* ("reset") returns it to its start value and leaves the
  picture style as it is. The rest of the look is fixed (below), the
  trees too: near the camera they always wear their rich multi-tuft
  crown, as far as the city's budget goes.
- **Verschattungsstudie** ("shadow study", folded) — chips for 21 March,
  21 June and 21 December of the year shown and for 9, 12, 15 and 18
  o'clock set the sun in one click; *Als Blatt speichern* renders the
  current view at all twelve instants and saves them as one sheet — a row
  per date, a column per hour — with the legend under it (in Modell with
  scale bar and north arrow). The hours are your device's local time.
  In *Sin City* and the *Schwarzplan* the date, the time and the study
  rest (they draw in their own light); a note says so, and switching the
  style back brings the time set back.

A picture style draws the same city another way; switch it at any time,
with a click or with `V`. The first time, a style takes a moment: until
then the city stays in the last one, yours to move in, and the new
style's swatch uncovers itself, on its card and at the top of the scene
(*Papier wird gezeichnet*, "Papier is being drawn"). The browser
remembers the last style for your next visit:

| Style | What it looks like |
|---|---|
| *Pastell* | the default: a clay model on paper, soft light, no outlines |
| *Comic* | pop art as if printed: a few loud colours (paper white, red, yellow, blue, green, black) without gradients, bold even black outlines; whatever lies in shade gets a dot screen that sits on the surfaces and does not crawl in flight; red roofs red, others slate blue, the Elbe blue, meadows and trees green (an autumn tree yellow, a bare or blossoming one white); the trees become round cartoon clouds of three balls, printed flat; the sky one blue, dotted lighter towards the horizon; at night (once the lamps come on) a navy city with yellow pools of lamplight and windows |
| *Film noir* | black and white with a hard curve, a smoky distance, a sky that darkens towards the top, running film grain and a dark frame edge; a soft light cone under every street lamp — only hinted at by day, full at dusk; as it gets dark the camera opens up instead of letting everything go black |
| *Sin City* | hard black-and-white areas: white where the sun reaches, black in shade, so cast shadows fall as sharp black shapes; crowns and the Elbe deep black, the distance dissolving into white haze; rain falls in front of the scene; only the red tiled roofs keep their colour. Sin City always draws in the same hard afternoon light (15 September, 16:30): the date and time rest while it is on |
| *Papier* | the city as a white paper model: every surface a slightly broken white, real sunlight and real (blue-grey) shadows, fine drawn graphite outlines; the trees become folded card polyhedra; road markings and sports lines stay as a faint grey, water as a cooler, deeper paper; lights and mist sheets drop out. At night the model stands on dark blue card: its windows glow warm through the card, lamplight lies warm on streets and walls, drawn with a white pencil |
| *Strich* ("line") | a line drawing as on a plan: the white model with every edge in one even line, in the distance too; the shade hatched as with a technical pen, the ground in plan colours (pale green, pale blue water, near-white streets), the trees as folded card that holds still in the wind, so the hatch on it does not crawl. At night an etching: the dark hatched (crossed on walls and roofs), the sky ruled with level lines, only what lamps and windows light left white under a yellow wash |
| *Schwarzplan* ("figure-ground plan") | the buildings black, everything else white, the street-tree register's trees as crown circles with a stem dot (measured, so only those) — no shadows, only a fine white line where one building stands in front of another; made for the *Lageplan*, usable everywhere. It knows no time of day: the date and time rest while it is on |

In the graphic styles *Comic*, *Sin City*, *Strich* and *Schwarzplan* the
depth of field rests (a blurred background under crisp lines reads as a
mistake).

The look itself is fixed: the tuned look, the same for every visitor and
in every snapshot — changing it is a change to the code, not a setting.
These are the terms it draws, under the German names the code and the
knowledge base use for them:

| Group | Term | What it draws |
|---|---|---|
| Atmosphäre | *Talnebel* | extra haze pooling in the low ground along the river; reads the real terrain height and sets in some way off, so what stands right in front of you stays clear |
| | *Tiefenfärbung* | warm near, cool far: a depth-based colour grade |
| | *Laterne* | after dark you carry a small warm light on foot that brightens the ground, benches and house fronts a few metres around you; on a computer it casts shadows, on a phone it does not; from the air and in Modell it goes out |
| Gebäude | *Boden-Verlauf* | darkening of walls towards the ground |
| | *Höhenlinien* | faint storey bands, spaced from the measured height |
| | *Streiflicht* | rim light on walls seen at a grazing angle, a quarter of it on faces turned from the sun |
| | *Farbvariation* | per-building wall tint from function and height |
| | *Dachfarbe* | how strongly the real (or synthesised) roof colour shows |
| | *Dachsättigung* | lifts the saturation of the aerial-photo roof colours without shifting their hue; 0 = raw photo |
| | *Traufkante* | a soft line where wall meets roof |
| | *Gliederung* | what a house shows at eye level, painted: a darker shop zone where a shop is mapped. The plinth, the ledge over the ground floor and the eave cornice are modelled, run on from house to house and are always there |
| | *Fenster* | rows of windows on every house, drawn into the wall: an opening you look into, its reveals in the wall's plaster, its back darker and cooler, a slim sill with its shadow, its back mirroring a little sky at a grazing view — no panes, no mullions. Spacing and size where street photos measured the house (Dresden), else the nearest measured house's of the same kind, else its type's; one row per storey, the windows as tall as the storey allows, the ground floor's above the plinth, the top floor's under the eave cornice; a town house's ground floor a little raised, its windows with a surround. None on party walls, beside doors, over shop fronts, on churches, palaces and halls. From a distance they fade into the facade's tone |
| | *Fassadenbild* | what street photos (Mapillary) say about a facade, abstracted: a fine relief where it is busy, a ledge at every storey of a busy period front, a slightly darker or lighter tone, a shop plinth where a shop sign hangs; where panoramas show the front (every city but Unna, which has none) |
| | *Abendlicht* | after dark: a quarter of the windows glow warm, shops and public buildings are lit by cones of light at the foot of their facades, some of the landmarks by uneven floodlights up to the eave — the walls themselves never glow |
| | *Materialstreuung* | matte-to-silky variation between buildings |
| Vegetation | *Bodendetail* | kerbs, lawn edges, parking bays, road markings (crossings, stop, cycle and centre lines), the gardens of allotment colonies and the paving underfoot (asphalt, slabs, cobbles from OpenStreetMap), the mown stripes and grain of sports grounds, visible up close |
| | *Stadtgrün* | paints green courtyards, front gardens and parks inside built-up areas, and the railway's green embankments, like meadow, from the infrared aerial photo |
| | *Wiesenfärbung* | tints meadows lush-to-dry from the infrared aerial photo |
| Rendering | *Kontaktschatten* | ambient-occlusion contact shadows in corners and under eaves |
| | *Himmelslicht* | narrow courtyards and street canyons get less skylight than open meadows — precomputed from the terrain and the building model |
| | *Ferne Schatten* | shadows beyond the ordinary shadow range: the long shadows of distant buildings and slopes at a low sun, and in the distance the shadows of the buildings next door too |
| | *Spiegelung* | the sky mirrored in glass facades, gilding and water; the sky only, not the buildings across the street |
| | *Papierkorn* | the paper grain over the whole image (running film grain in *Film noir* and *Sin City*) |
| | *Tuschelinien* | how strong the outlines are in *Comic*, *Film noir*, *Sin City*, *Papier* and *Strich* |

Three more effects belong to the fixed look. The mist over the river drifts
over the water from about 120 m ahead, denser only far off. The photographic
depth of field blurs what lies behind the focus and what stands before it (a
tree at the edge of the view, a lamp close by, the street at your feet), as
a real lens does, and the focus is always what lies at the centre of the
view, a tree as much as a facade. It blurs as much as a real camera with
this view's angle and the opening of a 50 mm lens at f/1.8 would: focused on
a facade down the street, the city behind it stays all but sharp while a
tree a few steps away goes soft; focused on a lamp post close by, the
background goes soft. When nothing lies at the centre (the sky), the lens
focuses far. While the camera moves, the blur is switched off (the eye
cannot resolve it in motion); when you stop, it grows back in over most of a
second, as a lens pulls focus. Phones draw without it: the blur needs more
graphics memory than a phone can spare for a hint a small screen barely
shows. And while you walk, turn or fly in the pastel look, the picture is
smeared slightly along the camera's movement, as a camera with a short
exposure would show it; on phones too, at no extra memory. The other picture
styles and Modell keep their sharp lines.

### Mehr ("More")

- **Mitnehmen** ("take along") — *Bild speichern* saves the view as a PNG
  with its sources (see [Modell](#modell-the-city-as-a-planner-draws-it));
  *Link zu dieser Ansicht kopieren* copies a link to this page that opens
  at the same view (the snapshot rides in the address's query, `?snap=`, so
  the host's request log records it whenever the link is opened; crash
  reports leave it out); it carries the camera's place, after *Standort* or
  *Live* your own.
- **Eigener Entwurf** ("your own design") — loads a design of your own into the city: a
  glTF file (`.glb`, or a `.gltf` picked together with its `.bin` and
  textures) as SketchUp, Rhino, Revit, Archicad, Vectorworks or Blender
  export it, an IFC model (`.ifc`), an OBJ (`.obj`, with its `.mtl` and
  textures picked together; read as metres with Y up) or a Rhino file
  (`.3dm`, saved with its render meshes); dropping it on the panel works
  too. A Rhino file whose earth anchor is set stands at its place (on the
  ground, where the anchor gives no height or Rhino's default 0).
  Landscape plans load the same way: an ASCII DXF, a Shapefile (pick the
  `.shp` with its `.dbf`, `.prj` and `.cpg`), a GeoPackage (`.gpkg`) or
  LandXML (`.xml`). Their hatches and areas become lawn, beds, paving,
  paths, water, sand or gravel by their layer's or attributes' names
  (German or English, e.g. "Rasen", "Pflaster", "Staudenbeet"; an
  attribute such as *Nutzung*, *Art* or *Belag* first, a name or address
  last, so a "Kamenzer Straße" park stays lawn), drawn in
  the city's colours on the ground; tree symbols become trees of the
  drawn crown size, a TIN a planned ground. A layer whose name says
  nothing stays grey, and the panel names it. A plan in UTM coordinates
  lies at its place on the ground already loaded there.
  An IFC that carries its place (`IfcMapConversion` in ETRS89/UTM) stands
  there by itself; one with only the site's latitude and longitude stands
  roughly there, and the panel asks you to check it. A design whose file
  puts it more than 2 km beyond the city's tiles, or in another place's
  coordinates, is set down in front of you, and the panel says why. The file is read in your
  browser only and uploaded nowhere. Where it carries the Land's
  coordinates (UTM, with or without the zone in front), the design stands
  at its place straight away, at its NHN heights where they agree with the
  ground; otherwise it is set on the ground in front of you — at its
  origin (±0) where it has a basement below that. *Hierher
  holen* (bring here), *Aufs Gelände* (onto the ground), *Ost*, *Nord*,
  *Höhe* and *Drehung* (east, north, height, turn) move, set and turn it;
  *Maßstab* (scale) reads the file in another unit (m, cm, mm, inch,
  foot) and times a factor — for an OBJ, which has no unit, or a model at
  1:100; a design under 4 m or over 3 km gets the panel's suggestion
  (landscape plans have none: their coordinates say it).
  *Lage sichern* saves the placement, with its scale, as a small file (`….lage.json`) to
  load with the design next time. Buildings whose footprint the design
  covers for more than half step aside (*Bestand im Umriss ausblenden*);
  flat plates at the design's lowest point do not count. The design has
  the file's own colours (*Farben der Datei*) where it brings any, else it
  is model-maker's white; it casts shadows, you cannot walk through it, and Modell and the shading
  study show it. On a phone it may have at most 250,000 triangles and
  40 MB (3 million and 400 MB on a computer); textures that do not fit
  are left out. With the buildings, the trees, hedges, lamps and street
  furniture in the design's plan (its ground plate included) go too, and
  the ground, walls, kerbs, stairs, tracks, platforms and water there lie
  under its floor (a line on a bridge above it stays). A click on the
  design asks it like a building: the card names the part — an IFC
  element with its type and GlobalId, a plan's surface by its class, a
  glTF's or OBJ's object by its name —, its size, how high the asked
  point stands over the ground or the water, and where the design
  stands. A glTF that brings a brief of its own (*Steckbrief*: its
  scene's name, its `extras` and its top node's, its copyright) shows it
  under the file's name, and the card names the title; what has an
  order goes there as a list, not as pairs (JSON keeps no order of
  keys). Several `.glb`,
  `.ifc` or `.3dm` files picked at once become *Varianten* (variants) for
  one plot, each with its placement (a `….lage.json` of the same name
  goes with its variant; one whose file names no place stands where the
  one before it stood). As soon as a design is loaded, the designs' bar
  stands over the picture: *Heute* (today) shows the city without one,
  *A*, *B*, … each design, one press apart (`,` and `.` at a keyboard);
  the plane flies there, the sliders open this panel. *Vergleichen*
  (compare; *Steckbrief* with a single design) sets all of them side by
  side in a table, and a press on a column's head puts that design in the
  city. *Sichtachsen von hier* (sight lines from here) keeps up with you
  as you move: for the landmarks in reach, from what height over their
  foot they are seen today — past the buildings near the camera and the
  ground; buildings farther off and trees are not counted — and how many
  metres of that each design hides. A phone keeps only one design ready
  and works the lines out only while the table is open; *Für alle
  rechnen* (for all) goes through the designs once there. That too
  happens in your browser alone. *Entwurf befragen* (ask about the
  design, the sparkles in the bar) has the likely questions for [*Frag die
  Stadt*](#asking-about-a-design) ready; a part's card offers its own
  ("Wie fügt sich das in die Umgebung ein?", how does it fit in).
- **Werkzeuge** ("tools") — *Gebäude abreißen* demolishes the building at
  the centre of the picture (`R` the one under the pointer), on any tile in
  view; it is not undoable. *Immersiver Modus* locks the mouse pointer for a
  first-person feel; `Esc` leaves it.
- **Steuerung** ("controls") — the full controls table, folded until you
  open it (the line over the scene shows the first few).
- **Snapshot** (folded) — *Kopieren* copies your exact position, the date and time,
  the picture style, *Nebel* and the data layers as a
  small JSON text; paste such a text into the box and press *Anwenden* to
  restore it. This is how a
  specific view is shared or reproduced for a screenshot. A snapshot from
  before the look was fixed still loads; the
  sliders it names are ignored. A malformed snapshot is rejected with a
  message instead of breaking the scene.
- **Qualität und Statistik** ("quality and statistics", folded) — the step the viewer draws at on your device
  (*Volle Qualität*, full quality, or *Sparstufe* 1 to 3, a lighter step;
  see [When it crashes](#when-it-crashes)), what it means here
  (resolution, shadow map, memory for the tiles) and when it falls by
  itself. *Volle Qualität* resets it and reloads the city with every
  detail, where you stand; if the graphics fail again after that, the
  viewer goes on a step lighter again.
  Below, the number of buildings and terrain points currently in
  view, estimated graphics memory and the frame rate.

The footer has two rows. The first names OpenStreetMap and the Land's
survey office (in Dresden the Saxon one); a click on it folds out every
data source with its licence — the official datasets, the OpenStreetMap
contributors for, among others, lamps, walls and fences, platforms,
bridge structures, shops and listed buildings (and the land cover where
the Land publishes no Basis-DLM) and the other registers. The second
leads to *Impressum*, *Datenschutz* (privacy) and *Wissen*, each in a new
tab, and to *Unterstützen* (support), the project's Ko-fi page; it is a
plain link that loads nothing from Ko-fi until it is clicked.

## Tips

- Judge the picture from **oblique angles**, not straight down; that is
  also how the maintainers check it.
- Golden hour (sun a few degrees above the horizon) and blue hour (a few
  degrees below) give the richest colours; try 07:00 or 20:00 in summer.
- On a laptop without a discrete graphics card, a smaller browser window
  gives a higher frame rate: the scene's cost grows with the pixels it
  draws.
- `?scene=lite` after the city's address (`/dresden?scene=lite`) streams
  only the start tile, with coarse shadows. It exists for automated tests
  and is not how the scene is meant to look.

## When it crashes

A phone can end the page when the city takes more memory than it allows;
the page then simply disappears or reloads. On the next visit a card says
the last session ended unexpectedly and shows its record: what had loaded,
the frame rate and the memory in its last seconds.

If the graphics fail — a phone takes the graphics memory away from the
browser —, the viewer rebuilds itself where you stood, **a step
lighter**: a slightly softer image, coarser ground in the distance, fewer
parts of the city kept in memory, and from the second step without the
picture style or *Modell* you were in. It remembers this for your device
(a crash that ended the last visit counts too) and returns to full detail
by itself after a few days, one step every three days. If the graphics
fail again at the lightest step, a card says *Die Grafik ist
ausgefallen* ("the graphics failed") and offers *Leichter weiter* ("go on
lighter": a step lighter, back where you stood) and *Neu laden*
("reload"). Which step is in force is shown under *Erkunden*,
*Mehr › Qualität und Statistik*, which also goes straight back to full detail. A
phone may also take the graphics away from a page that sat
in the background for a while; then the viewer simply reloads at the same
step.

**When the connection drops**, the viewer keeps trying by itself: parts
of the city that could not load are missing or only coarse for the
moment, a short note at the top says *Keine Verbindung zum Server — ein
Teil der Stadt fehlt, neuer Versuch folgt.* ("no connection to the
server — part of the city is missing, trying again"), and the gaps close
once the connection is back. A start without a connection keeps
waiting while your device is offline; if the server still does not
answer once it is online again, the viewer says after a while (20
seconds to a minute) *Keine Verbindung zum Server* and offers *Erneut
versuchen* ("try again").

Where this site is set up for it, that record also goes out on its own, to
an error tracker (Sentry), together with errors the viewer runs into and,
for every visit, a few numbers about how it ran: how long until the first
picture and until everything had loaded, the frame rate, the most memory
used, and whether it ended normally or in a crash. That is how the slow and the crashing phones become visible. A
report holds the browser and device type, the screen size, which city
(without the rest of the address), the step the viewer runs at on your
device and these numbers — never your location
or where in the city you were, no name, no IP address and no cookie. If
your browser sends *Global Privacy Control*, nothing is sent, and the
switch on the privacy page (*Datenschutz*, linked at the
foot of every page and of *Erkunden*) turns the reports off for your
browser at once. That page also says who runs the site, where the reports
are kept and for how long. Without the tracker set up, the card offers the
record to copy instead.
