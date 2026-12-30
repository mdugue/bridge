/**
 * Far off, a fine level's trees are its coarse level's.
 *
 * A tile changes between its two terrain levels at once, 2 km wide, and
 * with them every tree of it: from all of them to the third the coarse
 * level draws, wider. Since the switch came in to ≈ 800 m (ground-switch.ts)
 * a flight sees that. So a 250 m cell whose crowns are all at their far tier
 * (past 650 m, lib/city/vegetation-lod.ts) already wears the coarse level's
 * crowns there: a tile's switch finds its cells changed, one by one as the
 * eye came near. The coarse level stays loaded under the fine one and its
 * crowns hang beside it (tile-stream.ts `standInCrowns`), so this holds
 * nothing more. Modell's sheets draw every tree: there each level keeps its
 * own.
 */
import type { Object3D } from "three/webgpu";
import type { VegetationControl } from "./vegetation-layer";

/** One tile's crowns at both levels. */
export interface CrownLevels {
  /** the coarse level's group, a set per cell and form (`userData.cell`) */
  coarse: Object3D;
  /** the fine level's own trees, while that level shows with them */
  fine?: VegetationControl;
}

/** The coarse sets' cells. */
function cellsOf(coarse: Object3D): Set<string> {
  return new Set(
    coarse.children.map(({ userData }) => userData.cell as string)
  );
}

/**
 * Shows each cell's trees from one level, after the crown tiers were picked.
 * `share` false: each level its own (Modell). True when a set changed.
 */
export function showFarCrowns(
  levels: Iterable<CrownLevels>,
  share: boolean
): boolean {
  let changed = false;
  const show = (set: Object3D, on: boolean) => {
    changed ||= set.visible !== on;
    set.visible = on;
  };
  for (const { coarse, fine } of levels) {
    if (!fine) {
      // the coarse level shows, or stands in on a bare fine one
      for (const set of coarse.children) {
        show(set, true);
      }
      continue;
    }
    const items = [...fine.chunks, ...(fine.cells ?? [])];
    // the cells the coarse level draws: those it has trees in...
    const drawn = share ? cellsOf(coarse) : new Set<string>();
    for (const item of items) {
      // ...with nothing of the fine level's nearer than its far tier
      if (item.tier !== "far") {
        drawn.delete(item.cell);
      }
    }
    for (const item of items) {
      if (item.tier === "far") {
        show("far" in item ? item.far : item.cheap, !drawn.has(item.cell));
      }
    }
    for (const set of coarse.children) {
      show(set, drawn.has(set.userData.cell as string));
    }
  }
  return changed;
}
