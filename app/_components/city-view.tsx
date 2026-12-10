"use client";
/**
 * The Stadtansicht (ADR 0064): one unseen part that holds what the scene
 * shows — the time, the picture style, the data layers, the way of seeing
 * and the places an answer named — so the agent bridge finds all of it
 * under one name, on every screen, while the HUD's own controls sit in a
 * phone's closed drawer. Its actions go through `createChange`: the page
 * hears each as the agent's (`details.source`), the history records it
 * and `undoSource("agent")` puts it back through the same setters.
 */
import { createChange, definePrimitive } from "@ui-sdk/core";
import { usePart, usePrimitive } from "@ui-sdk/react/primitive";
import type { PartProps } from "@ui-sdk/react/primitive";
import {
  CITY_VIEW_ACTIONS,
  CITY_VIEW_LABEL,
  modeOf,
  parseCityTime,
  styleOf,
} from "@/lib/city/city-view-model";
import type { CityViewMode } from "@/lib/city/city-view-model";
import { foldName } from "@/lib/city/stadtwissen";

/** A data layer the city offers, as a step may name it. */
export interface CityViewLayer {
  key: string;
  label: string;
}

/** What an answer named and a step may select or fly to. */
export interface CityViewPlace {
  label: string;
  value: string;
}

export interface CityViewOptions {
  /** the city's clock, "YYYY-MM-DD HH:MM" */
  time?: string;
  style?: string;
  /** the keys of the layers that are on */
  layers?: string[];
  mode?: string;
  /** the city's data layers */
  offered?: CityViewLayer[];
  places?: CityViewPlace[];
  onTimeChange?: (time: string) => void;
  onStyleChange?: (style: string) => void;
  onLayersChange?: (layers: string[]) => void;
  onModeChange?: (mode: string) => void;
  /** a place to select, or to fly to and select (`show`) */
  onPlace?: (value: string, fly: boolean) => void;
}

/** A layer named by its key or its label. */
function layerNamed(
  offered: readonly CityViewLayer[],
  name: unknown
): CityViewLayer {
  const want = typeof name === "string" ? foldName(name) : "";
  const found = offered.find(
    (l) => foldName(l.key) === want || foldName(l.label) === want
  );
  if (!found) {
    throw new Error(
      offered.length > 0
        ? `Keine Datenebene „${String(name)}“. Es gibt: ${offered.map((l) => l.label).join(", ")}.`
        : "Diese Stadt hat keine Datenebenen."
    );
  }
  return found;
}

/** A place named by its label or value. */
function placeNamed(
  places: readonly CityViewPlace[],
  name: unknown
): CityViewPlace {
  const want = typeof name === "string" ? foldName(name) : "";
  const found = places.find(
    (p) => foldName(p.label) === want || foldName(p.value) === want
  );
  if (!found) {
    throw new Error(
      places.length > 0
        ? `Kein Ort „${String(name)}“. Es gibt: ${places.map((p) => p.label).join(", ")}.`
        : "Die Stadtansicht nennt gerade keine Orte."
    );
  }
  return found;
}

/** The new clock text a `setTime` makes of the current one: 24:00 reads
 *  as the scene's clock shows it, 23:59, so the page's answer matches the
 *  change and it stays the agent's. */
function nextTime(now: string, text: unknown): string {
  const change = parseCityTime(text);
  if (typeof change === "string") {
    throw new Error(change);
  }
  const [datum = "", uhrzeit = ""] = now.split(" ");
  const asked = change.uhrzeit === "24:00" ? "23:59" : change.uhrzeit;
  return `${change.datum ?? datum} ${asked ?? uhrzeit}`;
}

const cityView = definePrimitive({
  name: "city-view",
  options: {
    time: "string",
    style: "string",
    layers: "value",
    mode: "string",
    offered: "value",
    places: "value",
    onTimeChange: "callback",
    onStyleChange: "callback",
    onLayersChange: "callback",
    onModeChange: "callback",
    onPlace: "callback",
  },
  controlled: ["time", "style", "layers", "mode"],
  state: (options: CityViewOptions) => ({
    time: options.time ?? "",
    style: options.style ?? "",
    layers: options.layers ?? [],
    mode: options.mode ?? "walk",
  }),
  sync: (options) => ({
    ...(options.time === undefined ? {} : { time: options.time }),
    ...(options.style === undefined ? {} : { style: options.style }),
    ...(options.layers === undefined ? {} : { layers: options.layers }),
    ...(options.mode === undefined ? {} : { mode: options.mode }),
  }),
  api: (context) => {
    const change = createChange(context);
    const state = () => context.store.get();
    const offered = () => context.options().offered ?? [];
    const places = () => context.options().places ?? [];
    const setLayers = (names: unknown) => {
      if (!Array.isArray(names)) {
        throw new TypeError("setLayers nimmt eine Liste von Datenebenen.");
      }
      const on = new Set(names.map((n) => layerNamed(offered(), n).key));
      // in the city's order, as the page lists the layers that are on:
      // another order would come back as the page's change, not the agent's
      const keys = offered()
        .map((l) => l.key)
        .filter((k) => on.has(k));
      return change("layers", keys, { reason: "imperative" });
    };
    return {
      setTime: (text: unknown) =>
        change("time", nextTime(state().time, text), { reason: "imperative" }),
      setStyle: (name: unknown) => {
        const style = styleOf(name);
        if (!style) {
          throw new Error(`Keinen Bildstil „${String(name)}“.`);
        }
        return change("style", style, { reason: "imperative" });
      },
      setLayer: (name: unknown, on: unknown) => {
        if (typeof on !== "boolean") {
          throw new TypeError(
            "setLayer nimmt eine Datenebene und an/aus (true/false)."
          );
        }
        const { key } = layerNamed(offered(), name);
        const now = state().layers.filter((k) => k !== key);
        return setLayers(on ? [...now, key] : now);
      },
      setLayers,
      setMode: (name: unknown) => {
        const mode: CityViewMode | null = modeOf(name);
        if (!mode) {
          throw new Error(
            `Keine Ansicht „${String(name)}“. Es gibt: Gehen, Fliegen, Modell.`
          );
        }
        return change("mode", mode, { reason: "imperative" });
      },
      select: (name: unknown) => {
        context.options().onPlace?.(placeNamed(places(), name).value, false);
      },
      show: (name: unknown) => {
        context.options().onPlace?.(placeNamed(places(), name).value, true);
      },
      places,
    };
  },
  slots: (slot) => ({
    root: slot({ attrs: () => ({ role: "group" }) }),
  }),
  agent: {
    actions: [...CITY_VIEW_ACTIONS],
    items: (api) => api.places(),
  },
});

/** The Stadtansicht: unseen, named, always on the page with the scene. */
export function CityView({
  time,
  style,
  layers,
  mode,
  offered,
  places,
  onTimeChange,
  onStyleChange,
  onLayersChange,
  onModeChange,
  onPlace,
  ...props
}: CityViewOptions & Omit<PartProps<"div">, keyof CityViewOptions>) {
  const handle = usePrimitive(cityView, {
    time,
    style,
    layers,
    mode,
    offered,
    places,
    onTimeChange,
    onStyleChange,
    onLayersChange,
    onModeChange,
    onPlace,
  });
  return usePart(
    handle,
    "root",
    {},
    { "aria-label": CITY_VIEW_LABEL, className: "sr-only", ...props },
    "div"
  );
}
