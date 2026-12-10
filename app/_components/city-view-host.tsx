"use client";
/**
 * The Stadtansicht (city-view.tsx) bound to the page: the scene's time,
 * the look store's style and layers, the camera's mode, and the places
 * the last answer named. Rendered with the scene, so the agent bridge
 * finds it whether a sidebar or a drawer is open or not.
 */
import { useMemo } from "react";
import type { RefObject } from "react";
import { parseCityTime } from "@/lib/city/city-view-model";
import { activeDataLayers, siteDataLayers } from "@/lib/city/data-layers";
import type { DataLayerKey } from "@/lib/city/data-layers";
import type { SiteDataLayers } from "@/lib/city/site";
import type { LookState } from "@/lib/city/look-state";
import type { LookValues } from "@/lib/city/look-controls";
import { isRenderStyle } from "@/lib/city/render-style";
import { cityClock, instantAt } from "@/lib/city/city-clock";
import { CityView } from "./city-view";
import type { ViewMode } from "./model-rig";
import type { CityWalkHandle } from "./scene-client";
import { useSceneStatus } from "./scene-status";
import type { SceneTime } from "./scene-time";

const MODES = new Set<string>(["walk", "fly", "model"]);

export const CityViewHost = ({
  dataLayers,
  handleRef,
  look,
  lookValues,
  onPlace,
  places,
  time,
}: {
  dataLayers: SiteDataLayers | undefined;
  handleRef: RefObject<CityWalkHandle | null>;
  look: LookState;
  lookValues: LookValues;
  /** a place the last answer named, to select or to fly to */
  onPlace: (name: string, fly: boolean) => void;
  /** the names of the places the last answer named */
  places: readonly string[];
  time: SceneTime;
}) => {
  const mode = useSceneStatus("mode");
  const offered = useMemo(
    () =>
      siteDataLayers(dataLayers).map((d) => ({ key: d.key, label: d.label })),
    [dataLayers]
  );
  const clock = cityClock(time.date);
  const layers = activeDataLayers(lookValues).map((d) => d.key);
  return (
    <CityView
      layers={layers}
      mode={mode}
      offered={offered}
      onLayersChange={(keys) => {
        const on = new Set(keys);
        look.set(
          Object.fromEntries(
            offered.map((l) => [l.key, on.has(l.key)])
          ) as Partial<Record<DataLayerKey, boolean>>
        );
      }}
      onModeChange={(next) => {
        if (MODES.has(next)) {
          handleRef.current?.setViewMode(next as ViewMode);
        }
      }}
      onPlace={onPlace}
      onStyleChange={(style) => {
        if (isRenderStyle(style)) {
          look.set({ style });
        }
      }}
      onTimeChange={(text) => {
        const change = parseCityTime(text);
        if (typeof change !== "string") {
          time.setInstant(instantAt(time.current(), change));
        }
      }}
      places={places.map((name) => ({ label: name, value: name }))}
      style={lookValues.style}
      time={`${clock.datum} ${clock.uhrzeit}`}
    />
  );
};
