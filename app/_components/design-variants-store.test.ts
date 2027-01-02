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
  size: [1, 2, 3],
});

/** Why a placement file read with a design is refused. */
const refusal = (files: readonly File[]) =>
  files.some((f) => f.name === "c.lage.json") ? "Andere Zone." : null;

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
      return refusal(files);
    },
    prepare: async (files: File[]) => {
      if (!keeps) {
        return null;
      }
      const design = await reads(files);
      if (!family.includes(design.name)) {
        return null;
      }
      held.set(design.name, design);
      return { ...facts(design.name), refused: refusal(files) };
    },
    remove: () => {
      family = [];
      held.clear();
      city = null;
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

test("files of the same names picked again are read anew", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await settled();
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await settled();
  expect(s.read).toEqual(["a.glb", "b.glb", "a.glb", "b.glb"]);
  expect(variantsState().ahead).toBeNull();
});

test("files picked while the designs are worked with are refused in words", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await holdVariants(async () => {
    await expect(
      loadPicked(s.controls, files("c.glb", "d.glb"))
    ).rejects.toThrow("Gerade wird ein Entwurf geladen");
  });
  expect(variantsState().list).toHaveLength(2);
});

test("a design removed while it was waited for does not come back", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  const shown = showVariant(s.controls, 1);
  clearVariants();
  void s.controls.remove();
  await shown;
  expect(s.standing()).toBeNull();
});

test("a variant's refused placement file is said when it is switched to", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb", "c.lage.json"));
  await settled();
  expect(variantsState().error).toBeNull();
  await showVariant(s.controls, 2);
  expect(s.standing()?.name).toBe("c.glb");
  expect(variantsState().error).toBe("Andere Zone.");
  // once: the visitor knows now
  await showVariant(s.controls, 1);
  await showVariant(s.controls, 2);
  expect(variantsState().error).toBeNull();
});

test("one that does not read holds none of the others back", async () => {
  const s = scene({ keeps: true });
  await expect(
    loadPicked(s.controls, files("bad.glb", "b.glb", "c.glb"))
  ).rejects.toThrow("bad.glb: Die Datei ließ sich nicht lesen.");
  await settled();
  expect(s.standing()?.name).toBe("b.glb");
  expect(variantsState().list.map((v) => v.brief?.title ?? null)).toEqual([
    null,
    "Titel b.glb",
    "Titel c.glb",
  ]);
});

test("files that do not read leave the designs before them", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  await settled();
  await expect(loadPicked(s.controls, files("bad.glb"))).rejects.toThrow();
  expect(variantsState().list).toHaveLength(2);
  await showVariant(s.controls, 1);
  expect(s.standing()?.name).toBe("b.glb");
  expect(s.read).toEqual(["a.glb", "b.glb"]);
});

test("one that does not read does not end the way to the next", async () => {
  const s = scene({ keeps: true });
  await loadPicked(s.controls, files("a.glb", "bad.glb", "c.glb"));
  await settled();
  const first = showVariant(s.controls, 1);
  void showVariant(s.controls, 2);
  await first;
  expect(s.standing()?.name).toBe("c.glb");
  expect(variantsState().error).toBeNull();
});
