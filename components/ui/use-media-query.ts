/** Whether a media query matches, kept live for React. */
import { useCallback, useSyncExternalStore } from "react";

/** Narrow, or low under a finger: a phone held sideways is still one. */
const MOBILE_QUERY =
  "(max-width: 767px), (pointer: coarse) and (max-height: 36rem)";

const lists = new Map<string, MediaQueryList>();

/** One list per query for the page's life: a snapshot asks it, it is
 *  not made again. */
function listOf(query: string): MediaQueryList {
  let list = lists.get(query);
  if (!list) {
    list = window.matchMedia(query);
    lists.set(query, list);
  }
  return list;
}

/** False on the server and for the first client render's hydration. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = listOf(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => listOf(query).matches,
    () => false
  );
}

/** Whether the page is a phone's. */
export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_QUERY);
}
