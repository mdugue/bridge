/**
 * The places *Frag die Stadt*'s last answer showed (`showPlaces`), kept
 * for the stand-ins over the canvas (stand-ins.tsx, ADR 0064): what an
 * answer named stays reachable by keyboard while it is in view. One
 * page-wide list, replaced by the next answer.
 */
import { useSyncExternalStore } from "react";
import type { AskPlace } from "./ask-scene-tools";

let places: readonly AskPlace[] = [];
const listeners = new Set<() => void>();

/** The answer's places, replacing the last answer's. */
export function setShownPlaces(next: readonly AskPlace[]): void {
  places = next;
  for (const listener of listeners) {
    listener();
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const current = () => places;

/** The answer's places; the caller re-renders when they change. */
export function useShownPlaces(): readonly AskPlace[] {
  return useSyncExternalStore(subscribe, current, current);
}
