import { expect, test } from "bun:test";
import type { KeptPlace } from "./design-layer";
import {
  clearVariants,
  designsLoaded,
  eachDesign,
  holdVariants,
  leafThrough,
  loadPicked,
  showVariant,
  variantsState,
} from "./design-variants-store";
import type { CityWalkHandle } from "./scene-client";

const PLACED: KeptPlace = {
  placement: { base: 100, east: 0, north: 0, rotation: 0 },
  scale: { factor: 1, unit: "m" },
  source: "file",
};

type Design = KeptPlace & { name: string };

const facts = (name: string) => ({
  brief: { title: `Titel ${name}` },
  name,
  size: [1, 2, 3],
});

/** A scene that holds one design and, where it `keeps` them, its family's
 *  others: what it read, in order, and what it showed (null: today). A
 *  file named `bad…` does not read. */
function scene({ keeps }: { keeps: boolean }) {
  const read: string[] = [];
  const shown: (string | null)[] = [];
  const held = new Map<string, Design>();
  let family: readonly string[] = [];
  let city: Design | null = null;
  let today = false;
  const reads = async (files: File[], kept?: KeptPlace | null) => {
    const [{ name }] = files;
    await Promise.resolve();
    if (name.startsWith("bad")) {
      throw new Error("Die Datei ließ sich nicht lesen.");
    }
    read.push(name);
    return { ...(kept ?? PLACED), name };
  };
  const bring = (design: Design) => {
    if (city && keeps && family.includes(city.name)) {
      held.set(city.name, city);
    }
    held.delete(design.name);
    city = design;
    today = false;
    shown.push(design.name);
  };
  const controls = {
    load: async (files: File[], kept?: KeptPlace | null) => {
      bring(await reads(files, kept));
    },
    prepare: async (files: File[]) => {
      if (!keeps) {
        return null;
      }
      const design = await reads(files);
      held.set(design.name, design);
      return facts(design.name);
    },
    setFamily: async (names: readonly string[]) => {
      family = names;
      await Promise.resolve();
    },
    setShown: async (on: boolean) => {
      today = !on;
      shown.push(on && city ? city.name : null);
      await Promise.resolve();
    },
    show: async (name: string) => {
      await Promise.resolve();
      const design = city?.name === name ? city : held.get(name);
      if (design) {
        bring(design);
      }
      return design !== undefined;
    },
    status: async () =>
      await Promise.resolve(
        city && { ...city, ...facts(city.name), shown: !today }
      ),
  };
  return {
    // reason: the store calls these of the handle's design controls
    controls: controls as unknown as CityWalkHandle["design"],
    place: (patch: Partial<KeptPlace>) => {
      city &&= { ...city, ...patch };
    },
    read,
    shown,
    standing: () => city,
  };
}

const files = (...names: string[]) => names.map((n) => new File([], n));
/** the others were read */
const settled = async () => await Bun.sleep(5);

test("where the scene keeps them, each is read once and says what it is", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "bad.glb", "c.glb"));
  expect(s.shown).toEqual(["a.glb"]);
  await settled();
  expect(variantsState().list.map((v) => v.brief?.title ?? null)).toEqual([
    "Titel a.glb",
    null,
    "Titel c.glb",
  ]);
  await showVariant(s.controls, 2);
  await showVariant(s.controls, 0);
  expect(s.read).toEqual(["a.glb", "c.glb"]);
  expect(s.shown).toEqual(["a.glb", "c.glb", "a.glb"]);
});

test("where it keeps none, each is read again where it was left", async () => {
  const s = scene({ keeps: false });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  // rescaled only: its place is still the file's
  const scale = { factor: 2, unit: "cm" } as const;
  s.place({ scale });
  await showVariant(s.controls, 1);
  expect(s.standing()).toMatchObject({ ...PLACED, name: "b.glb" });
  await showVariant(s.controls, 0);
  expect(s.standing()).toMatchObject({ ...PLACED, name: "a.glb", scale });
  expect(variantsState().list.map((v) => v.brief?.title)).toEqual([
    "Titel a.glb",
    "Titel b.glb",
  ]);
});

test("today's city and back, and the last one asked for wins", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb", "d.glb"));
  await settled();
  await showVariant(s.controls, "today");
  const first = showVariant(s.controls, 1);
  void showVariant(s.controls, 2);
  void showVariant(s.controls, 3);
  expect(variantsState().wanted).toBe(3);
  await first;
  expect(s.shown).toEqual(["a.glb", null, "b.glb", "d.glb"]);
  expect(variantsState()).toMatchObject({ busy: false, wanted: null });
});

test("leafing through them ends where it began, or with the visitor's pick", async () => {
  const s = scene({ keeps: false });
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb"));
  const seen = new Set(["a.glb"]);
  const known = {
    has: (name: string) => seen.has(name),
    wait: async (name: string) => {
      await Promise.resolve();
      seen.add(name);
    },
  };
  await leafThrough(s.controls, "today", known);
  expect(s.shown).toEqual(["a.glb", "b.glb", "c.glb", null]);
  seen.clear();
  const leafing = leafThrough(s.controls, "today", known);
  await showVariant(s.controls, 1);
  await leafing;
  expect(s.standing()?.name).toBe("b.glb");
  expect(s.shown.at(-1)).toBe("b.glb");
});

test("a variant that does not read says so and leaves the city's as it was", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "bad.glb"));
  await showVariant(s.controls, 1);
  expect(s.standing()?.name).toBe("a.glb");
  expect(variantsState()).toMatchObject({
    busy: false,
    error: "Die Datei ließ sich nicht lesen.",
    wanted: null,
  });
});

test("who holds the variants is not switched under", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await holdVariants(async () => {
    await showVariant(s.controls, 1);
  });
  expect(s.shown).toEqual(["a.glb"]);
  expect(variantsState().wanted).toBeNull();
});

/** `eachDesign` for one that holds them: what each visit saw. */
const visits = async (c: CityWalkHandle["design"], most: number) => {
  const seen: string[] = [];
  const out = await holdVariants(
    async () =>
      await eachDesign(c, most, async (k, stood) => {
        expect(variantsState().busy).toBe(true);
        const status = await c.status();
        seen.push(`${k} ${status?.name} ${stood}`);
        return k;
      })
  );
  return { out, seen };
};

test("a visit takes at most so many, the city's own first, and leaves the picture as it was", async () => {
  const s = scene({ keeps: false });
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb"));
  await showVariant(s.controls, 2);
  expect(designsLoaded(true)).toBe(3);
  expect(await visits(s.controls, 2)).toEqual({
    // in the order of their letters
    out: [0, 2],
    seen: ["2 c.glb true", "0 a.glb false"],
  });
  expect(s.shown.at(-1)).toBe("c.glb");
  // under *Heute* each is brought in, and today's city comes back
  await showVariant(s.controls, "today");
  expect(await visits(s.controls, 1)).toEqual({
    out: [2],
    seen: ["2 c.glb false"],
  });
  expect(s.shown.at(-1)).toBeNull();
});

test("a visit that fails is its caller's to say, and the picture comes back", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await settled();
  const failing = holdVariants(
    async () =>
      await eachDesign(s.controls, 2, async (k) => {
        await Promise.resolve();
        if (k === 1) {
          throw new Error("weg");
        }
      })
  );
  await expect(failing).rejects.toThrow("weg");
  expect(variantsState()).toMatchObject({ busy: false, error: null });
  expect(s.standing()?.name).toBe("a.glb");
});

test("while they are measured no other files come, and removed ones end it", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  const visit = holdVariants(
    async () =>
      await eachDesign(s.controls, 2, async () => {
        const other = loadPicked(s.controls, files("c.glb"));
        await expect(other).rejects.toThrow("gleich noch einmal");
        clearVariants();
      })
  );
  await expect(visit).rejects.toThrow("entfernt");
  expect(s.read).not.toContain("c.glb");
});

test("one design is no variant, and comes back after today's city", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "a.lage.json"));
  expect(variantsState().list).toEqual([]);
  expect([designsLoaded(true), designsLoaded(false)]).toEqual([1, 0]);
  await showVariant(s.controls, "today");
  await showVariant(s.controls, 0);
  expect(s.shown).toEqual(["a.glb", null, "a.glb"]);
});
