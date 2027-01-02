/**
 * The reference places of the street-photo check (qa/street/): each
 * snapshot is one the shot harness can boot at, and the README's table and
 * the folder name the same places.
 */
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import nodePath from "node:path";
import { parseSnapshot } from "../lib/city/snapshot";

const DIR = nodePath.join(import.meta.dir, "..", "qa", "street");
const names = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -".json".length))
  .sort();

test("every reference place is a snapshot with a place on the map", () => {
  for (const name of names) {
    const parsed = parseSnapshot(
      readFileSync(nodePath.join(DIR, `${name}.json`), "utf-8")
    );
    expect(parsed.ok && parsed.snapshot.camera.epsg, name).toBeTruthy();
  }
});

test("the README describes exactly the places in the folder", () => {
  const readme = readFileSync(nodePath.join(DIR, "README.md"), "utf-8");
  const rows = [...readme.matchAll(/^\| `(?<name>street-[\w-]+)` \|/gmu)].map(
    (m) => m.groups?.name ?? ""
  );
  expect(rows.sort()).toEqual(names);
});
