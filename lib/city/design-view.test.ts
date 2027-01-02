import { expect, test } from "bun:test";
import { designOverlook } from "./design-view";

const wide = (headingDeg: number) => ({ aspect: 1.6, headingDeg });
const place = { east: 1000, north: 2000, base: 110, rotation: 0 };

test("a long design is looked at across, from the side one looks from", () => {
  // a bridge running north: seen from the west, looking east, or back
  const east = designOverlook(place, [30, 600, 10], wide(60));
  expect(east).toMatchObject({ headingDeg: 90, mode: "fly" });
  expect(east.epsg.x).toBeLessThan(900);
  expect(east.epsg.y).toBe(2000);
  expect(designOverlook(place, [30, 600, 10], wide(200)).headingDeg).toBe(270);
  // running east, turned by 20°
  const turned = { ...place, rotation: 20 };
  expect(designOverlook(turned, [600, 30, 10], wide(350)).headingDeg).toBe(20);
});

test("a small one from near, a huge one from no higher than the twin shows", () => {
  const [small, large, huge] = [8, 400, 9000].map(
    (extent) => designOverlook(place, [extent, 5, 5], wide(0)).aboveGround
  );
  expect(small).toBe(35);
  expect(large).toBeCloseTo(112, 0);
  expect(huge).toBe(260);
});

test("in an upright picture it lies nearly along the view, whole in it", () => {
  const phone = { aspect: 0.46, headingDeg: 0 };
  const view = designOverlook(place, [390, 30, 10], phone);
  expect(view.headingDeg).toBe(75);
  const back = Math.hypot(view.epsg.x - 1000, view.epsg.y - 2000);
  // its near end is in the picture's lower half, not under the camera
  const near = Math.atan(view.aboveGround / (back - 188)) * (180 / Math.PI);
  expect(near).toBeLessThan(26 + 30);
});

test("a tower is seen to its top", () => {
  for (const aspect of [1.78, 0.46]) {
    const view = designOverlook(place, [30, 30, 100], {
      aspect,
      headingDeg: 0,
    });
    const back = Math.hypot(view.epsg.x - 1000, view.epsg.y - 2000);
    const up = (h: number, from: number) =>
      Math.atan((h - view.aboveGround) / from) * (180 / Math.PI);
    // within half the picture's height of where the view looks
    expect(up(100, back - 21)).toBeLessThan(-26 + 30);
    expect(up(0, back - 21)).toBeGreaterThan(-26 - 30);
  }
});
