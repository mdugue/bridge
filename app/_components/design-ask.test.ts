import { expect, test } from "bun:test";
import type { DesignAsk, DesignFigures } from "@/lib/city/design-figures";
import { askDesign } from "./design-ask";
import type { DesignAskHost } from "./design-ask";
import {
  loadPicked,
  showVariant,
  variantsState,
} from "./design-variants-store";

/** A scene that measures the design in it as its name says: `turm 48.glb`
 *  is 48 m high, `bad….glb` does not read. What was asked of it, in
 *  order. */
function scene() {
  const asked: string[] = [];
  let name: string | null = null;
  let shown = true;
  const running = new AbortController();
  const placed = {
    placement: { base: 100, east: 10, north: 20, rotation: 0 },
    scale: { factor: 1, unit: "m" },
    source: "file",
    size: [20, 20, 48],
  };
  const design = {
    load: async (files: File[]) => {
      await Promise.resolve();
      if (files[0].name.startsWith("bad")) {
        throw new Error("Die Datei ließ sich nicht lesen.");
      }
      ({ name } = files[0]);
      shown = true;
      return null;
    },
    // (it keeps no design but the one in it, like a phone)
    prepare: async () => await Promise.resolve(null),
    setFamily: async () => {
      await Promise.resolve();
    },
    setShown: async (on: boolean) => {
      shown = on;
      await Promise.resolve();
    },
    show: async (wanted: string) => {
      shown ||= wanted === name;
      return await Promise.resolve(wanted === name);
    },
    status: async () =>
      await Promise.resolve(name === null ? null : { ...placed, name, shown }),
    standpoint: async () => {
      asked.push("standpoint");
      return await Promise.resolve({ x: 1, y: 2, z: 3 });
    },
    sightLines: async () => {
      asked.push(`sight ${name}`);
      return await Promise.resolve([]);
    },
    stopMeasuring: async () => {
      running.abort();
      await Promise.resolve();
    },
    measure: async (ask: DesignAsk) => {
      asked.push(`measure ${name} ${ask.sun?.day ?? null}`);
      expect(shown).toBe(true);
      if (name?.startsWith("weg")) {
        throw new Error("geheim.bin fehlt.");
      }
      if (name?.startsWith("lang")) {
        await new Promise((resolve) => {
          running.signal.addEventListener("abort", resolve);
        });
        throw new Error("abgebrochen");
      }
      const height = Number(/\d+/u.exec(name ?? "")?.[0]);
      return await Promise.resolve({
        title: null,
        parts: 1,
        stands: true,
        height,
        overGround: null,
        top: height,
        area: null,
        length: 20,
        width: 20,
        at: { x: 10, y: 20, z: 100, r: 14 },
        replaced: { count: 0, names: [] },
        near: [],
        to: null,
        shade: null,
        shadow: null,
        incomplete: false,
      } satisfies DesignFigures);
    },
  };
  const host: DesignAskHost = {
    // reason: the asking and the store call these of the handle's controls
    scene: { design } as unknown as DesignAskHost["scene"],
    year: 2027,
    places: async () => await Promise.resolve([]),
    goTo: async (place) => {
      asked.push(`goTo ${place.x} ${place.y}`);
      await Promise.resolve();
    },
  };
  return {
    asked,
    host,
    load: async (...names: string[]) => {
      await loadPicked(
        host.scene.design,
        names.map((n) => new File([], n))
      );
    },
  };
}

const heights = (answer: Record<string, unknown>) =>
  (answer.entwuerfe as { masse: { hoehe_m: number }; variante?: string }[]).map(
    (e) => `${e.variante ?? ""}${e.masse.hoehe_m}`
  );

test("one design: seen from where one stands, then measured beside it", async () => {
  const s = scene();
  await s.load("turm 48.glb");
  const answer = await askDesign(
    { was: ["masse", "sichtachsen"], varianten: true },
    s.host
  );
  expect(heights(answer)).toEqual(["48"]);
  expect(s.asked).toEqual([
    "standpoint",
    "sight turm 48.glb",
    "goTo 10 20",
    "measure turm 48.glb null",
  ]);
});

test("the sight lines of every variant come before the flight to them", async () => {
  const s = scene();
  await s.load("turm 48.glb", "riegel 12.glb");
  await askDesign({ was: ["masse", "sichtachsen"], varianten: true }, s.host);
  expect(s.asked).toEqual([
    "standpoint",
    "sight turm 48.glb",
    "sight riegel 12.glb",
    "goTo 10 20",
    "measure turm 48.glb null",
    "measure riegel 12.glb null",
  ]);
});

test("two questions of one turn are measured one after the other", async () => {
  const s = scene();
  await s.load("turm 48.glb", "riegel 12.glb");
  const answers = await Promise.all([
    askDesign({ was: ["masse"], varianten: true }, s.host),
    askDesign({ was: ["masse"], varianten: true }, s.host),
  ]);
  expect(answers.map(heights)).toEqual([
    ["A48", "B12"],
    ["A48", "B12"],
  ]);
});

test("the variants are measured in one call, the shown one alone without", async () => {
  const s = scene();
  await s.load("turm 48.glb", "riegel 12.glb");
  const all = await askDesign({ was: ["masse"], varianten: true }, s.host);
  expect(heights(all)).toEqual(["A48", "B12"]);
  const shown = await askDesign({ was: ["masse"] }, s.host);
  expect(heights(shown)).toEqual(["A48"]);
  // the sun's day only where the shade is asked for
  await askDesign({ was: ["schatten"] }, s.host);
  expect(s.asked.at(-1)).toBe("measure turm 48.glb 2027-03-21");
});

test("a variant that does not read holds none of the others back", async () => {
  const s = scene();
  await s.load("turm 48.glb", "bad.glb", "riegel 12.glb");
  const answer = await askDesign(
    { was: ["masse", "sichtachsen"], varianten: true },
    s.host
  );
  expect(heights(answer)).toEqual(["A48", "C12"]);
  expect(answer.hinweise).toContain("1 weitere Varianten sind nicht gemessen.");
  expect(variantsState().error).toBe("Die Datei ließ sich nicht lesen.");
});

test("under today's city the design is brought in for the measuring", async () => {
  const s = scene();
  await s.load("turm 48.glb");
  await showVariant(s.host.scene.design, "today");
  const answer = await askDesign({ was: ["masse"] }, s.host);
  expect(heights(answer)).toEqual(["48"]);
  expect(answer.entwuerfe).toMatchObject([
    { steht_gerade_in_der_stadt: false },
  ]);
  expect(await s.host.scene.design.status()).toMatchObject({ shown: false });
});

test("what cannot be measured is said, and nothing is left busy", async () => {
  const s = scene();
  const none = await askDesign({ was: ["masse"] }, s.host);
  expect(none).toEqual({ ok: false, hinweis: "Es ist kein Entwurf geladen." });
  await s.load("turm 48.glb", "weg 1.glb");
  const wrong = await askDesign(
    { was: ["masse"], datum: "2027-02-30" },
    s.host
  );
  expect(wrong.ok).toBe(false);
  const changed = await askDesign({ was: ["masse"], varianten: true }, s.host);
  // why is the bar's to say: a reader's words may name a file
  expect(changed.hinweis).toContain("nicht gelungen");
  expect(JSON.stringify(changed)).not.toContain("geheim");
  expect(variantsState()).toMatchObject({
    busy: false,
    error: "geheim.bin fehlt.",
  });
});

test("a question stopped while it is measured ends, and the next is answered", async () => {
  const s = scene();
  await s.load("lang 1.glb", "turm 48.glb");
  const aborter = new AbortController();
  const long = askDesign(
    { was: ["masse"], varianten: true },
    { ...s.host, signal: aborter.signal }
  );
  while (!s.asked.some((a) => a.startsWith("measure"))) {
    await Promise.resolve();
  }
  aborter.abort();
  await expect(long).rejects.toThrow();
  expect(variantsState()).toMatchObject({ busy: false, error: null });
  await s.load("turm 48.glb");
  expect(heights(await askDesign({ was: ["masse"] }, s.host))).toEqual(["48"]);
});

test("a stopped question measures nothing more", async () => {
  const s = scene();
  await s.load("turm 48.glb");
  const stopped = askDesign(
    { was: ["masse"] },
    { ...s.host, signal: AbortSignal.abort() }
  );
  await expect(stopped).rejects.toThrow();
  expect(s.asked.some((a) => a.startsWith("measure"))).toBe(false);
});
