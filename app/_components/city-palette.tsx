"use client";
/**
 * One input for the city (ADR 0064): a command palette over the scene
 * (⌘K / Strg+K, or the toolbar's *Suchen*). It lists the city's
 * landmarks (the key-free `GET /api/wissen`), the Stadtansicht's own
 * actions — the way of seeing, the picture style, the data layers — and,
 * for whatever is typed, *Frag die Stadt* with it. Loaded when first
 * opened, never with the first frame.
 */
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/react/command";
import { MessageCircleQuestionIcon, SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RENDER_STYLES } from "@/lib/city/render-style";
import type { RenderStyle } from "@/lib/city/render-style";
import type { WissenPlace } from "@/lib/city/wissen-read";
import type { ViewMode } from "./model-rig";

/** A data layer of the city and whether it is on. */
export interface PaletteLayer {
  key: string;
  label: string;
  on: boolean;
}

export interface CityPaletteProps {
  layers: readonly PaletteLayer[];
  onAsk: (question: string) => void;
  onLayer: (key: string, on: boolean) => void;
  onMode: (mode: ViewMode) => void;
  onOpenChange: (open: boolean) => void;
  onPlace: (place: WissenPlace) => void;
  onStyle: (style: RenderStyle) => void;
  open: boolean;
  site: string;
}

const MODES: { value: ViewMode; label: string }[] = [
  { value: "walk", label: "Gehen" },
  { value: "fly", label: "Fliegen" },
  { value: "model", label: "Modell" },
];

/** The landmarks of each site, fetched once a page. */
const placesOf = new Map<string, Promise<WissenPlace[]>>();

async function landmarks(site: string): Promise<WissenPlace[]> {
  let pending = placesOf.get(site);
  if (!pending) {
    pending = fetch(
      `/api/wissen?site=${encodeURIComponent(site)}&was=wahrzeichen`
    )
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(`/api/wissen: ${r.status}`);
        }
        return (await r.json()) as WissenPlace[];
      })
      .catch(() => {
        placesOf.delete(site);
        return [];
      });
    placesOf.set(site, pending);
  }
  return await pending;
}

const ITEM =
  "flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-[13px] data-highlighted:bg-accent data-highlighted:text-accent-foreground";
const GROUP_LABEL =
  "px-2 pt-2 pb-1 font-medium text-[10px] text-muted-foreground uppercase tracking-[0.14em]";

const CityPalette = ({
  layers,
  onAsk,
  onLayer,
  onMode,
  onOpenChange,
  onPlace,
  onStyle,
  open,
  site,
}: CityPaletteProps) => {
  const [places, setPlaces] = useState<WissenPlace[]>([]);
  const [query, setQuery] = useState("");
  // on each opening: a list that failed is asked again
  useEffect(() => {
    let live = open;
    if (open) {
      void landmarks(site).then((p) => {
        if (live) {
          setPlaces(p);
        }
        return null;
      });
    }
    return () => {
      live = false;
    };
  }, [site, open]);
  const run = (value: string) => {
    const [kind, ...rest] = value.split(":");
    const arg = rest.join(":");
    const place = kind === "ort" ? places.find((p) => p.id === arg) : null;
    if (place) {
      onPlace(place);
    } else if (kind === "ansicht") {
      onMode(arg as ViewMode);
    } else if (kind === "stil") {
      onStyle(arg as RenderStyle);
    } else if (kind === "ebene") {
      const layer = layers.find((l) => l.key === arg);
      if (layer) {
        onLayer(layer.key, !layer.on);
      }
    } else if (kind === "frage" && query.trim()) {
      onAsk(query.trim());
    }
    setQuery("");
    onOpenChange(false);
  };
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="gap-2 p-2 sm:max-w-md">
        <DialogTitle className="sr-only">Stadt durchsuchen</DialogTitle>
        <Command onAction={run} onQueryChange={setQuery} query={query}>
          <div className="flex items-center gap-2 border-b px-2 pb-2">
            <SearchIcon aria-hidden="true" className="size-4 opacity-60" />
            <CommandInput
              aria-label="Suchen oder fragen"
              className="h-8 flex-1 bg-transparent text-[13px] outline-none"
              placeholder="Ort, Ansicht, Bildstil … oder eine Frage"
            />
          </div>
          <CommandList className="max-h-[50dvh] overflow-y-auto">
            <CommandEmpty className="px-2 py-1.5 text-[12px] text-muted-foreground">
              Nichts gefunden.
            </CommandEmpty>
            {query.trim() && (
              <CommandGroup>
                <CommandItem
                  className={ITEM}
                  keywords={[query]}
                  label={query}
                  value="frage:"
                >
                  <MessageCircleQuestionIcon
                    aria-hidden="true"
                    className="size-4"
                  />
                  Frag die Stadt: „{query.trim()}“
                </CommandItem>
              </CommandGroup>
            )}
            <CommandGroup>
              <CommandGroupLabel className={GROUP_LABEL}>
                Orte
              </CommandGroupLabel>
              {places.map((p) => (
                <CommandItem className={ITEM} key={p.id} value={`ort:${p.id}`}>
                  {p.name}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup>
              <CommandGroupLabel className={GROUP_LABEL}>
                Ansicht
              </CommandGroupLabel>
              {MODES.map((m) => (
                <CommandItem
                  className={ITEM}
                  key={m.value}
                  value={`ansicht:${m.value}`}
                >
                  {m.label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup>
              <CommandGroupLabel className={GROUP_LABEL}>
                Bildstil
              </CommandGroupLabel>
              {RENDER_STYLES.map((s) => (
                <CommandItem className={ITEM} key={s.id} value={`stil:${s.id}`}>
                  {s.label}
                </CommandItem>
              ))}
            </CommandGroup>
            {layers.length > 0 && (
              <CommandGroup>
                <CommandGroupLabel className={GROUP_LABEL}>
                  Datenebenen
                </CommandGroupLabel>
                {layers.map((l) => (
                  <CommandItem
                    className={ITEM}
                    key={l.key}
                    value={`ebene:${l.key}`}
                  >
                    {l.label} {l.on ? "ausblenden" : "einblenden"}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
};

export default CityPalette;
