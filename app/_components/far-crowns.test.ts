import { expect, test } from "bun:test";
import { Group, Object3D } from "three/webgpu";
import type { CrownTier } from "@/lib/city/vegetation-lod";
import { showFarCrowns } from "./far-crowns";
import type { VegetationControl } from "./vegetation-layer";

const chunk = (cell: string, tier: CrownTier) => {
  const far = new Object3D();
  far.visible = tier === "far";
  return { cell, tier, far };
};

const coarseSet = (cell: string) => {
  const set = new Object3D();
  set.userData.cell = cell;
  return set;
};

test("a cell past its trees' far tier wears the coarse level's crowns", () => {
  const near = chunk("near", "mid");
  // one cell of two forms, one of them still at its mid tier
  const mixed = [chunk("mixed", "far"), chunk("mixed", "mid")];
  const far = chunk("far", "far");
  // a cell the coarse level has no tree in
  const lone = chunk("lone", "far");
  // reason: the pass reads the chunks' cell, tier and far set only
  const fine = {
    chunks: [near, ...mixed, far, lone],
  } as unknown as VegetationControl;
  const sets = ["near", "mixed", "far"].map(coarseSet);
  // a picture style's crowns hang beside them, hidden (style-dressing.ts)
  const styled = new Object3D();
  styled.visible = false;
  const coarse = new Group().add(...sets, styled);
  const seen = () => ({
    coarse: sets.filter((s) => s.visible).map((s) => s.userData.cell as string),
    fine: fine.chunks.filter((c) => c.far.visible).map((c) => c.cell),
  });

  // no trees of its own on the fine level: all of the coarse one's
  expect(showFarCrowns([{ coarse }], true)).toBe(false);
  expect(styled.visible).toBe(false);
  expect(seen().coarse).toEqual(["near", "mixed", "far"]);

  expect(showFarCrowns([{ coarse, fine }], true)).toBe(true);
  expect(seen()).toEqual({ coarse: ["far"], fine: ["mixed", "lone"] });
  expect(showFarCrowns([{ coarse, fine }], true)).toBe(false);

  // Modell: every tree of the fine level
  expect(showFarCrowns([{ coarse, fine }], false)).toBe(true);
  expect(seen()).toEqual({ coarse: [], fine: ["mixed", "far", "lone"] });
  expect(styled.visible).toBe(false);
});
