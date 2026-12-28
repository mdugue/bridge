# ADR 0063: The HUD's parts are ours, built on UI SDK's behaviours

- **Status:** accepted
- **Date:** 2026-12

## Context

The HUD's parts came from shadcn's registry: files `shadcn add` wrote
over Base UI, excluded from lint and never edited by hand, with a CLI, an
MCP server and a skill to keep them. A fix to one of them had to live
beside it (the sheet's blur in `globals.css`, the phone card's own drag
code), and files nobody imported stayed because the CLI had no `remove`.
Vercel's UI SDK (`@ui-sdk/core`, `@ui-sdk/react`) ships the behaviours
alone — focus, keys, the top layer, drag and snap points, forms — with
no styles and no generated files, and its docs travel in the package.

## Decision

- `components/ui/` is our code: each part wraps a UI SDK part, adds the
  HUD's classes and is linted, formatted and reviewed like the rest. A
  part nobody imports is deleted.
- Behaviour comes from UI SDK only. No second behaviour library (Base
  UI, Radix, react-day-picker, vaul) and no registry CLI come back.
- State is styled from UI SDK's data attributes (`data-open`,
  `data-selected`, `data-starting-style` …); enter and exit are CSS
  transitions (`components/ui/motion.ts`), not an animation package.
- A popup lives in the browser's top layer: no portal, no z-index. What
  covers the scene says so itself (`data-scene-cover`), which is what
  the frame pace reads (ADR 0061).
- The phone's sheets (the sidebar, the inquiry card) are UI SDK drawers
  with snap points, not drag code of ours.
- Agents read the package's own docs (`node_modules/@ui-sdk/react/docs/`)
  through the `ui-sdk` skill; there is no MCP server for the HUD's parts.
- UI SDK is a beta: both packages are pinned exactly and bumped together,
  and a bump runs the e2e suite.

## Alternatives

- **Stay on shadcn over Base UI.** Works, but keeps generated files we
  may not edit and three tools to maintain them.
- **UI SDK's own registry styles.** There is none to take: the SDK is
  headless by design, and the HUD's look is ours anyway (ADR 0010).
