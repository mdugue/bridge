/**
 * The designs picked together (lib/city/design-variants.ts), kept in the
 * page: the picked files as the browser's handles to them, what each says
 * of itself once it was read, and where it was left. One of them is in the
 * scene at a time (ADR 0054), or none (*Heute*): which one, the scene's
 * status says. On a desktop the scene reads the others while the first is
 * looked at and keeps them, so a switch is at once; where it keeps none (a
 * phone) a switch reads the file again. The store outlives the panel and
 * the bar over the picture, which both read it.
 */
import { useSyncExternalStore } from "react";
import type { DesignBrief } from "@/lib/city/design-brief";
import { variantGroups } from "@/lib/city/design-variants";
import type { DesignSummary, KeptPlace } from "./design-layer";
import type { CityWalkHandle } from "./scene-client";
import { errorMessage } from "./scene-protocol";

type Controls = CityWalkHandle["design"];

export interface DesignVariant {
  /** the design's file, and its placement file where one was picked */
  files: File[];
  /** where it stood when another took its place, null until then */
  kept: KeptPlace | null;
  /** what its file says of itself, null until it was read, or nothing */
  brief: DesignBrief | null;
  /** its extent (m), null until it was read */
  size: DesignSummary["size"] | null;
}

/** What the picture shows of them: a variant, or the city as it is. */
export type VariantPick = number | "today";

interface VariantsState {
  list: DesignVariant[];
  /** they are being worked with: a pick being loaded, a switch */
  busy: boolean;
  /** the others are being read while the first is looked at */
  reading: boolean;
  /** what the visitor last asked to see, until it is there */
  wanted: VariantPick | null;
  /** why the last switch failed, in words */
  error: string | null;
}

const EMPTY: VariantsState = {
  list: [],
  busy: false,
  reading: false,
  wanted: null,
  error: null,
};
let state = EMPTY;
/** counts what the visitor asked to see (`leafThrough` ends at the next) */
let asked = 0;
/** the variant being read ahead, for a switch to it to wait for */
let ahead: { files: File[]; done: Promise<void> } | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setState(patch: Partial<VariantsState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export const variantsState = (): VariantsState => state;

/** How many designs a question can ask about: the variants, or the one
 *  that is loaded. */
export const designsLoaded = (loaded: boolean): number =>
  loaded ? Math.max(1, state.list.length) : 0;

export function useVariants(): VariantsState {
  return useSyncExternalStore(subscribe, variantsState, () => EMPTY);
}

export function clearVariants(): void {
  setState({ ...EMPTY, busy: state.busy });
}

/** Which of `list` the design named `name` is, -1 for none. */
export function variantAt(
  list: readonly DesignVariant[],
  name: string | undefined
): number {
  return list.findIndex((v) => v.files[0].name === name);
}

/** Notes something of the variant picked as `files`, if it still is one. */
function note(files: File[], patch: Partial<DesignVariant>): void {
  setState({
    list: state.list.map((v) => (v.files === files ? { ...v, ...patch } : v)),
  });
}

/** Puts variant `k` in the city: at once where the scene kept it, else
 *  read again and set where it was left. The one there keeps its place.
 *  The one design without variants comes back from *Heute*. */
async function put(c: Controls, k: number): Promise<void> {
  const next = state.list.at(k);
  if (!next) {
    await c.setShown(true);
    return;
  }
  const { files } = next;
  const status = await c.status();
  const before = state.list.at(variantAt(state.list, status?.name));
  if (status && before && before.files !== files) {
    const { placement, scale, source } = status;
    note(before.files, { kept: { placement, scale, source } });
  }
  if (ahead?.files === files) {
    await ahead.done;
  }
  if (await c.show(files[0].name)) {
    return;
  }
  await c.load(files, next.kept);
  const read = await c.status();
  note(files, { brief: read?.brief ?? null, size: read?.size ?? null });
}

/** Says at the switch why it failed. */
export function sayFailed(error: unknown): void {
  setState({ error: errorMessage(error).message });
}

/** `work` with the variants to itself, null where something else has them.
 *  Its failure is the caller's to say. */
export async function holdVariants<T>(
  work: () => Promise<T>
): Promise<T | null> {
  if (state.busy) {
    return null;
  }
  setState({ busy: true, error: null });
  try {
    return await work();
  } finally {
    setState({ busy: false });
  }
}

/** `visit` with up to `most` of the designs in the city in turn, the one
 *  there now (under *Heute*: there last) first; at the end the picture
 *  shows what it did before, whatever came between. For one that holds them
 *  (`holdVariants`). `k`: which of the variants, `stood`: it was in the
 *  picture already. What the visits gave comes in the variants' order. */
export async function eachDesign<T>(
  c: Controls,
  most: number,
  visit: (k: number, stood: boolean) => Promise<T>
): Promise<T[]> {
  const { list } = state;
  const status = await c.status();
  const shown = status?.shown === true;
  const first = Math.max(0, variantAt(list, status?.name));
  const others = [...list.keys()].filter((k) => k !== first);
  // (held, they can only be removed)
  const still = () => state.list.length === list.length;
  const seen: { k: number; out: T }[] = [];
  try {
    for (const k of [first, ...others].slice(0, most)) {
      if (!still()) {
        throw new Error("Die Entwürfe wurden entfernt.");
      }
      await put(c, k);
      seen.push({ k, out: await visit(k, shown && k === first) });
    }
  } finally {
    if (still()) {
      await put(c, first);
      if (!shown) {
        await c.setShown(false);
      }
    }
  }
  return seen.toSorted((a, b) => a.k - b.k).map(({ out }) => out);
}

/** Reads the others one after another while the first is looked at; one
 *  that does not read says so when it is switched to. */
async function readAhead(c: Controls): Promise<void> {
  const picked = state.list.map((v) => v.files);
  const current = () => state.list.at(0)?.files === picked.at(0);
  setState({ reading: picked.length > 1 });
  for (const files of picked.slice(1)) {
    if (!state.list.some((v) => v.files === files && v.size === null)) {
      continue;
    }
    const read = async () => {
      try {
        const summary = await c.prepare(files);
        if (summary) {
          note(files, { brief: summary.brief, size: summary.size });
        }
      } catch {
        // (said when it is asked for)
      }
    };
    const done = read();
    ahead = { files, done };
    await done;
    ahead = null;
  }
  // (other files picked meanwhile are read by their own)
  if (current()) {
    setState({ reading: false });
  }
}

/** Loads the picked files: several whole designs as variants, the first
 *  in the city; else the one design they are. Rejects where the designs are
 *  being worked with: a question may be measuring them. */
export async function loadPicked(c: Controls, files: File[]): Promise<void> {
  const groups = variantGroups(files) ?? [];
  const held = await holdVariants(async () => {
    setState({
      list: groups.map((g) => ({
        files: g,
        kept: null,
        brief: null,
        size: null,
      })),
      wanted: null,
    });
    // (none of them is one of these, whatever its name)
    await c.setFamily([]);
    await (groups.length > 0 ? put(c, 0) : c.load(files));
    await c.setFamily(groups.map(([file]) => file.name));
    return true;
  });
  if (!held) {
    throw new Error(
      "Gerade wird ein Entwurf geladen oder gemessen. Versuch es gleich noch einmal."
    );
  }
  void readAhead(c);
}

/** Shows variant `pick` or the city as it is today. Who leafs through
 *  them quickly sees the last one asked for, not each on the way. */
export async function showVariant(
  c: Controls,
  pick: VariantPick
): Promise<void> {
  const under = state.wanted !== null;
  asked += 1;
  setState({ wanted: pick });
  if (under) {
    return;
  }
  const work = async () => {
    let next = state.wanted;
    while (next !== null) {
      await (next === "today" ? c.setShown(false) : put(c, next));
      next = state.wanted === next ? null : state.wanted;
    }
  };
  await holdVariants(work).catch(sayFailed);
  setState({ wanted: null });
}

/** Shows one after another what is not `known` yet, waiting until it is,
 *  then `pick` again: how a phone, which holds one, compares them all. It
 *  ends early where the visitor picks something meanwhile. */
export async function leafThrough(
  c: Controls,
  pick: VariantPick,
  known: {
    has: (name: string) => boolean;
    wait: (name: string) => Promise<void>;
  }
): Promise<void> {
  for (const [k, { files }] of state.list.entries()) {
    const [{ name }] = files;
    if (known.has(name)) {
      continue;
    }
    const shown = showVariant(c, k);
    const mine = asked;
    await shown;
    await known.wait(name);
    if (asked !== mine) {
      return;
    }
  }
  await showVariant(c, pick);
}
