/**
 * Where a data layer is well seen (Regie statt Chat, A3: Schauplätze):
 * the candidates a layer offers — a bicycle counter with its last hour's
 * riders, a counted street section with its daily vehicles — and the one
 * worth flying to from where the camera stands: much to see, not far.
 * Switching a layer on through *Frag die Stadt* flies there when none of
 * its candidates is in the picture. Pure.
 */
import type { BikeCounter } from "./bike-counts";
import { DATA_LAYERS } from "./data-layers";
import type { DataLayerKey } from "./data-layers";
import type { TrafficFeature } from "./features";

/** A place a layer is seen at, in the site's CRS. */
export interface LayerStage {
  name: string;
  /** how much it shows there (riders an hour, vehicles a day) */
  weight: number;
  x: number;
  y: number;
}

/** How far off a stage halves its worth (m). */
const HALF_WORTH = 600;

/** A bicycle counter as a stage: both directions' riders. */
export function bikeStages(counters: readonly BikeCounter[]): LayerStage[] {
  return counters.map((c) => ({
    name: `Zählstelle ${c.name}`,
    weight: c.directions.reduce((s, d) => s + d.count, 0),
    x: c.x,
    y: c.y,
  }));
}

/** A tile's busiest counted section as a stage, at its middle vertex. */
export function trafficStage(
  features: readonly TrafficFeature[]
): LayerStage | null {
  let best: TrafficFeature | null = null;
  for (const f of features) {
    if (
      f.geometry.coordinates.length > 0 &&
      daily(f) > (best ? daily(best) : -1)
    ) {
      best = f;
    }
  }
  if (best === null) {
    return null;
  }
  const line = best.geometry.coordinates;
  const [x, y] = line[Math.floor((line.length - 1) / 2)];
  return {
    name: best.properties?.n ?? "eine stark befahrene Straße",
    weight: daily(best),
    x,
    y,
  };
}

/** A section's vehicles a day; 0 where it has no properties. */
function daily(f: TrafficFeature): number {
  return f.properties?.t ?? 0;
}

/** The stage most worth flying to from `from`: its weight, halved every
 *  `HALF_WORTH` metres off. Null for none. */
export function bestStage(
  stages: readonly LayerStage[],
  from: { x: number; y: number }
): LayerStage | null {
  let best: LayerStage | null = null;
  let score = 0;
  for (const s of stages) {
    const d = Math.hypot(s.x - from.x, s.y - from.y);
    const worth = (s.weight + 1) * 0.5 ** (d / HALF_WORTH);
    if (worth > score) {
      best = s;
      score = worth;
    }
  }
  return best;
}

/** The layer a `bediene` step names, by its key or the start of its
 *  label („Radverkehr“ for „Radverkehr (live)“); null for none. */
export function layerKeyOf(name: unknown): DataLayerKey | null {
  if (typeof name !== "string" || name.trim() === "") {
    return null;
  }
  const n = name.trim().toLowerCase();
  return (
    DATA_LAYERS.find(
      (d) => d.key.toLowerCase() === n || d.label.toLowerCase().startsWith(n)
    )?.key ?? null
  );
}

/** The layer names one step switches on. */
function stepLayers(s: {
  action: string;
  args?: readonly unknown[];
}): readonly unknown[] {
  const [a, b] = s.args ?? [];
  if (s.action === "setLayer" && b === true) {
    return [a];
  }
  return s.action === "setLayers" && Array.isArray(a) ? a : [];
}

/** The layers a run of steps switches on, in order. */
export function layersSwitchedOn(
  steps: readonly { action: string; args?: readonly unknown[] }[]
): DataLayerKey[] {
  const on: DataLayerKey[] = [];
  for (const s of steps) {
    for (const k of stepLayers(s).map(layerKeyOf)) {
      if (k && !on.includes(k)) {
        on.push(k);
      }
    }
  }
  return on;
}
