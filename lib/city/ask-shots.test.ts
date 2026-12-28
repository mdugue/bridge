// ask-shots: which picture `zeige` takes, and how the framing takes it.
import { expect, test } from "bun:test";
import { shotOf, shotToTake } from "./ask-shots";
import { frameTargets } from "./ask-view";
import { layerKeyOf, layersSwitchedOn } from "./layer-stages";

test("no shot marks what is in the picture, else the overview", () => {
  expect(shotToTake(null, true)).toBe("markieren");
  expect(shotToTake(null, false)).toBe("ueberblick");
  expect(shotToTake("markieren", false)).toBe("ueberblick");
  expect(shotToTake("fassade", true)).toBe("fassade");
  expect(shotOf("nah")).toBeNull();
});

const church = [{ x: 0, y: 0, z: 100, h: 40, r: 20 }];

test("a facade is taken low, an overview no steeper than 45°", () => {
  const facade = frameTargets(church, {
    aspect: 1.5,
    from: null,
    shot: "fassade",
  });
  expect(facade.view.pitchDeg).toBe(-14);
  const flat = [
    { x: 0, y: 0, z: 100, h: 5, r: 10 },
    { x: 300, y: 0, z: 100, h: 5, r: 10 },
  ];
  const overview = frameTargets(flat, {
    aspect: 1.5,
    from: null,
    shot: "ueberblick",
  });
  expect(overview.view.pitchDeg).toBeGreaterThanOrEqual(-45);
});

test("the view from here keeps the eye and turns it", () => {
  const eye = { x: 0, y: -200, z: 102 };
  const framed = frameTargets(church, {
    aspect: 1.5,
    from: null,
    shot: "blick",
    eye,
  });
  expect(framed.view.epsg).toEqual({ x: 0, y: -200 });
  expect(framed.view.headingDeg).toBe(0);
});

test("a step switching a layer on names it by key or label", () => {
  expect(layerKeyOf("Radverkehr")).toBe("bikeLayer");
  expect(layerKeyOf("trafficLayer")).toBe("trafficLayer");
  expect(
    layersSwitchedOn([
      { action: "setLayer", args: ["Radverkehr", true] },
      { action: "setLayer", args: ["Kfz-Verkehr", false] },
      { action: "setLayers", args: [["Kfz-Verkehr"]] },
    ])
  ).toEqual(["bikeLayer", "trafficLayer"]);
});
