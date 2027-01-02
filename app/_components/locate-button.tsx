"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { cn } from "cn";
import { arrivalHref, placementOf, siteHolding } from "@/lib/city/geolocation";
import { EYE_HEIGHT } from "@/lib/city/pose";
import { HUD_GLASS } from "./hud-glass";
import { useOtherSites, useSite } from "./site-context";
import type { CityWalkHandle } from "./scene-client";
import {
  canLocate,
  describeFailure,
  describePlacement,
  locateMe,
} from "./locate-me";
import type { Offsite } from "./locate-me";
import { useOnce } from "./use-once";

/** How long the result line stays up (ms). */
const MESSAGE_MS = 5000;

/** Shows a one-line HUD message; `sticky` keeps it until the next one. */
export type Say = (text: string, sticky?: boolean) => void;

/**
 * The one result line the location controls share. Lives in CityWalk, not
 * in a button, so an answer still shows when the overlays step aside for the
 * sidebar mid-fix.
 */
export function useHudMessage(): {
  clear: () => void;
  message: string | null;
  say: Say;
} {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback<Say>((text, sticky = false) => {
    clearTimeout(timer.current);
    setMessage(text);
    if (!sticky) {
      timer.current = setTimeout(() => setMessage(null), MESSAGE_MS);
    }
  }, []);
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setMessage(null);
  }, []);
  return { clear, message, say };
}

/**
 * "Locate me": finds the player in the real world and drops them there,
 * standing on the ground and facing the way the phone points. `say` reports
 * how it went — how precise the fix is, or why it failed. A fix off the site
 * gets more than a line: it sets `offsite`, which opens a dialog offering
 * where to go instead (locate-offsite-dialog.tsx), and clears the line.
 */
export function useLocateMe(
  handleRef: RefObject<CityWalkHandle | null>,
  hud: { clear: () => void; say: Say }
) {
  const { clear, say } = hud;
  const available = useOnce(canLocate);
  const [locating, setLocating] = useState(false);
  const [offsite, setOffsite] = useState<Offsite | null>(null);
  const dismissOffsite = useCallback(() => setOffsite(null), []);
  const site = useSite();
  const others = useOtherSites();
  const { epsg } = site.provider;

  const locate = useCallback(() => {
    if (locating) {
      return;
    }
    setLocating(true);
    say("Standort wird bestimmt …", true);
    // Called synchronously from the click: locateMe asks for the compass
    // before its first await, while the gesture still counts (iOS).
    const place = (fix: Awaited<ReturnType<typeof locateMe>>) => {
      const h = handleRef.current;
      if (!h) {
        return;
      }
      const placement = placementOf(fix, epsg, h.terrainBounds);
      if (placement.kind !== "inside") {
        clear();
        // in another city this deployment serves: offer to go there
        const there = siteHolding(fix, others);
        setOffsite(
          there
            ? {
                ...placement,
                elsewhere: { href: arrivalHref(there.id, fix), site: there },
              }
            : placement
        );
        return;
      }
      const now = h.getCameraState();
      h.placeAt({
        epsg: { x: placement.epsgX, y: placement.epsgY },
        aboveGround: EYE_HEIGHT,
        headingDeg: placement.headingDeg ?? now.headingDeg,
        pitchDeg: 0,
        fov: now.fov,
        mode: "walk",
      });
      say(describePlacement(placement, site.label));
    };
    const run = async () => {
      try {
        place(await locateMe());
      } catch (error) {
        say(describeFailure(error));
      }
      setLocating(false);
    };
    void run();
  }, [clear, epsg, handleRef, locating, others, say, site.label]);

  return { available, dismissOffsite, locate, locating, offsite };
}

/** The one-line result under the top edge. */
export const LocateMessage = ({ message }: { message: string | null }) => {
  if (!message) {
    return null;
  }
  return (
    <output
      aria-live="polite"
      className={cn(
        "pointer-events-none absolute top-24 left-1/2 peer-data-designs/designs:top-49 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-xl px-3 py-1 text-center text-[11px]",
        HUD_GLASS
      )}
    >
      {message}
    </output>
  );
};
