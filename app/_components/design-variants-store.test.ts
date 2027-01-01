import { expect, test } from "bun:test";
import type { SightLine } from "@/lib/city/design-sight";
import type { DesignStatus, KeptPlace } from "./design-layer";
import {
  compareVariants,
  designsLoaded,
  eachVariant,
  holdVariants,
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

const visitVariants: typeof eachVariant = async (c, visit, most) => {
  const out = await holdVariants(async () => await eachVariant(c, visit, most));
  if (!out) {
    throw new Error("busy");
  }
  return out;
};

/** A scene that holds one design: what was loaded, in order, and from
 *  where the sight lines were asked. A file named `bad…` does not read. */
function scene() {
  const loaded: string[] = [];
  const asked: string[] = [];
  let city: (KeptPlace & { name: string }) | null = null;
  let eye = { x: 1, y: 2, z: 3 };
  const controls = {
    load: async (
      files: File[],
      kept?: KeptPlace | null,
      stead?: KeptPlace["placement"] | null
    ) => {
      const [{ name }] = files;
      await Promise.resolve();
      if (name.startsWith("bad")) {
        throw new Error("Die Datei ließ sich nicht lesen.");
      }
      loaded.push(name);
      city = { ...(kept ?? PLACED), name };
      if (name.startsWith("lose") && !kept && stead) {
        city = { ...city, placement: stead, source: "variant" };
      }
      // (the visitor walks on while it loads)
      eye = { ...eye, x: eye.x + 10 };
    },
    status: async () =>
      await Promise.resolve(
        city && { ...city, brief: { title: `Titel ${city.name}` } }
      ),
    standpoint: async () => await Promise.resolve(eye),
    sightLines: async (_: unknown, from: { x: number }) => {
      asked.push(`${city?.name} von ${from.x}`);
      return await Promise.resolve([{ name: city?.name }] as SightLine[]);
    },
  };
  return {
    asked,
    // reason: the store calls these four of the handle's design controls
    controls: controls as unknown as CityWalkHandle["design"],
    loaded,
    place: (patch: Partial<DesignStatus>) => {
      city &&= { ...city, ...patch };
    },
    shown: () => city,
  };
}

const files = (...names: string[]) => names.map((n) => new File([], n));

test("the first picked design goes in the city, each keeps where it was left", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  expect(s.loaded).toEqual(["a.glb"]);
  expect(variantsState().list.map((v) => v.title)).toEqual([
    "Titel a.glb",
    null,
  ]);
  // rescaled only: its place is still the file's
  const scale = { factor: 2, unit: "cm" } as const;
  s.place({ scale });
  await showVariant(s.controls, 1);
  expect(s.shown()).toMatchObject({ ...PLACED, name: "b.glb" });
  await showVariant(s.controls, 0);
  expect(s.shown()).toMatchObject({ ...PLACED, name: "a.glb", scale });
});

test("a comparison asks each once from one standpoint and ends where it began", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb"));
  await showVariant(s.controls, 1);
  s.loaded.length = 0;
  await compareVariants(s.controls, async () => await Promise.resolve([]));
  expect(s.loaded).toEqual(["a.glb", "c.glb", "b.glb"]);
  expect(new Set(s.asked.map((a) => a.split(" von ")[1])).size).toBe(1);
  expect(variantsState().compared?.map(([line]) => line.name)).toEqual([
    "a.glb",
    "b.glb",
    "c.glb",
  ]);
});

test("a visit measures at most so many, the city's own first, and puts it back whatever fails", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "b.glb", "c.glb"));
  await showVariant(s.controls, 2);
  expect(designsLoaded(true)).toBe(3);
  const seen: string[] = [];
  const visited = await visitVariants(
    s.controls,
    async (k, shown) => {
      expect(variantsState().busy).toBe(true);
      seen.push(`${k} ${s.shown()?.name} ${shown}`);
      return await Promise.resolve(k);
    },
    2
  );
  expect(seen).toEqual(["2 c.glb true", "0 a.glb false"]);
  // in the order of their letters
  expect(visited).toEqual([0, 2]);
  expect(s.shown()?.name).toBe("c.glb");
  const failing = visitVariants(
    s.controls,
    async (k) => {
      if (k === 0) {
        throw new Error("weg");
      }
      return await Promise.resolve(k);
    },
    3
  );
  // the caller's to say
  await expect(failing).rejects.toThrow("weg");
  expect(variantsState()).toMatchObject({ busy: false, error: null });
  expect(s.shown()?.name).toBe("c.glb");
});

test("a variant without a place of its own stands where the one before it does", async () => {
  const s = scene();
  await loadPicked(s.controls, files("lose a.glb", "lose b.glb"));
  const moved = { base: 104, east: 30, north: 40, rotation: 90 };
  s.place({ placement: moved, source: "manual" });
  await showVariant(s.controls, 1);
  expect(s.shown()).toMatchObject({ placement: moved, source: "variant" });
});

test("one switch or comparison at a time, and none into other files", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "b.glb"));
  const visit = visitVariants(
    s.controls,
    async (k) => {
      expect(await holdVariants(async () => await Promise.resolve(k))).toBe(
        null
      );
      // the visitor picks other files meanwhile
      await loadPicked(s.controls, files("c.glb", "d.glb"));
      return k;
    },
    2
  );
  await expect(visit).rejects.toThrow("andere Dateien");
  expect(s.shown()?.name).toBe("c.glb");
});

test("a variant that does not read says so and leaves the city's as it was", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "bad.glb"));
  await showVariant(s.controls, 1);
  expect(s.shown()?.name).toBe("a.glb");
  expect(variantsState()).toMatchObject({
    busy: false,
    error: "Die Datei ließ sich nicht lesen.",
  });
});

test("one design is no variant", async () => {
  const s = scene();
  await loadPicked(s.controls, files("a.glb", "a.lage.json"));
  expect(variantsState().list).toEqual([]);
  expect(s.loaded).toEqual(["a.glb"]);
  expect(designsLoaded(true)).toBe(1);
  expect(designsLoaded(false)).toBe(0);
});
