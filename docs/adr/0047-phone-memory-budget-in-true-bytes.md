# ADR 0047: Every device gets a budget in true bytes, a phone's memory never grows, and a device that lost its GPU gets a lighter page

- **Status:** accepted
- **Date:** 2026-10

## Context

The viewer must work on phones. An iPhone's tab dies past a few hundred
megabytes, and Safari says nothing about the device's memory. Before this
decision the phone's numbers did not add up: about 100 MiB of post targets
and shadow map nobody counted, a tile cache whose bound sat above every
loss, a sun camera that refined every tile it touched, CPU copies kept
after upload. A lost GPU reloaded the page into the very budget that had
just failed, in a loop, until a frozen canvas.

## Decision

1. **A phone's memory must not grow with a change.** A change that adds
   bytes on a phone pays for them elsewhere, measured.
2. **A budget per device tier and safety level**, in one table
   (`scene-profile.ts`): pixel ratio, shadow map, tile cache, post profile.
   A phone builds no depth of field and antialiases with FXAA; every tier
   uses one-byte targets where a channel suffices. The camera's motion
   blur holds no target: it draws in place of the FXAA on a phone and
   into the lens blur's idle copy on a desktop.
3. **Fixed costs are counted**, and a phone's tile cache is derived from
   the memory governor's soft line minus them. On every tier the cache
   rests at its lower bound, and a tile let go is built anew when a view
   comes back to it. A desktop's is 600 MB: a second or two on the way
   back buys some 0.6 GB of the page's and the GPU's memory.
4. **Fewer bytes a tile:** buffers the site shares are one copy; CPU copies
   go once a compile has uploaded them, except what is read on the CPU
   later; the shadow camera streams at a low resolution of its own; a
   phone paces its downloads and decodes rasters one at a time.
5. **A safety level 0–3 per device**, in local storage (`gpu-safety`). A
   GPU lost in use, a crashed previous page or a memory emergency raises it
   by one, once per incident; time lowers it by one every three days. Each
   level is a lighter budget, applied at boot.
6. **Recovery is bounded by levels:** one reload per level, the old
   renderer and device released first, back at the player's pose. A GPU
   reclaimed in the background, or a frame that threw on a working GPU,
   reloads at the same level. Past the last level the failure card offers
   *Leichter weiter* and *Neu laden*.
7. **The level is visible:** *Qualität* in the sidebar shows it and resets
   it to full detail through a reload after the whole app is torn down.

## Consequences

- What a tile adds beyond its glTF reaches the cache's weighing (the
  renderer's `resourceTracker`, `bytesBeyondGltf`).
- An attribute read on the CPU after the dressing stays off the drop lists;
  a buffer the site shares is detached before its geometry is disposed.
- A device that crashed once runs plainer for days, and says so.
- Granted exceptions (Manuel): the dormers' and chimneys' shadow-only
  undersides (2026-11-03, +0.46 % a building tile); the window niches
  near the eye (2026-11-07: 16 bytes a window, ≈ 2.3 MB the densest
  tile, weighed in its tile, so the cache holds less beside it; 2026-11-08
  out to 250 m: a phone's set of 16 384, ≈ 1.25 MB on the GPU).

## Alternatives

- **Governing on the page's own footprint:** Safari exposes nothing to
  read.
- **Caps in time on recovery reloads:** bound the loop's length, not its
  load.
- **Session-only safety state:** lost on Safari's kill-and-reopen and on
  the next visit, where the device runs out again.
- **Stepping the budget down inside a page:** rebuilds on a device already
  short of memory; a level is a new page.
- **Counting background reclaims as losses:** every phone left in a pocket
  would end up plain.
- **Another lower bound for a desktop's cache:** at 900 MB half the
  saving for a start view that is back at once and no far trees missing
  after a turn on the spot, at 400 MB little more saved than at 600 —
  what a view uses stays in any case.
- **Dropping every CPU copy:** collision, picking and the height samplers
  read them.
- **Motion blur from a velocity buffer or a frame history (TAA):** a
  screen-sized target, and a velocity output costs the clay inter-stage
  variables it does not have; the camera's own motion, rebuilt from depth,
  needs three matrices.
