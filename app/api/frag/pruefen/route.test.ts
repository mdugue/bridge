import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { knowledgeOf } from "@/lib/city/ask-knowledge";
import type { QaCase } from "@/lib/city/ask-qa";
import type { StadtwissenIndex, WissenTile } from "@/lib/city/stadtwissen";

const INDEX: StadtwissenIndex = {
  epsg: 25_833,
  site: "dresden",
  sources: {},
  tiles: [{ id: "t", file: "t.json" }],
  landmarks: [
    {
      id: "Q157229",
      name: "Frauenkirche",
      tile: "t",
      x: 411_803,
      y: 5_656_355,
      z: 113,
      h: 94,
      links: 48,
      objects: [],
      facts: { label: "Frauenkirche", claims: {} },
    },
  ],
};
const TILE: WissenTile = { tile: "t", monuments: [], buildings: [] };

// the twin as a fixture: the build's copy is not here in a unit run
await mock.module("../knowledge", () => ({
  siteKnowledge: async (site: string) =>
    site === "dresden" ? knowledgeOf(INDEX, [TILE]) : null,
}));

const { POST } = await import("./route");

const post = async (body: unknown) =>
  await POST(
    new Request("http://localhost/api/frag/pruefen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );

/** The body of an answer to `body`. */
const postJson = async (body: unknown): Promise<unknown> => {
  const res = await post(body);
  return await res.json();
};

/** The status of the answer to `body`. */
const statusOf = async (body: unknown): Promise<number> => {
  const res = await post(body);
  return res.status;
};

beforeAll(() => {
  process.env.FRAG_FAKE = "1";
});
afterAll(() => {
  delete process.env.FRAG_FAKE;
});

test("plans the cases, asks one with the scripted model and judges it", async () => {
  const plan = (await postJson({ art: "plan", site: "dresden", orte: 2 })) as {
    faelle: QaCase[];
  };
  expect(plan.faelle.length).toBeGreaterThan(4);
  // the scripted model asks the view for a question "vor mir"
  const c = plan.faelle.find((f) => f.question.includes("vor mir"));
  expect(c).toBeDefined();
  const res = await post({
    art: "fall",
    site: "dresden",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    token: "",
    fall: c,
  });
  expect(res.status).toBe(200);
  const { antwort } = (await res.json()) as {
    antwort: { calls: { name: string }[]; text: string };
  };
  // was_ist_da answered on the server: the answer goes on to its text
  expect(antwort.calls.map((x) => x.name)).toContain("was_ist_da");
  expect(antwort.text).toContain("Testantwort");
  // the verdict in a request of its own
  const judged = await post({
    art: "urteil",
    site: "dresden",
    provider: "anthropic",
    model: "claude-opus-5-6",
    token: "",
    fall: c,
    antwort,
  });
  const { urteil } = (await judged.json()) as { urteil: { urteil: string } };
  expect(urteil.urteil).toBe("behalten");
});

test("asks about a design of known measures and checks the answer itself", async () => {
  const base = {
    art: "norm",
    site: "dresden",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    token: "",
  };
  const answer = async (norm: string) => {
    const { norm: done } = (await postJson({ ...base, norm })) as {
      norm: { faults: string[]; text: string };
    };
    return done;
  };
  // the scripted model measures and says height and area
  expect(await answer("hoehe")).toMatchObject({
    faults: [],
    text: "Testantwort, gemessen am geladenen Entwurf: 30 m hoch, 200 m² Grundfläche.",
  });
  // and not the sides
  const sides = await answer("seiten");
  expect(sides.faults).toEqual(["Länge 40 m fehlt", "Breite 30 m fehlt"]);
  expect(await statusOf({ ...base, norm: "atlantis" })).toBe(400);
});

test("refuses a model the provider does not offer, a broken case or answer", async () => {
  const base = {
    art: "fall",
    site: "dresden",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    token: "",
  };
  expect(await statusOf({ ...base, model: "gpt-6-luna" })).toBe(400);
  expect(await statusOf({ ...base, fall: { id: "x" } })).toBe(400);
  const plan = (await postJson({ art: "plan", site: "dresden", orte: 1 })) as {
    faelle: QaCase[];
  };
  expect(
    await statusOf({
      ...base,
      art: "urteil",
      fall: plan.faelle[0],
      antwort: { text: "x".repeat(9000), calls: [] },
    })
  ).toBe(400);
  expect(await statusOf({ art: "plan", site: "atlantis" })).toBe(404);
});

test("a body that is no object is refused, not crashed on", async () => {
  expect(await statusOf(null)).toBe(400);
  expect(await statusOf("dresden")).toBe(400);
});
