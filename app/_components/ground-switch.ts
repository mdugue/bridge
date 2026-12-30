/**
 * How near the eye the fine ground takes over from the coarse one.
 *
 * A fine level is the ground's TIN with its kerbs, the class raster at
 * 0.5 m and its paving, edges and markings, and the tile's whole dressing:
 * some 2.5 MB on the line and most of the work of a load. The tileset names
 * the error that brings it in within ≈ 2.6 km (`COARSE_TERRAIN_ERROR`),
 * five tiles at the start; from there it is a few pixels of detail. On foot
 * and in the air it now comes within ≈ 800 m, where its close-range rasters
 * begin to show (lib/city/ground-reach.ts). Modell keeps the tileset's own:
 * its sheets draw every tree up to 2.5 m a pixel, whatever the distance.
 */
import type { TilesRenderer } from "3d-tiles-renderer/three";
import { COARSE_TERRAIN_ERROR } from "@/lib/city/tileset";

/** The coarse ground's error (m) for a perspective view: 0.75 m a pixel at
 *  the stream's 16 px target. */
export const WALK_TERRAIN_ERROR = 12;

/** A tile of the tileset, as far as this reads it. */
interface GroundNode {
  children?: GroundNode[];
  geometricError?: number;
}

/** The coarse grounds of a tileset: the nodes with the error above. */
export function coarseGrounds(node: GroundNode): GroundNode[] {
  return [
    ...(node.geometricError === COARSE_TERRAIN_ERROR ? [node] : []),
    ...(node.children ?? []).flatMap(coarseGrounds),
  ];
}

/** Follows the camera's kind, from the moment the tileset is in. */
export function bindGroundSwitch(tiles: TilesRenderer): {
  setParallel: (parallel: boolean) => void;
} {
  let grounds: GroundNode[] = [];
  let error = WALK_TERRAIN_ERROR;
  const apply = () => {
    for (const ground of grounds) {
      ground.geometricError = error;
    }
  };
  tiles.addEventListener("load-root-tileset", () => {
    grounds = tiles.root ? coarseGrounds(tiles.root) : [];
    apply();
  });
  return {
    setParallel: (parallel) => {
      error = parallel ? COARSE_TERRAIN_ERROR : WALK_TERRAIN_ERROR;
      apply();
    },
  };
}
