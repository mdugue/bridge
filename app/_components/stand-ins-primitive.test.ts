import { expect, test } from "bun:test";
import type { StandInPoint } from "@/lib/city/stand-ins";
import { standIns } from "./stand-ins-primitive";

const points: StandInPoint[] = [
  {
    key: "landmark:Q1",
    kind: "landmark",
    label: "Frauenkirche",
    u: 0.4,
    v: 0.3,
    d: 300,
  },
  {
    key: "pick:1,2",
    kind: "pick",
    label: "Semperoper",
    u: 0.7,
    v: 0.5,
    d: 120,
  },
];

test("the agent sees the places in view as the list's items", () => {
  const instance = standIns({ id: "im-bild", points });
  expect(instance.get().items).toEqual([
    { value: "landmark:Q1", label: "Frauenkirche" },
    { value: "pick:1,2", label: "Semperoper" },
  ]);
});

test("select takes a key or a name, any case, and refuses what is not in view", () => {
  const chosen: string[] = [];
  const instance = standIns({
    id: "im-bild",
    points,
    onSelect: (p) => {
      chosen.push(p.key);
    },
  });
  expect(instance.api.select("pick:1,2")).toBe(true);
  expect(instance.api.select("frauenkirche")).toBe(true);
  expect(instance.api.select("Zwinger")).toBe(false);
  expect(chosen).toEqual(["pick:1,2", "landmark:Q1"]);
});

const key = (k: string, mods: { altKey?: boolean; shiftKey?: boolean } = {}) =>
  ({
    key: k,
    altKey: false,
    shiftKey: false,
    ...mods,
    preventDefault: () => {},
  }) as unknown as KeyboardEvent;

test("Alt and an arrow nudge the design a metre on the ground, Shift ten; others stay", () => {
  const moves: [number, number][] = [];
  const design: StandInPoint = {
    key: "design",
    kind: "design",
    label: "Entwurf Turm",
    u: 0.5,
    v: 0.5,
    d: 200,
    ground: { right: [600, 0], down: [0, -1800] },
  };
  const instance = standIns({
    id: "im-bild",
    points: [...points, design],
    onMoveDesign: (east, north) => {
      moves.push([east, north]);
    },
  });
  expect(
    instance.api.move.keydown(key("ArrowRight", { altKey: true }), "design")
  ).toBe(true);
  expect(
    instance.api.move.keydown(
      key("ArrowUp", { altKey: true, shiftKey: true }),
      "design"
    )
  ).toBe(true);
  expect(
    instance.api.move.keydown(key("ArrowRight", { altKey: true }), "pick:1,2")
  ).toBe(false);
  expect(instance.api.move.keydown(key("ArrowRight"), "design")).toBe(false);
  expect(moves.map(([e, n]) => [Math.round(e), Math.round(n)])).toEqual([
    [1, 0],
    [0, 10],
  ]);
});

test("in Modell + and − zoom about the place in focus; elsewhere they are typed", () => {
  const zooms: [string, boolean][] = [];
  const onZoom = (p: StandInPoint, zoomIn: boolean) => {
    zooms.push([p.key, zoomIn]);
  };
  const el = { dataset: { value: "pick:1,2" } } as unknown as HTMLElement;
  const modell = standIns({ id: "im-bild", points, modell: true, onZoom });
  modell.api.keydown(key("+"), el);
  modell.api.keydown(key("-"), el);
  const walk = standIns({ id: "im-bild", points, onZoom });
  walk.api.keydown(key("+"), el);
  expect(zooms).toEqual([
    ["pick:1,2", true],
    ["pick:1,2", false],
  ]);
});
