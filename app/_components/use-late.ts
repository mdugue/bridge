import { useEffect, useState } from "react";

/**
 * Whether `active` has lasted `delayMs`: for a notice that a quick spell
 * should not flash up. False again as soon as it ends.
 */
export function useLate(active: boolean, delayMs: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = active ? setTimeout(() => setLate(true), delayMs) : undefined;
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [active, delayMs]);
  return active && late;
}
