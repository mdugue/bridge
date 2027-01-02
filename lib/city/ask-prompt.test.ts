import { expect, test } from "bun:test";
import { askSystemPrompt } from "./ask-prompt";
import type { AskPromptSite } from "./ask-prompt";

const SITE: AskPromptSite = { epsg: 25_833, label: "Dresden", layers: [] };
const TODAY = new Date(2026, 9, 31, 12);

test("the prompt names the site, the date and the rules", () => {
  const prompt = askSystemPrompt(SITE, TODAY);
  expect(prompt).toContain("Dresden");
  expect(prompt).toContain("EPSG:25833");
  expect(prompt).toContain("31. Oktober 2026");
  expect(prompt).toContain("Legenden erzählst du als Legenden");
  expect(prompt).toContain("`zeige`");
});

test("sources are the card's marks, unless the answer is heard", () => {
  const seen = askSystemPrompt(SITE, TODAY);
  expect(seen).toContain("Der erste Satz beantwortet die Frage");
  expect(seen).toContain("sagst du nur auf Nachfrage");
  const heard = askSystemPrompt(SITE, TODAY, true);
  expect(heard).toContain("Nenn einmal, woher sie stammen");
  expect(heard).not.toContain("Quellen-Zeichen");
});

test("the city's layers are named for setLayer, or that it has none", () => {
  const none = askSystemPrompt(SITE, TODAY);
  expect(none).toContain("keine Datenebenen");
  expect(none).toContain("`bediene`");

  const some = askSystemPrompt(
    {
      ...SITE,
      layers: [{ key: "tramLayer", label: "Bahnen", description: "Fahrplan" }],
    },
    TODAY
  );
  expect(some).toContain("tramLayer");
  expect(some).not.toContain("keine Datenebenen");
});
