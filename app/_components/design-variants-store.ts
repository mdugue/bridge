/**
 * The *Entwurf* panel's variants (lib/city/design-variants.ts), kept in
 * the page: the picked files as the browser's handles to them (a file
 * picked from disk is read again when it is switched to, not held), each
 * variant's placement where it was moved, its title once read. One of
 * them is in the scene at a time (ADR 0054); the store outlives the panel
 * so that closing the sidebar keeps the list.
 */
import { useSyncExternalStore } from "react";
import type { SightLine } from "@/lib/city/design-sight";

export interface DesignVariant {
  /** the main file's name */
  file: string;
  files: File[];
  /** its placement file's text where it was moved by hand, else null */
  placement: string | null;
  /** its title, from its brief, once it was loaded */
  title: string | null;
}

export interface VariantsState {
  list: DesignVariant[];
  active: number;
  /** each variant's sight lines from one standpoint, by index (the
   *  comparison), null until asked */
  compared: (SightLine[] | null)[] | null;
}

const EMPTY: VariantsState = { list: [], active: 0, compared: null };
let state = EMPTY;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function variantsState(): VariantsState {
  return state;
}

export function setVariantsState(next: VariantsState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

export function clearVariants(): void {
  setVariantsState(EMPTY);
}

export function useVariants(): VariantsState {
  return useSyncExternalStore(subscribe, variantsState, () => EMPTY);
}

/** The files to load a variant from: its own, its placement where it was
 *  moved in place of the one picked with it. */
export function variantFiles(variant: DesignVariant): File[] {
  if (!variant.placement) {
    return variant.files;
  }
  const stem = variant.file.replace(/\.[^.]+$/u, "");
  return [
    ...variant.files.filter((f) => !/\.json$/iu.test(f.name)),
    new File([variant.placement], `${stem}.lage.json`, {
      type: "application/json",
    }),
  ];
}
