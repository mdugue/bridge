/**
 * Which places the HUD names to the scene for its stand-ins (ADR 0065,
 * lib/city/stand-ins.ts): what is picked, what the last answer showed, the
 * stops of the walk under way and the site's landmarks. Pure: the page's
 * stores go in, one list comes out, each place with a key that stays the
 * same while the thing does.
 */
import type { Landmark } from "./landmarks";
import type { StandInPlace } from "./stand-ins";

/** A pick as the page knows it: its card's title, where it stands and
 *  its index in the selection. */
export interface PickedPlace {
  pick: number;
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

/** A loaded design: its anchor (site CRS), its base, height and the
 *  radius of its footprint (m). */
export interface DesignPlace {
  name: string;
  east: number;
  north: number;
  base: number;
  height: number;
  r: number;
}

export interface StandInSources {
  design?: DesignPlace | null;
  picks: readonly PickedPlace[];
  answer: readonly NamedPlace[];
  stops: readonly StopPlace[];
  /** the site's landmarks; with their ground (`z`) and footprint's reach
   *  (`r`, m) where the twin's knowledge has come (wissen-landmarks.ts) */
  landmarks: readonly (Landmark & { r?: number; z?: number })[];
}

/** A place's key from its point and name: the same thing, the same key;
 *  two named at one address, two keys. */
const at = (x: number, y: number, name: string) =>
  `${Math.round(x)},${Math.round(y)}:${name}`;

/** How far round its point a landmark counts as itself where nobody said
 *  (m): the tileset names its point, not its footprint, and a palace's
 *  own front stands that far from its point. */
export const LANDMARK_DEFAULT_R = 80;
/** An answer's place this close to a pick (m) is that pick: `zeige`
 *  selects what it shows, under the card's name. */
const SAME_PLACE_M = 25;

/** Whether a pick is the thing at (x, y): within `reach` of it (m). */
const picked = (
  picks: readonly PickedPlace[],
  x: number,
  y: number,
  reach: (pick: PickedPlace) => number
): boolean => picks.some((q) => Math.hypot(q.x - x, q.y - y) < reach(q));

/** The design's stand-in's key: there is one design at a time. */
export const DESIGN_KEY = "design";

/** A pick's key (the stand-in's, the page's to find it again). */
export const pickKey = (p: PickedPlace) => `pick:${at(p.x, p.y, p.title)}`;

/** Every place to stand in for, in no order (the scene keeps the ones in
 *  view, picks first). */
export function standInPlaces(sources: StandInSources): StandInPlace[] {
  const places: StandInPlace[] = [];
  const { design } = sources;
  if (design) {
    places.push({
      key: DESIGN_KEY,
      kind: "design",
      label: `Entwurf ${design.name}`,
      x: design.east,
      y: design.north,
      z: design.base,
      h: design.height,
      // what a sight line meets within it is the design or what it hides
      r: design.r,
    });
  }
  for (const p of sources.picks) {
    places.push({
      key: pickKey(p),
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
    if (
      picked(sources.picks, p.x, p.y, () => Math.max(SAME_PLACE_M, p.r ?? 0))
    ) {
      continue;
    }
    places.push({
      key: `answer:${at(p.x, p.y, p.name)}`,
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
    // a picked landmark stands in as its pick, under the card's name: its
    // point within the pick's footprint (a block's reach capped, so a
    // neighbour across the square keeps its own)
    const r = l.r ?? LANDMARK_DEFAULT_R;
    const footprint = (q: PickedPlace) =>
      Math.max(SAME_PLACE_M, Math.min(q.r ?? 0, r));
    if (picked(sources.picks, l.x, l.y, footprint)) {
      continue;
    }
    places.push({
      key: `landmark:${l.id}`,
      kind: "landmark",
      label: l.name,
      x: l.x,
      y: l.y,
      z: l.z,
      h: l.h,
      r,
    });
  }
  // one key, one place: a namesake at one address is one thing
  const keys = new Set<string>();
  return places.filter((p) => !keys.has(p.key) && keys.add(p.key));
}
