import { describe, expect, test } from "bun:test";
import {
  sightChange,
  sightLines,
  sightTargets,
  sightToday,
} from "./design-sight";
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
    expect(sightToday(line)).toMatch(/^heute ab 4\d m über dem Fuß zu sehen$/u);
    expect(sightChange(line)).toMatch(
      /^mit dem Entwurf \d+ m weniger zu sehen, ab \d+ m$/u
    );
  });

  test("a design below what hides it today changes nothing", () => {
    const [line] = sightLines(eye, [tower], {
      ...free,
      city: wallAt(500, 130),
      design: wallAt(600, 112),
    });
    expect(line.withDesign).toBe(line.today);
    expect(sightChange(line)).toBe("mit dem Entwurf unverändert");
  });

  test("hidden today, hidden by the design, out of reach, too near", () => {
    const hidden = sightLines(eye, [tower], {
      ...free,
      city: () => true,
    })[0];
    expect(hidden.today).toBeNull();
    expect(sightToday(hidden)).toBe("heute verdeckt");
    expect(sightChange(hidden)).toBe("");
    const covered = sightLines(eye, [tower], {
      ...free,
      design: () => true,
    })[0];
    expect(sightToday(covered)).toBe("heute vom Fuß an zu sehen");
    expect(sightChange(covered)).toBe("mit dem Entwurf ganz verdeckt");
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
