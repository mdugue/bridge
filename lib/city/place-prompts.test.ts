import { describe, expect, test } from "bun:test";
import { placePrompt, placePrompts } from "./place-prompts";
import type { StandInPoint } from "./stand-ins";

const at = (label: string, u: number, v = 0.4, kind = "landmark") =>
  ({ d: 100, key: `l:${label}`, kind, label, u, v }) as StandInPoint;

describe("placePrompts", () => {
  test("landmarks near the middle first, three at most, apart", () => {
    const got = placePrompts([
      at("Zwinger", 0.2, 0.2),
      at("Frauenkirche", 0.52, 0.3),
      at("Kreuzkirche", 0.45, 0.31),
      at("Semperoper", 0.75, 0.6),
      at("Hofkirche", 0.33, 0.45),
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

test("flags at a similar height whose labels would touch keep apart", () => {
  const got = placePrompts([
    {
      d: 1,
      key: "a",
      kind: "landmark",
      label: "Kulturpalast Dresden",
      u: 0.5,
      v: 0.4,
    },
    {
      d: 1,
      key: "b",
      kind: "landmark",
      label: "Kreuzkirche Dresden",
      u: 0.62,
      v: 0.42,
    },
    { d: 1, key: "c", kind: "landmark", label: "Zwinger", u: 0.62, v: 0.6 },
  ]);
  expect(got.map((p) => p.key)).toEqual(["a", "c"]);
});

test("a masculine name takes the accusative where it is shown", () => {
  expect(
    ["Zwinger", "Turm", "Dom"]
      .map((n) => placePrompt(n))
      .filter((q) => q.startsWith("Zeig"))
  ).not.toContainEqual(expect.stringContaining("der "));
});

test("a landmark asks what the twin knows of it, else shows it", () => {
  expect(placePrompt("Frauenkirche", ["architekt"])).toBe(
    "Wer hat die Frauenkirche entworfen?"
  );
  expect(placePrompt("Frauenkirche")).toBe(
    "Zeig mir die Frauenkirche von oben."
  );
  const got = placePrompts(
    [
      {
        d: 1,
        key: "landmark:Q1",
        kind: "landmark",
        label: "Yenidze",
        u: 0.5,
        v: 0.4,
      },
    ],
    (key) => (key === "landmark:Q1" ? ["entstehung"] : undefined)
  );
  expect(got[0]?.question).toBe("Wann entstand „Yenidze“?");
});
