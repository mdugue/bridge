"use client";

import {
  ChevronDownIcon,
  FootprintsIcon,
  LandmarkIcon,
  PlaneIcon,
  SearchIcon,
  StarIcon,
  XIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { filterPlaces, PLACES_FIRST } from "@/lib/city/places";
import type { Place } from "@/lib/city/places";
import { cn } from "cn";
import {
  PANEL_ROW,
  PanelAction,
  PanelKey,
  PanelSection,
} from "./panel-section";

/** What a row's icon says: on foot, from the air, or a landmark. */
const PlaceIcon = ({ place }: { place: Place }) => {
  let Icon = FootprintsIcon;
  if (place.kind === "landmark") {
    Icon = LandmarkIcon;
  } else if (place.mode === "fly") {
    Icon = PlaneIcon;
  }
  return <Icon aria-hidden className="size-3.5 shrink-0 opacity-60" />;
};

/** A row's tooltip: its line and the landmarks it shows too. */
function titleOf(place: Place): string {
  let how = "Auf Augenhöhe";
  if (place.kind === "landmark") {
    how = "Wahrzeichen · aus der Luft";
  } else if (place.mode === "fly") {
    how = "Aus der Luft";
  }
  return [
    place.description ?? how,
    place.also.length > 0 ? `Mit ${place.also.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" — ");
}

const PlaceRow = ({
  disabled,
  onTravel,
  place,
  showKey,
}: {
  disabled: boolean;
  onTravel: (place: Place) => void;
  place: Place;
  showKey: boolean;
}) => (
  <li>
    <button
      className={PANEL_ROW}
      data-place={place.id}
      disabled={disabled}
      onClick={() => onTravel(place)}
      title={titleOf(place)}
      type="button"
    >
      <PlaceIcon place={place} />
      <span className="min-w-0 flex-1 truncate font-medium">{place.label}</span>
      {showKey && place.key !== undefined && <PanelKey>{place.key}</PanelKey>}
    </button>
  </li>
);

/**
 * The saved view: the first row while it is set, its ✕ beside it — clear,
 * then save again from wherever you stand, as before. The two buttons are
 * siblings, not nested (a button in a button is neither valid HTML nor
 * reachable by keyboard).
 */
const RememberedRow = ({
  onForget,
  onRestore,
}: {
  onForget: () => void;
  onRestore: () => void;
}) => (
  <li className="flex items-center gap-1">
    <button
      className={cn(PANEL_ROW, "flex-1")}
      onClick={onRestore}
      title="Zur gemerkten Sicht zurückspringen"
      type="button"
    >
      <StarIcon aria-hidden className="size-3.5 shrink-0 fill-current" />
      <span className="flex-1 truncate font-medium">Gemerkte Sicht</span>
    </button>
    <button
      aria-label="Gemerkte Sicht entfernen"
      // 20px reads right beside the row; the ::after pad makes it a real
      // touch target without the bulk (as the sidebar primitives do).
      className="relative inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground after:absolute after:-inset-2 hover:bg-accent hover:text-foreground"
      onClick={onForget}
      title="Gemerkte Sicht entfernen"
      type="button"
    >
      <XIcon className="size-3" />
    </button>
  </li>
);

/**
 * *Orte* (lib/city/places.ts): the authored vantages and the city's
 * landmarks as one list — a landmark a vantage already shows is in that
 * vantage, not a second row. The first few show, the rest open below; the
 * search over them goes through every name, the folded landmarks'
 * included. A row travels there (in Modell: centres the picture on it).
 */
export const PlacesList = ({
  canRemember,
  canTravel,
  onForget,
  onRemember,
  onRestore,
  onTravel,
  places,
  remembered,
  showKeys,
}: {
  /** there is a view to keep: the scene is up */
  canRemember: boolean;
  /** a row can go somewhere: the scene is up or can start (a GPU) */
  canTravel: boolean;
  onForget: () => void;
  onRemember: () => void;
  onRestore: () => void;
  onTravel: (place: Place) => void;
  places: readonly Place[];
  remembered: boolean;
  /** show the 1–9 keys (keyboard devices) */
  showKeys: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const listId = useId();
  const more = places.length - PLACES_FIRST;
  const searching = query.trim() !== "";
  const shown =
    open || searching
      ? filterPlaces(places, query)
      : places.slice(0, PLACES_FIRST);
  return (
    <PanelSection
      aside={
        remembered ? null : (
          <PanelAction
            aria-label="Aktuelle Sicht merken"
            disabled={!canRemember}
            onClick={onRemember}
            title="Die aktuelle Sicht merken: sie steht dann oben in der Liste"
          >
            <StarIcon aria-hidden className="size-3" />
            Sicht merken
          </PanelAction>
        )
      }
      className="gap-1.5"
      title="Orte"
    >
      {more > 0 && (
        <div className="relative pb-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-controls={listId}
            aria-label="Orte durchsuchen"
            // 16 px on phones: a smaller field makes iOS zoom the page in
            className="h-8 pl-7 text-base md:text-xs"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ort suchen"
            type="search"
            value={query}
          />
        </div>
      )}
      <ul className="-mx-2 flex flex-col" id={listId}>
        {remembered && !query && (
          <RememberedRow onForget={onForget} onRestore={onRestore} />
        )}
        {shown.map((place) => (
          <PlaceRow
            disabled={!canTravel}
            key={place.id}
            onTravel={onTravel}
            place={place}
            showKey={showKeys}
          />
        ))}
        {shown.length === 0 && (
          <li className="px-2 py-1.5 text-[11px] text-muted-foreground">
            Kein Ort heißt so.
          </li>
        )}
      </ul>
      {more > 0 && !searching && (
        <button
          aria-controls={listId}
          aria-expanded={open}
          className="group/more flex items-center gap-2.5 self-start rounded-md py-1 text-[11px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setOpen(!open)}
          type="button"
        >
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 transition-transform group-aria-expanded/more:rotate-180"
          />
          {open ? "Weniger zeigen" : `Alle ${places.length} Orte zeigen`}
        </button>
      )}
    </PanelSection>
  );
};
