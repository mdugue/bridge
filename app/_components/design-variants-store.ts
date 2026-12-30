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

/** Loads variant `k`, where it was left if it was, and takes its title. */
async function load(c: Controls, k: number): Promise<void> {
  const { files, kept } = state.list[k];
  await c.load(files, kept);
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
  await load(c, k);
}

/** One switch or comparison at a time, its failure said in the panel. */
async function run(work: () => Promise<void>): Promise<void> {
  setState({ busy: true, error: null });
  try {
    await work();
  } catch (error) {
    setState({ error: errorMessage(error).message });
  }
  setState({ busy: false });
}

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

/** Every variant's sight lines to `places` from where one stands now, the
 *  one in the city first and again at the end. */
export async function compareVariants(
  c: Controls,
  places: () => Promise<SightPlace[]>
): Promise<void> {
  await run(async () => {
    const known = await places();
    const eye = await c.standpoint();
    const status = await c.status();
    const start = Math.max(0, variantAt(state.list, status?.name));
    const others = [...state.list.keys()].filter((k) => k !== start);
    const compared: SightLine[][] = [];
    for (const k of [start, ...others]) {
      await put(c, k);
      compared[k] = await c.sightLines(known, eye);
    }
    await put(c, start);
    setState({ compared });
  });
}
