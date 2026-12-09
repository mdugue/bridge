import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import nodePath from "node:path";
import { weighAnswer } from "../lib/city/ask-evidence";
import {
  KONSERVE_DIR,
  KONSERVE_FILE,
  konserveProblems,
} from "../lib/city/konserve";
import type { KonserveFile } from "../lib/city/konserve";
import {
  WIKIDATA_FACTS_FILE,
  WIKIDATA_PROPERTIES,
} from "../lib/city/stadtwissen";
import type { WikidataFile, WikidataProperty } from "../lib/city/stadtwissen";
import { siteDataDir } from "../lib/city/tile";
import { SITES } from "../sites";

/**
 * Every committed Konserve (lib/city/konserve.ts, ADR 0056) is checked
 * against the facts it rests on: well formed, every landmark it names one
 * the committed Wikidata excerpt holds, and every sentence borne out by
 * those landmarks' facts — a number, a year or a name they hold
 * (`ask-evidence.ts`, the check the card runs on a live answer, here
 * stricter: no sentence may be free of one).
 */
const ROOT = nodePath.join(import.meta.dir, "..");

const sitesWithKonserve = Object.values(SITES).flatMap((site) => {
  const file = nodePath.join(
    ROOT,
    siteDataDir(site),
    KONSERVE_DIR,
    KONSERVE_FILE
  );
  return existsSync(file)
    ? [
        {
          site,
          konserve: JSON.parse(readFileSync(file, "utf-8")) as KonserveFile,
        },
      ]
    : [];
});

test("the reference site has a Konserve", () => {
  expect(sitesWithKonserve.some(({ site }) => site.id === "dresden")).toBe(
    true
  );
});

/** A landmark's facts as `fakten` gives them the model: its name, and
 *  Wikidata's statements under their labels. */
function factsOf(
  wikidata: WikidataFile,
  id: string
): Record<string, unknown> | null {
  const e = wikidata.entities[id];
  if (!e) {
    return null;
  }
  const aussagen: Record<string, string> = {};
  for (const [p, values] of Object.entries(e.claims ?? {})) {
    const label = WIKIDATA_PROPERTIES[p as WikidataProperty];
    if (label && values && values.length > 0) {
      aussagen[label] = values.map((v) => v.v).join("; ");
    }
  }
  return { name: e.label, aussagen };
}

for (const { site, konserve } of sitesWithKonserve) {
  const wikidataPath = nodePath.join(
    ROOT,
    siteDataDir(site),
    WIKIDATA_FACTS_FILE
  );
  const wikidata = JSON.parse(
    readFileSync(wikidataPath, "utf-8")
  ) as WikidataFile;

  describe(`${site.id}'s Konserve`, () => {
    test("is well formed and names its site", () => {
      expect(konserveProblems(konserve)).toEqual([]);
      expect(konserve.site).toBe(site.id);
    });

    test("names only landmarks the Wikidata excerpt holds", () => {
      const unknown = konserve.antworten.flatMap((a) =>
        a.orte
          .filter((id) => !wikidata.entities[id])
          .map((id) => `${a.id}: ${id}`)
      );
      expect(unknown).toEqual([]);
    });

    test("says nothing its landmarks' facts do not bear out", () => {
      const loose = konserve.antworten.flatMap((a) => {
        const sources = a.orte.flatMap((id) => {
          const data = factsOf(wikidata, id);
          return data ? [{ label: "Wikidata", data }] : [];
        });
        return weighAnswer(a.text, sources)
          .flat()
          .filter((s) => s.standing !== "belegt")
          .map((s) => `${a.id}: ${s.standing}: ${s.text.trim()}`);
      });
      expect(loose).toEqual([]);
    });
  });
}
