import { describe, expect, test } from "bun:test";
import {
  sightChange,
  sightLines,
  sightTargets,
  sightToday,
} from "./design-sight";
import type { SightBlockers, SightPoint } from "./design-sight";

const eye: SightPoint = { x: 0, y: 0, z: 110 };
const tower = { name: "Turm", x: 1000, y: 0, foot: 110, height: 90 };

/** A wall across the line of sight at `x`, up to `top` (m a.s.l.). */
function wallAt(x: number, top: number) {
  return (from: SightPoint, to: SightPoint) => {
    if ((from.x - x) * (to.x - x) > 0) {
      return false;
    }
    const t = (x - from.x) / (to.x - from.x);
    return from.z + (to.z - from.z) * t < top;
  };
}

describe("sight lines", () => {
  test("from what height a landmark is seen, today and with the design", () => {
    const blockers: SightBlockers = {
      today: wallAt(500, 130),
      design: wallAt(250, 125),
    };
    const [line] = sightLines(eye, [tower], blockers);
    expect(line.name).toBe("Turm");
    expect(line.distance).toBe(1000);
    // a 20 m wall halfway hides 40 m of the tower (rays stop 25 m short)
    expect(line.today).toBeGreaterThan(38);
    expect(line.today).toBeLessThan(43);
    // a 15 m wall at a quarter hides 60 m: the design hides more
    expect(line.withDesign).toBeGreaterThan(57);
    expect(line.withDesign).toBeLessThan(62);
    expect(line.shareWithDesign).toBeLessThan(line.shareToday);
    expect(sightToday(line)).toMatch(/^heute ab 4\d m über dem Fuß zu sehen$/u);
    expect(sightChange(line)).toMatch(
      /^mit dem Entwurf \d+ m weniger zu sehen, ab \d+ m$/u
    );
  });

  test("a design below what hides it today changes nothing", () => {
    const [line] = sightLines(eye, [tower], {
      today: wallAt(500, 130),
      design: wallAt(600, 112),
    });
    expect(line.withDesign).toBe(line.today);
    expect(sightChange(line)).toBe("mit dem Entwurf unverändert");
  });

  test("hidden today, hidden by the design, out of reach, too near", () => {
    const hidden = sightLines(eye, [tower], {
      today: () => true,
      design: () => false,
    })[0];
    expect(hidden.today).toBeNull();
    expect(sightToday(hidden)).toBe("heute verdeckt");
    expect(sightChange(hidden)).toBe("");
    const covered = sightLines(eye, [tower], {
      today: () => false,
      design: () => true,
    })[0];
    expect(sightToday(covered)).toBe("heute vom Fuß an zu sehen");
    expect(sightChange(covered)).toBe("mit dem Entwurf ganz verdeckt");
    const far = { ...tower, name: "Fern", x: 9000 };
    const near = { ...tower, name: "Nah", x: 30 };
    const free = { today: () => false, design: () => false };
    expect(sightLines(eye, [far, near], free)).toEqual([]);
  });

  test("nearest first, at most so many", () => {
    const targets = [3, 1, 2].map((k) => ({
      ...tower,
      name: `T${k}`,
      x: k * 300,
    }));
    const free = { today: () => false, design: () => false };
    const lines = sightLines(eye, targets, free, {
      margin: 25,
      reach: 4000,
      most: 2,
      samples: 10,
    });
    expect(lines.map((l) => l.name)).toEqual(["T1", "T2"]);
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
      { name: "Geladen", x: 1, y: 0, foot: 108, height: 50, margin: undefined },
      { name: "Bekannt", x: 2, y: 0, foot: 112, height: 40, margin: 41 },
      { name: "Hof", x: 3, y: 0, foot: 110, height: 30, margin: 60 },
    ]);
  });
});
