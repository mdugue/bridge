import { expect, test } from "bun:test";
import type { TilesRenderer } from "3d-tiles-renderer/three";
import { WALK_TERRAIN_ERROR } from "@/lib/city/ground-reach";
import { COARSE_TERRAIN_ERROR, FAR_CITY_ERROR } from "@/lib/city/tileset";
import { bindGroundSwitch } from "./ground-switch";

test("the ground refines nearer in a walk than in Modell, the buildings alike", () => {
  const ground = { geometricError: COARSE_TERRAIN_ERROR, children: [] };
  const city = { geometricError: FAR_CITY_ERROR, children: [] };
  const root = {
    geometricError: 1e5,
    children: [{ children: [city, ground] }],
  };
  const listeners: (() => void)[] = [];
  const tiles = {
    root: null as unknown,
    addEventListener: (_: string, run: () => void) => {
      listeners.push(run);
    },
  };
  // reason: a stand-in for the renderer's two members this reads
  const ways = bindGroundSwitch(tiles as unknown as TilesRenderer);
  tiles.root = root;
  for (const landed of listeners) {
    landed();
  }
  expect(ground.geometricError).toBe(WALK_TERRAIN_ERROR);
  ways.setParallel(true);
  expect(ground.geometricError).toBe(COARSE_TERRAIN_ERROR);
  ways.setParallel(false);
  expect(ground.geometricError).toBe(WALK_TERRAIN_ERROR);
  expect(city.geometricError).toBe(FAR_CITY_ERROR);
});
