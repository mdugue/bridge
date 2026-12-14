/**
 * `useOnce`: a value made once for a component's life. (The hole in the
 * destructuring: react/hook-use-state asks for a setter's place.)
 * `useLatch`: whether something has been true yet.
 */
import { useState } from "react";

/** A value made once for the component's life, which useMemo does not
 *  promise: React may drop a memo's cache. */
export function useOnce<T>(init: () => T): T {
  const [value, ,] = useState(init);
  return value;
}

/** True from the first render `on` is, for the component's life: what
 *  mounts a lazy dialog at its first open and keeps it to fade out. */
export function useLatch(on: boolean): boolean {
  const [latched, setLatched] = useState(false);
  if (on && !latched) {
    setLatched(true);
  }
  return on || latched;
}
