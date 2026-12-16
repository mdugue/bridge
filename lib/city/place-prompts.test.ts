import { describe, expect, test } from "bun:test";
import { placePrompt, placePrompts } from "./place-prompts";
import type { StandInPoint } from "./stand-ins";

const at = (label: string, u: number, v = 0.4, kind = "landmark") =>
  ({ d: 100, key: `l:${label}`, kind, label, u, v }) as StandInPoint;

describe("placePrompts", () => {
  test("landmarks near the middle first, three at most, apart", () => {
    const got = placePrompts([
      at("Zwinger", 0.2),
      at("Frauenkirche", 0.52),
      at("Kreuzkirche", 0.45),
      at("Semperoper", 0.75),
      at("Hofkirche", 0.33),
    ]);
    expect(got.map((p) => p.key)).toEqual([
      "l:Frauenkirche",
      "l:Hofkirche",
      "l:Semperoper",
    ]);
  });

  test("only landmarks, and none at the picture's edges or foot", () => {
    expect(
      placePrompts([
        at("Frauenkirche", 0.5, 0.4, "pick"),
        at("Zwinger", 0.05),
        at("Semperoper", 0.5, 0.85),
      ])
    ).toEqual([]);
  });

  test("a landmark keeps its question", () => {
    expect(placePrompt("Frauenkirche")).toBe(placePrompt("Frauenkirche"));
    expect(placePrompt("Frauenkirche")).toContain("die Frauenkirche");
  });
});
