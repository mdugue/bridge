import { describe, expect, test } from "bun:test";
import {
  joinSight,
  sightLines,
  sightStudies,
  sightTargets,
} from "./design-sight";
import { leftAlone, seenFrom, sightSummary, sightWord } from "./sight-words";
import type { SitePoint } from "./ask-view";

const eye: SitePoint = { x: 0, y: 0, z: 110 };
const tower = {
  name: "Turm",
  x: 1000,
  y: 0,
  foot: 110,
  height: 90,
  margin: 25,
};
/** Nothing in the way. */
const clear = () => false;
const free = { city: clear, ground: clear, design: clear };

/** A wall across the line of sight at `x`, up to `top` (m a.s.l.). */
function wallAt(x: number, top: number) {
  return (from: SitePoint, to: SitePoint) => {
    if ((from.x - x) * (to.x - x) > 0) {
      return false;
    }
    const t = (x - from.x) / (to.x - from.x);
    return from.z + (to.z - from.z) * t < top;
  };
}

describe("sight lines", () => {
  test("from what height a landmark is seen, today and with the design", () => {
    const [line] = sightLines(eye, [tower], {
      ...free,
      city: wallAt(500, 130),
      design: wallAt(250, 125),
    });
    expect(line.name).toBe("Turm");
    expect(line.distance).toBe(1000);
    // a 20 m wall halfway hides 40 m of the tower (rays stop 25 m short)
    expect(line.today).toBeGreaterThan(38);
    expect(line.today).toBeLessThan(43);
    // a 15 m wall at a quarter hides 60 m: the design hides more
    expect(line.withDesign).toBeGreaterThan(57);
    expect(line.withDesign).toBeLessThan(62);
    expect(line.lost).toBeCloseTo(
      (line.withDesign ?? 0) - (line.today ?? 0),
      -1
    );
  });

  test("a design below what hides it today changes nothing", () => {
    const [line] = sightLines(eye, [tower], {
      ...free,
      city: wallAt(500, 130),
      design: wallAt(600, 112),
    });
    expect(line.withDesign).toBe(line.today);
  });

  test("hidden today, hidden by the design, out of reach, too near", () => {
    const hidden = sightLines(eye, [tower], {
      ...free,
      city: () => true,
    })[0];
    expect(hidden.today).toBeNull();
    const covered = sightLines(eye, [tower], {
      ...free,
      design: () => true,
    })[0];
    expect(covered).toMatchObject({ today: 0, withDesign: null });
    const far = { ...tower, name: "Fern", x: 9000 };
    const near = { ...tower, name: "Nah", x: 30 };
    expect(sightLines(eye, [far, near], free)).toEqual([]);
  });

  test("a hill hides as a wall does, and is asked until one ray clears it", () => {
    const hill = wallAt(500, 130);
    let asked = 0;
    const [line] = sightLines(eye, [tower], {
      ...free,
      ground: (from, to) => {
        asked += 1;
        return hill(from, to);
      },
    });
    const [walled] = sightLines(eye, [tower], { ...free, city: hill });
    expect(line).toEqual(walled);
    // samples 1.5 m apart: up to the first over the hill, none after
    expect(asked).toBe((line.today ?? 0) / 1.5 + 1);
  });

  test("nearest first, at most eight", () => {
    const targets = [9, 3, 1, 2, 4, 8, 7, 6, 5].map((k) => ({
      ...tower,
      name: `T${k}`,
      x: k * 300,
    }));
    const names = sightLines(eye, targets, free).map((l) => l.name);
    expect(names).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((k) => `T${k}`));
  });
});

/** Runs the work to its end, counting its rests. */
const finish = (run: ReturnType<typeof sightStudies>) => {
  let rests = 0;
  let step = run.next();
  while (!step.done) {
    rests += 1;
    step = run.next();
  }
  return { rests, studies: step.value };
};

/** A landmark past one design each. */
const study = (
  name: string,
  today: number | null,
  ...designs: [from: number | null, lost: number][]
) => ({
  name,
  distance: 500,
  today,
  designs: designs.map(([from, lost]) => ({ from, lost })),
});

describe("sight studies", () => {
  test("several designs at once say what each alone says", () => {
    const city = wallAt(500, 130);
    const walls = [wallAt(250, 125), wallAt(600, 112), () => true];
    const { rests, studies } = finish(
      sightStudies(eye, [tower], { city, ground: clear, designs: walls })
    );
    expect(studies).toHaveLength(1);
    for (const [k, design] of walls.entries()) {
      const [alone] = sightLines(eye, [tower], { ...free, city, design });
      expect(studies[0].today).toBe(alone.today);
      expect(studies[0].designs[k]).toEqual({
        from: alone.withDesign,
        lost: alone.lost,
      });
    }
    // it can rest before every sample
    expect(rests).toBe(61);
  });

  test("what a design does to a landmark, in a word", () => {
    expect([seenFrom(null), seenFrom(0), seenFrom(46.6)]).toEqual([
      "verdeckt",
      "frei",
      "ab 47 m",
    ]);
    const seen = study("A", 0, [0, 0.2], [47, 8.4], [0, 3], [null, 50]);
    expect([0, 1, 2, 3].map((k) => sightWord(seen, k))).toEqual([
      { loses: false, word: "wie heute", rest: "" },
      { loses: true, word: "8 m verdeckt", rest: "ab 47 m" },
      // (something in its middle)
      { loses: true, word: "3 m verdeckt", rest: "" },
      { loses: true, word: "ganz verdeckt", rest: "" },
    ]);
    expect([sightWord(seen, -1), sightWord(seen, 4)]).toEqual([null, null]);
  });

  test("a landmark is left alone when every design is known to take nothing", () => {
    const church = {
      name: "Turm",
      distance: 300,
      today: 0,
      designs: [
        { from: 0, lost: 0 },
        { from: 9, lost: 9 },
      ],
    };
    expect(leftAlone(church, ["a"], ["a", "b"])).toBe(true);
    expect(leftAlone(church, ["a", "b"], ["a", "b"])).toBe(false);
    // (b is not worked out yet)
    expect(leftAlone(church, ["a", "b"], ["a"])).toBe(false);
  });

  test("the landmark a design takes the most of", () => {
    const studies = [
      study("A", 0, [3, 3], [0, 0]),
      study("B", 0, [8, 8.4], [0, 0.3]),
      study("C", null, [null, 0], [null, 0]),
    ];
    expect([0, 1, 2, -1].map((k) => sightSummary(studies, k))).toEqual([
      "B: 8 m verdeckt",
      "verdeckt kein Wahrzeichen",
      "",
      "",
    ]);
    expect(sightSummary([studies[2]], 0)).toBe("kein Wahrzeichen zu sehen");
  });

  test("leafing through designs from one standpoint fills the comparison", () => {
    const a = { eye, names: ["a"], studies: [study("T", 0, [4, 4])] };
    const b = { eye, names: ["b"], studies: [study("T", 0, [9, 9])] };
    const both = joinSight(a, b);
    expect(both.names).toEqual(["b", "a"]);
    expect(both.studies).toEqual([study("T", 0, [9, 9], [4, 4])]);
    // the newer word on a design counts
    expect(joinSight(both, a).studies).toEqual([study("T", 0, [4, 4], [9, 9])]);
    // a step further on, or another landmark in reach: nothing is known
    const moved = { ...b, eye: { ...eye, x: 2 } };
    expect(joinSight(a, moved)).toBe(moved);
    const more = { ...b, studies: [...b.studies, study("U", 0, [0, 0])] };
    expect(joinSight(a, more)).toBe(more);
  });
});

describe("sight targets", () => {
  test("the loaded ground first, else the twin's, else left out", () => {
    const targets = sightTargets(
      [
        { name: "Geladen", x: 1, y: 0, h: 50, z: 100 },
        { name: "Bekannt", x: 2, y: 0, h: 40, z: 112, r: 41 },
        { name: "Hof", x: 3, y: 0, h: 30, z: 110, r: 147 },
        { name: "Unbekannt", x: 4, y: 0, h: 30 },
        { name: "Flach", x: 1, y: 0, h: 0 },
      ],
      (x) => (x === 1 ? 108 : null)
    );
    expect(targets).toEqual([
      { name: "Geladen", x: 1, y: 0, foot: 108, height: 50, margin: 25 },
      { name: "Bekannt", x: 2, y: 0, foot: 112, height: 40, margin: 41 },
      { name: "Hof", x: 3, y: 0, foot: 110, height: 30, margin: 60 },
    ]);
  });
});
