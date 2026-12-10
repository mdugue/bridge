import { expect, test } from "bun:test";
import { knowledgeOf } from "./ask-knowledge";
import type { StadtwissenIndex } from "./stadtwissen";
import { wissenRead } from "./wissen-read";

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  site: "dresden",
  sources: {},
  tiles: [{ id: "t", file: "stadtwissen_t.json" }],
  landmarks: [
    {
      id: "Q2",
      name: "Zwinger",
      tile: "t",
      x: 1.4,
      y: 2.6,
      h: 20,
      links: 30,
      objects: [],
    },
    {
      id: "Q1",
      name: "Frauenkirche",
      tile: "t",
      x: 10,
      y: 20,
      z: 113.9,
      h: 94.2,
      links: 48,
      objects: [],
    },
  ],
};
const K = knowledgeOf(INDEX, [{ tile: "t", monuments: [], buildings: [] }]);
const read = (q: string) => wissenRead(K, new URLSearchParams(q));

test("the landmarks come most notable first, rounded, without their facts", () => {
  const { status, body } = read("was=wahrzeichen");
  expect(status).toBe(200);
  expect(body).toEqual([
    { id: "Q1", name: "Frauenkirche", x: 10, y: 20, h: 94, z: 114 },
    { id: "Q2", name: "Zwinger", x: 1, y: 3, h: 20 },
  ]);
});

test("a search finds by name, facts by id, and the rest is refused", () => {
  expect(JSON.stringify(read("was=suche&q=frauen").body)).toContain("Q1");
  expect(read("was=suche").status).toBe(400);
  expect(read("was=fakten&id=Q2").status).toBe(200);
  expect(read("was=fakten&id=Q9").status).toBe(404);
  expect(read("was=alles").status).toBe(400);
});
