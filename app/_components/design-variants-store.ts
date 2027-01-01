/**
 * The *Entwurf* panel's variants (lib/city/design-variants.ts), kept in
 * the page: the picked files as the browser's handles to them (a file
 * picked from disk is read again when it is switched to, not held), where
 * each was left, its title once read, and the comparison of their sight
 * lines. One of them is in the scene at a time (ADR 0054): which one, the
 * scene's status says. The store outlives the panel, which goes while a
 * variant loads and when the sidebar closes.
 */
import { useSyncExternalStore } from "react";
import type { DesignPlacement } from "@/lib/city/design-placement";
import type { SightLine, SightPlace } from "@/lib/city/design-sight";
import { variantGroups } from "@/lib/city/design-variants";
import type { KeptPlace } from "./design-layer";
import type { CityWalkHandle } from "./scene-client";
import { errorMessage } from "./scene-protocol";

type Controls = CityWalkHandle["design"];

export interface DesignVariant {
  /** the design's file, and its placement file where one was picked */
  files: File[];
  /** where it stood when another took its place, null until then */
  kept: KeptPlace | null;
  /** its title, from its brief, once it was loaded */
  title: string | null;
}

interface VariantsState {
  list: DesignVariant[];
  /** a switch or a comparison is running */
  busy: boolean;
  /** why the last one failed, in words */
  error: string | null;
  /** each variant's sight lines from one standpoint, null until asked */
  compared: SightLine[][] | null;
}

const EMPTY: VariantsState = {
  list: [],
  busy: false,
  error: null,
  compared: null,
};
let state = EMPTY;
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
 *  in the city (`loaded`). */
export const designsLoaded = (loaded: boolean): number =>
  loaded ? Math.max(1, state.list.length) : 0;

export function useVariants(): VariantsState {
  return useSyncExternalStore(subscribe, variantsState, () => EMPTY);
}

export function clearVariants(): void {
  setState(EMPTY);
}

/** Which of `list` the design named `name` is, -1 for none. */
export function variantAt(
  list: readonly DesignVariant[],
  name: string | undefined
): number {
  return list.findIndex((v) => v.files[0].name === name);
}

const patched = (k: number, patch: Partial<DesignVariant>) =>
  state.list.map((v, i) => (i === k ? { ...v, ...patch } : v));

/** Loads variant `k`, where it was left if it was, and takes its title.
 *  One whose file names no place goes where the one before it stood
 *  (`stead`): variants are compared on one plot. */
async function load(
  c: Controls,
  k: number,
  stead: DesignPlacement | null = null
): Promise<void> {
  const { files, kept } = state.list[k];
  await c.load(files, kept, stead);
  const status = await c.status();
  setState({ list: patched(k, { title: status?.brief?.title ?? null }) });
}

/** Puts variant `k` in the city: the one there keeps where it stands. */
async function put(c: Controls, k: number): Promise<void> {
  const status = await c.status();
  const shown = variantAt(state.list, status?.name);
  if (k === shown || !state.list[k]) {
    return;
  }
  if (status && shown !== -1) {
    const { placement, scale, source } = status;
    setState({ list: patched(shown, { kept: { placement, scale, source } }) });
  }
  await load(c, k, status?.placement);
}

/** Says in the panel why a switch or a comparison failed. */
export function sayFailed(error: unknown): void {
  setState({ error: errorMessage(error).message });
}

/** `work` with the variants to itself, null where another switch or
 *  comparison has them. Its failure is the caller's to say. */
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

/** The same for the panel. */
const run = async (work: () => Promise<void>): Promise<void> => {
  await holdVariants(work).catch(sayFailed);
};

/** Loads the picked files: several whole designs as variants, the first
 *  in the city; else the one design they are. */
export async function loadPicked(c: Controls, files: File[]): Promise<void> {
  const groups = variantGroups(files);
  setState({
    ...EMPTY,
    list: (groups ?? []).map((g) => ({ files: g, kept: null, title: null })),
  });
  await (groups ? load(c, 0) : c.load(files));
}

export async function showVariant(c: Controls, k: number): Promise<void> {
  await run(async () => await put(c, k));
}

/** `visit` with each of the first `most` variants in the city in turn, the
 *  one there now first and again at the end, whatever came between; for
 *  one that holds them (`holdVariants`). Ends where other files are picked
 *  meanwhile. */
export async function eachVariant<T>(
  c: Controls,
  visit: (k: number, shown: boolean) => Promise<T>,
  most = state.list.length
): Promise<T[]> {
  const status = await c.status();
  const { list } = state;
  const still = (k: number) => state.list[k]?.files === list[k].files;
  const start = Math.max(0, variantAt(list, status?.name));
  const rest = [...list.keys()].filter((k) => k !== start);
  const out: T[] = [];
  const at = new Map<number, T>();
  try {
    for (const k of [start, ...rest].slice(0, most)) {
      if (!still(k)) {
        throw new Error("Es wurden andere Dateien geladen.");
      }
      await put(c, k);
      at.set(k, await visit(k, k === start));
    }
  } finally {
    if (still(start)) {
      await put(c, start);
    }
  }
  for (const k of [...at.keys()].toSorted((a, b) => a - b)) {
    out.push(at.get(k) as T);
  }
  return out;
}

/** Every variant's sight lines to `places` from where one stands now. */
export async function compareVariants(
  c: Controls,
  places: () => Promise<SightPlace[]>
): Promise<void> {
  await run(async () => {
    const known = await places();
    const eye = await c.standpoint();
    const compared = await eachVariant(
      c,
      async () => await c.sightLines(known, eye)
    );
    setState({ compared });
  });
}
