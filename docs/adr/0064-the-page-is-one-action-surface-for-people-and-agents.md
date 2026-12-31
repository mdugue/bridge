# ADR 0064: The page is one action surface, for people and for agents

- **Status:** accepted
- **Date:** 2026-12

## Context

*Frag die Stadt* (ADR 0056) changed the view through four tools of its
own — the time, the style, a layer, where am I — each a second way to do
what the HUD's controls already do, each with its own schema, its own
check on the server and its own effect in the card. The HUD is built on
UI SDK (ADR 0063), whose agent bridge (`createAgent`) lists every part on
the page with its name, state and actions and runs steps on them as the
agent, through the same change callbacks a person's click takes. On a
phone the sidebar is a closed drawer, and a closed drawer's parts are not
on the page.

## Decision

- **One way to change the view.** The model's `bediene` takes bridge
  steps (`{ref, action, args}`); `setze_zeit`, `setze_stil`,
  `datenschicht` and `wo_bin_ich` are gone. The card runs the steps
  through the page's one bridge (`app/_components/agent-bridge.ts`), so
  every change reaches the page as the agent's (`details.source`).
- **The Stadtansicht.** One unseen primitive
  (`app/_components/city-view.tsx`) holds what the scene shows — time,
  style, layers, way of seeing, and the places the last answer named —
  with the actions `setTime`, `setStyle`, `setLayer`, `setLayers`,
  `setMode`, `select`, `show`. It is mounted with the scene, so a step
  finds it on every screen, drawer open or not. Its words are read by one
  module (`lib/city/city-view-model.ts`) on both sides.
- **The closed panel.** *Erkunden* starts closed (ADR 0071), and what a
  person cannot reach the bridge leaves out. The chat names its steps in
  one go, with no second look after opening the panel, so on a computer
  its snapshot and its steps reach into the closed panel, unseen
  (`reachPanel`); a phone's closed drawer is not on the page. The
  browser's own agent opens it, as a person does.
- **The server stays quick.** With each question the card sends what the
  bridge sees (`bedienung`: the controls outside the card, and what the
  visitor changed since the last question). The server checks `bediene`
  against it (`lib/city/ask-surface.ts`) and answers at once; the model
  never waits on the browser. Each question's summary stands under it,
  and the card sends every question's back with each request, as it does
  the briefings, so an earlier question reads as it first did and the
  prompt cache holds. A step the bridge refuses anyway, and a change the
  browser's own agent made, are told with the next question.
- **Back to the visitor's view.** The card records what the agent changed
  since the question (`createHistory`); *Zurück zu meiner Ansicht* undoes
  it through the same setters, and a trial (`vorschau`) offers
  *Übernehmen* or *Zurück*. A flight is not undone. The history knows one
  agent: a browser agent's change in the same while is undone with it.
- **What an agent must not do.** A step on a part marked
  `data-agent-confirm` is refused (the snapshot section, which copies a
  link with the camera's place); a visitor's design is
  `data-agent-hidden` (ADR 0054).
- **One input.** A palette (`city-palette.tsx`, ⌘K / Strg+K)
  lists the landmarks, the Stadtansicht's settings,
  and *Frag die Stadt* with what was typed. Its places come from a
  key-free read route, `GET /api/wissen` (`lib/city/wissen-read.ts`),
  which keeps and logs nothing.
- **WebMCP where offered.** Where the browser has `document.modelContext`
  the page registers the bridge's tools and two Stadtwissen lookups for
  the browser's own agent; elsewhere nothing is registered.
- **Cost.** The bridge, its history and the Stadtansicht load with the
  chat or in a WebMCP browser, the palette when first opened, never with
  the first frame; once there they stay.

## Alternatives

- **Keep the four tools.** Each new control would need a tool, a check
  and an effect of its own, and a phone's closed drawer would still hide
  nothing from them — but nothing they do would be the HUD's own change.
- **The bridge's own `act` as a browser tool.** Every step would cost a
  round trip through the browser and another model turn; `bediene` is
  answered on the server at once.
- **Stand-ins for the scene's objects** (spatial keys, lasso, typeahead
  over the canvas) are their own work: ADR 0065, where the scene places
  them (`lib/city/stand-ins.ts`).
