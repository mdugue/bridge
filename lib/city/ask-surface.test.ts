import { describe, expect, test } from "bun:test";
import {
  controlNamed,
  operateAnswer,
  parseSurface,
  parseSurfaces,
  SURFACE_LIMITS,
  stepProblem,
  surfaceText,
} from "./ask-surface";
import { questionOnly } from "./ask-briefing";

const site = { layers: [{ key: "tramLayer", label: "Straßenbahn" }] };

const surface = parseSurface({
  regler: [
    {
      ref: "c1",
      component: "city-view",
      label: "Stadtansicht",
      actions: ["setTime", "setStyle", "select", "show"],
      value: { time: "2026-12-10 14:00", style: "pastel" },
      items: [{ value: "Zwinger", label: "Zwinger" }],
    },
    {
      ref: "c4",
      component: "slider",
      label: "Neigung",
      actions: ["setValue"],
      value: [30],
      min: 0,
      max: 90,
    },
    {
      ref: "c7",
      component: "toggle",
      label: "Höhen",
      actions: ["setValue"],
      value: ["echt"],
      items: [
        { value: "echt", label: "Echt" },
        { value: "doppelt", label: "Doppelt" },
      ],
    },
    { ref: "c9", component: "switch", label: "Bäume", actions: ["setChecked"] },
    "kaputt",
  ],
  seither: [
    {
      label: "Tageszeit",
      key: "value",
      value: 1200,
      previous: 600,
      source: "touch",
    },
  ],
});

describe("the controls the card sends", () => {
  test("are kept typed and short, a broken one left out", () => {
    expect(surface?.regler.map((c) => c.ref)).toEqual(["c1", "c4", "c7", "c9"]);
    expect(surface?.seither[0].source).toBe("touch");
    expect(parseSurface("nichts")).toBeNull();
    expect(parseSurface({ regler: [], seither: [] })).toBeNull();
  });

  test("drop controls past the character bound, the first kept", () => {
    const many = Array.from({ length: SURFACE_LIMITS.controls }, (_, i) => ({
      ref: `c${i}`,
      component: "switch",
      label: `Regler mit einem recht langen Namen ${i}`.padEnd(110, "x"),
      actions: ["setChecked"],
    }));
    const s = parseSurface({ regler: many });
    expect(s?.regler[0].ref).toBe("c0");
    expect(JSON.stringify(s).length).toBeLessThanOrEqual(SURFACE_LIMITS.chars);
  });

  test("stand under the question, where the visitor's words end", () => {
    if (!surface) {
      throw new Error("no surface");
    }
    expect(questionOnly(`Wie spät?${surfaceText(surface)}`)).toBe("Wie spät?");
  });

  test("are found by ref or by their label's words", () => {
    expect(controlNamed(surface, "c4")?.label).toBe("Neigung");
    expect(controlNamed(surface, "hoehen")?.ref).toBe("c7");
    expect(controlNamed(surface, "Fenster")).toBeNull();
  });
});

const ok = (ref: string, action: string, args: unknown[] = []) =>
  stepProblem({ ref, action, args }, site, surface);

describe("a bediene step", () => {
  test("on the Stadtansicht reads a real time, a style, a layer of the city", () => {
    expect(ok("Stadtansicht", "setTime", ["20:15"])).toBeNull();
    expect(ok("stadtansicht", "setTime", ["2026-06-21 05:00"])).toBeNull();
    expect(ok("Stadtansicht", "setTime", ["25:00"])).toContain("gibt es nicht");
    expect(ok("Stadtansicht", "setStyle", ["Film noir"])).toBeNull();
    expect(ok("Stadtansicht", "setStyle", ["Ölgemälde"])).not.toBeNull();
    expect(ok("Stadtansicht", "setLayer", ["Straßenbahn", true])).toBeNull();
    expect(ok("Stadtansicht", "setLayer", ["bikeLayer", true])).toContain(
      "tramLayer"
    );
    expect(ok("Stadtansicht", "setMode", ["Fliegen"])).toBeNull();
    expect(ok("Stadtansicht", "select", ["Zwinger"])).toBeNull();
    expect(ok("Stadtansicht", "select", ["Frauenkirche"])).toContain("zeige");
    expect(ok("Stadtansicht", "fly", [])).toContain("setTime");
  });

  test("on another control takes its actions and values", () => {
    expect(ok("Neigung", "setValue", [45])).toBeNull();
    expect(ok("Neigung", "setValue", [120])).toContain("0 bis 90");
    expect(ok("Höhen", "setValue", ["Doppelt"])).toBeNull();
    expect(ok("Höhen", "setValue", ["dreifach"])).toContain("Echt");
    expect(ok("Bäume", "setChecked", [true])).toBeNull();
    expect(ok("Bäume", "setChecked", ["ja"])).not.toBeNull();
    expect(ok("Bäume", "press", [])).toContain("setChecked");
    expect(ok("Lautstärke", "setValue", [3])).toContain("gibt es gerade nicht");
  });
});

test("bediene runs no step when one is wrong, and says which", () => {
  const bad = operateAnswer(
    {
      schritte: [
        { ref: "Stadtansicht", action: "setTime", args: ["20:00"] },
        { ref: "Stadtansicht", action: "setStyle", args: ["Aquarell"] },
      ],
    },
    site,
    surface
  );
  expect(bad.ok).toBe(false);
  expect(bad.schritt).toBe(1);
  const good = operateAnswer(
    {
      schritte: [{ ref: "Stadtansicht", action: "setStyle", args: ["noir"] }],
      vorschau: true,
    },
    site,
    surface
  );
  expect(good).toMatchObject({ ok: true, vorschau: true });
});

const step = (ref: string) =>
  operateAnswer(
    { schritte: [{ ref, action: "setStyle", args: ["sincity"] }] },
    site,
    surface
  );

test("the Stadtansicht named by its ref gets the same notes as by name", () => {
  expect(step("c1")).toEqual(step("Stadtansicht"));
  expect(Object.keys(step("c1")).length).toBeGreaterThan(1);
});

test("each question keeps its own summary, a missing one null", () => {
  const one = {
    regler: [],
    seither: [
      { label: "Bildstil", key: "value", value: "comic", source: "mouse" },
    ],
  };
  const got = parseSurfaces([one, "kaputt"], 3);
  expect(got).toHaveLength(3);
  expect(got[0]?.seither[0]?.label).toBe("Bildstil");
  expect(got[1]).toBeNull();
  expect(got[2]).toBeNull();
});
