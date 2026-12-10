/**
 * Which places the HUD names to the scene for its stand-ins (ADR 0065,
 * lib/city/stand-ins.ts): what is picked, what the last answer showed, the
 * stops of the walk under way and the site's landmarks. Pure: the page's
 * stores go in, one list comes out, each place with a key that stays the
 * same while the thing does.
 */
import type { Landmark } from "./landmarks";
import type { StandInPlace } from "./stand-ins";

/** A pick as the page knows it: its card's title and where it stands. */
export interface PickedPlace {
  title: string;
  x: number;
  y: number;
  z?: number;
  h?: number;
  r?: number;
}

/** A place an answer showed (ask-scene-tools.ts `AskPlace`). */
export interface NamedPlace {
  name: string;
  x: number;
  y: number;
  z?: number;
  h?: number;
  r?: number;
}

/** A walk's stop: what the eye looks at there. */
export interface StopPlace {
  title: string;
  /** site CRS x, y and the height looked at (m a.s.l.) */
  at: readonly [number, number, number];
}

export interface StandInSources {
  picks: readonly PickedPlace[];
  answer: readonly NamedPlace[];
  stops: readonly StopPlace[];
  landmarks: readonly Landmark[];
}

/** A place's key from its point: the same thing, the same key. */
const at = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;

/** Every place to stand in for, in no order (the scene keeps the ones in
 *  view, picks first). */
export function standInPlaces(sources: StandInSources): StandInPlace[] {
  const places: StandInPlace[] = [];
  for (const p of sources.picks) {
    places.push({
      key: `pick:${at(p.x, p.y)}`,
      kind: "pick",
      label: p.title,
      x: p.x,
      y: p.y,
      z: p.z,
      h: p.h,
      r: p.r,
    });
  }
  for (const p of sources.answer) {
    places.push({
      key: `answer:${at(p.x, p.y)}`,
      kind: "answer",
      label: p.name,
      x: p.x,
      y: p.y,
      z: p.z,
      h: p.h,
      r: p.r,
    });
  }
  for (const [i, stop] of sources.stops.entries()) {
    const [x, y, z] = stop.at;
    places.push({
      key: `stop:${i}`,
      kind: "stop",
      label: `${i + 1}. ${stop.title}`,
      x,
      y,
      // the point looked at itself: no height above it
      z,
      h: 0,
    });
  }
  for (const l of sources.landmarks) {
    places.push({
      key: `landmark:${l.id}`,
      kind: "landmark",
      label: l.name,
      x: l.x,
      y: l.y,
      h: l.h,
    });
  }
  return places;
}
