import { expect, test } from "bun:test";
import { createGoalRing } from "./goal-ring";

test("the ring lies on the ground, and again once its terrain has landed", () => {
  let ground = 100;
  const ring = createGoalRing(() => ground);
  const eye = { x: 0, y: 150, z: 0 };
  const goal = { x: 200, y: 100, z: 0 };
  const lowest = () => {
    const at = ring.mesh.geometry.getAttribute("position");
    return Math.min(...Array.from({ length: at.count }, (_, i) => at.getY(i)));
  };
  ring.update(goal, eye, 0.1);
  expect(ring.mesh.visible).toBe(true);
  expect(lowest() - ground).toBeGreaterThan(0);
  expect(lowest() - ground).toBeLessThan(3);
  ground = 112;
  ring.update(goal, { x: 100, y: 130, z: 0 }, 0.1);
  expect(lowest() - ground).toBeGreaterThan(0);
  expect(lowest() - ground).toBeLessThan(3);
  ring.dispose();
});
