"use client";

import {
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EyeIcon,
  FootprintsIcon,
  MapPinIcon,
  Maximize2Icon,
  MessageCircleQuestionIcon,
  RouteIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "lucide-react";
import { Newsreader } from "next/font/google";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { mentionRuns, placeLabel } from "@/lib/city/ask-mentions";
import type { MentionRun } from "@/lib/city/ask-mentions";
import {
  isWalkBundle,
  CLOSER_LABEL,
  photoIsTall,
  photoPosition,
  stopNotes,
  stopSpeech,
} from "@/lib/city/walks";
import type {
  Walk,
  WalkFact,
  WalkPhoto,
  WalkPlace,
  WalkStop,
} from "@/lib/city/walks";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { cn } from "cn";
import { useSpeech } from "./ask-voice";
import { useSceneStatus } from "./scene-status";
import { useSite } from "./site-context";
import { useOnce } from "./use-once";

/**
 * The choice of the reading voice: a chunk of its own (it brings the
 * select), loaded when reading aloud is switched on.
 */
const VoicePicker = dynamic(
  async () => {
    const { VoicePicker: picker } = await import("./voice-picker");
    return picker;
  },
  { ssr: false }
);

/**
 * Erzählte Spaziergänge in the viewer (lib/city/walks.ts, ADR 0055): the
 * Erkunden panel's list, and the card that tells a stop while the scene
 * shows it. The narration is Claude's and says so on every stop; each
 * claim it rests on links its source.
 */

/** The walk's book face: a told story reads as print, not as a HUD. Not
 *  preloaded: the file comes with the first walk card, not with the page
 *  (self-hosted by the build, no request to Google). */
const story = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  preload: false,
});

const SECTION_LABEL =
  "font-semibold text-[11px] uppercase leading-none tracking-widest text-muted-foreground";

/** One fetch per URL for the page's life (the file is content-hashed). */
const bundles = new Map<string, Promise<Walk[]>>();

async function loadWalks(url: string): Promise<Walk[]> {
  let pending = bundles.get(url);
  if (!pending) {
    // a failed answer (a 503 mid-deploy) is not kept: the next mount asks again
    pending = fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`walks: ${res.status}`);
        }
        return await (res.json() as Promise<unknown>);
      })
      .then((json) => (isWalkBundle(json) ? json.walks : []))
      .catch(() => {
        bundles.delete(url);
        return [];
      });
    bundles.set(url, pending);
  }
  return await pending;
}

/** The visitor's day, read once per player. */
const visitDay = (): Date => new Date();

/** A story photo's size classes: tall beside the text, else by the pointer. */
function photoSize(tall: boolean, coarse: boolean): string {
  if (tall) {
    return "max-h-[20rem] rounded-lg";
  }
  return coarse ? "max-h-32" : "max-h-[17rem]";
}

/** A progress dot's look: the current stop, a passed one, one to come. */
function dotWidth(i: number, index: number): string {
  if (i === index) {
    return "w-3.5 bg-primary";
  }
  return i < index ? "w-1 bg-primary/60" : "w-1 bg-foreground/15";
}

/** The site's walks, once the tileset has named them; [] until then. */
export function useWalks(): Walk[] {
  const url = useSceneStatus("site")?.walksUrl ?? null;
  const [walks, setWalks] = useState<{ url: string; walks: Walk[] } | null>(
    null
  );
  useEffect(() => {
    let live = true;
    const load = async () => {
      if (!url) {
        return;
      }
      const got = await loadWalks(url);
      if (live) {
        setWalks({ url, walks: got });
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [url]);
  return walks?.url === url ? walks.walks : [];
}

/** The Erkunden panel's section: one row per walk. Nothing without walks. */
export const WalksList = ({
  disabled,
  onStart,
}: {
  disabled: boolean;
  onStart: (walk: Walk) => void;
}) => {
  const walks = useWalks();
  const { isMobile, setOpenMobile } = useSidebar();
  if (walks.length === 0) {
    return null;
  }
  return (
    <section
      aria-label="Spaziergänge"
      className="flex flex-col gap-1.5 border-t px-4 pt-3 pb-3.5"
    >
      <span className={SECTION_LABEL}>Spaziergänge</span>
      <ul className="-mx-2 flex flex-col">
        {walks.map((walk) => (
          <li key={walk.id}>
            <button
              className="flex w-full min-w-0 flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
              data-walk={walk.id}
              disabled={disabled}
              onClick={() => {
                onStart(walk);
                // on a phone the panel is a sheet over the view: out of the way
                if (isMobile) {
                  setOpenMobile(false);
                }
              }}
              type="button"
            >
              <span className="flex items-center gap-2.5 text-xs">
                <RouteIcon
                  aria-hidden
                  className="size-3.5 shrink-0 opacity-60"
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {walk.title}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                  {walk.stops.length} Stationen · {walk.minutes} min
                </span>
              </span>
              <span className="line-clamp-2 pl-6 text-[11px] text-muted-foreground leading-snug">
                {walk.teaser}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[10px] text-muted-foreground leading-snug">
        Erzählt von Claude (KI), jede Angabe mit ihrer Quelle.
      </p>
    </section>
  );
};

/**
 * The Erkunden panel's way into *Frag die Stadt* (ask-city.tsx, ADR 0056),
 * beside the written walks: the same city, asked instead of told.
 */
export const AskEntry = ({
  disabled,
  onAsk,
}: {
  disabled: boolean;
  onAsk: () => void;
}) => {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <section
      aria-label="Frag die Stadt"
      className="flex flex-col gap-1.5 border-t px-4 pt-3 pb-3.5"
    >
      <span className={SECTION_LABEL}>Frag die Stadt</span>
      <button
        className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent disabled:pointer-events-none disabled:opacity-50"
        data-testid="ask-open"
        disabled={disabled}
        onClick={() => {
          onAsk();
          if (isMobile) {
            setOpenMobile(false);
          }
        }}
        type="button"
      >
        <MessageCircleQuestionIcon
          aria-hidden
          className="size-3.5 shrink-0 opacity-60"
        />
        <span className="min-w-0 flex-1">
          Fragen stellen, die Antwort zeigt den Ort
        </span>
      </button>
      <p className="text-[10px] text-muted-foreground leading-snug">
        Mit deinem eigenen KI-Schlüssel (Anthropic, OpenAI, Google, OpenRouter,
        Vercel).
      </p>
    </section>
  );
};

/** A source as a reader can follow it: a link, or the twin's own id. */
const SourceLink = ({ source }: { source: string }) => {
  if (source.startsWith("stadtwissen:")) {
    const id = source.slice("stadtwissen:".length);
    if (/^Q\d+$/u.test(id)) {
      return (
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href={`https://www.wikidata.org/wiki/${id}`}
          rel="noreferrer"
          target="_blank"
        >
          Wikidata {id}
        </a>
      );
    }
    return <span>Stadtmodell · {id}</span>;
  }
  let label = source;
  try {
    const url = new URL(source);
    const page = decodeURIComponent(url.pathname.split("/").pop() ?? "");
    label = `${url.hostname.replace(/^www\./u, "")}${page ? ` · ${page.replaceAll("_", " ")}` : ""}`;
  } catch {
    // shown as written
  }
  return (
    <a
      className="break-words underline underline-offset-2 hover:text-foreground"
      href={source}
      rel="noreferrer"
      target="_blank"
    >
      {label}
    </a>
  );
};

const Facts = ({ facts }: { facts: WalkFact[] }) => (
  <details className="group mt-3 border-t pt-2 text-[12px]">
    <summary className="cursor-pointer select-none text-[11px] text-muted-foreground hover:text-foreground">
      Belege ({facts.length})
    </summary>
    <ul className="mt-2 flex flex-col gap-2">
      {facts.map((fact) => (
        <li className="leading-snug" key={fact.claim}>
          <span className="text-foreground/90">{fact.claim}</span>
          <span className="mt-0.5 block text-[11px] text-muted-foreground">
            <SourceLink source={fact.source} />
          </span>
        </li>
      ))}
    </ul>
  </details>
);

/**
 * A text with the names of the stop's places as buttons (lib/city/
 * ask-mentions.ts, as in *Frag die Stadt*'s answers): a click picks the
 * place in the scene and opens its card.
 */
function named(
  runs: readonly MentionRun[],
  places: readonly WalkPlace[],
  onPlace: (place: WalkPlace) => void
): ReactNode {
  return runs.map((run, i) =>
    "place" in run ? (
      <button
        className="rounded-sm text-primary underline decoration-primary/35 decoration-dotted underline-offset-[3px] hover:decoration-solid"
        data-testid="walk-mention"
        // reason: runs never reorder, the index is stable
        key={i}
        onClick={() => onPlace(places[run.place])}
        title={`${places[run.place].name} auswählen`}
        type="button"
      >
        {run.text}
      </button>
    ) : (
      // reason: runs never reorder, the index is stable
      <span key={i}>{run.text}</span>
    )
  );
}

/** The places the story points at without naming them ("das Opernhaus
 *  vor dir"): a row of their names to pick. */
const OtherPlaces = ({
  city,
  onPlace,
  places,
}: {
  city: string;
  onPlace: (place: WalkPlace) => void;
  places: readonly WalkPlace[];
}) => (
  <div className="mt-3 flex flex-wrap items-center gap-1.5 font-sans">
    <span className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
      Im Bild
    </span>
    {places.map((place) => (
      <button
        className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/[0.04] px-2 py-0.5 text-[11.5px] text-primary hover:bg-primary/10"
        data-testid="walk-place"
        key={place.id}
        onClick={() => onPlace(place)}
        title={`${place.name} auswählen`}
        type="button"
      >
        <MapPinIcon aria-hidden className="size-3" />
        {placeLabel(place.name, city)}
      </button>
    ))}
  </div>
);

/** What the stop says: its narration, today's notes, the closer look,
 *  the places it shows. A tall photo stands beside it, the text flowing
 *  round it. */
const StopBody = ({
  aside,
  notes,
  onPlace,
  stop,
}: {
  aside: ReactNode;
  notes: string[];
  onPlace: (place: WalkPlace) => void;
  stop: WalkStop;
}) => {
  const city = useSite().name;
  const places = stop.places ?? [];
  // each place a button once, where the stop first names it: one set for
  // the story and the closer look; the ones never named go in a row
  const linked = new Set<number>();
  const told = mentionRuns(stop.text, places, city, linked);
  const closer = stop.closer
    ? mentionRuns(stop.closer, places, city, linked)
    : [];
  const others = places.filter((_, i) => !linked.has(i));
  return (
    <>
      {aside}
      <p className="text-[15.5px] leading-[1.62] text-foreground/90 text-pretty first-letter:float-left first-letter:mt-[0.06em] first-letter:mr-1.5 first-letter:font-medium first-letter:text-[3.1em] first-letter:leading-[0.82] first-letter:text-primary">
        {named(told, places, onPlace)}
      </p>
      {notes.map((note) => (
        <p
          className="mt-3 flex gap-2 text-[14.5px] italic leading-snug text-foreground/85"
          key={note}
        >
          <CalendarDaysIcon
            aria-hidden
            className="mt-0.5 size-3.5 shrink-0 text-primary not-italic"
          />
          {note}
        </p>
      ))}
      {stop.closer && (
        <aside className="mt-3.5 flow-root rounded-lg bg-primary/[0.06] px-3 py-2.5">
          <span className="flex items-center gap-1.5 font-sans text-[10px] font-medium tracking-[0.14em] text-primary uppercase">
            <EyeIcon aria-hidden className="size-3" />
            {CLOSER_LABEL}
          </span>
          <p className="mt-1 text-[14.5px] leading-snug text-foreground/90">
            {named(closer, places, onPlace)}
          </p>
        </aside>
      )}
      {others.length > 0 && (
        <OtherPlaces city={city} onPlace={onPlace} places={others} />
      )}
      <div className="clear-both font-sans">
        <Facts facts={stop.facts} />
      </div>
    </>
  );
};

/** Commons' credit, as a reader can follow it: the author, the licence,
 *  the file's page. */
const PhotoCredit = ({ photo }: { photo: WalkPhoto }) => (
  <a
    className="hover:text-foreground hover:underline"
    href={photo.page}
    rel="noreferrer"
    target="_blank"
    title={`${photo.file} auf Wikimedia Commons`}
  >
    Foto: {photo.author} · {photo.licence} · Wikimedia Commons
  </a>
);

/** The photo whole, over the scene: the card crops it, this does not. */
const PhotoView = ({
  onOpenChange,
  open,
  photo,
  src,
  title,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  photo: WalkPhoto;
  /** the published copy's URL */
  src: string;
  title: string;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent
      className="w-auto max-w-[min(calc(100vw-2rem),64rem)] gap-0 overflow-hidden bg-black p-0 text-white ring-white/10 sm:max-w-[min(calc(100vw-2rem),64rem)]"
      data-testid="walk-photo-view"
    >
      {/* the published copy at its own size: not resized again */}
      <Image
        alt={photo.caption ?? `Foto: ${title}`}
        className="mx-auto block h-auto max-h-[calc(100dvh-8rem)] w-auto max-w-full object-contain"
        height={photo.h}
        src={src}
        unoptimized
        width={photo.w}
      />
      <div className="flex flex-col gap-0.5 px-4 py-2.5 font-sans">
        <DialogTitle className="text-[13px] font-normal text-white/95">
          {photo.caption ?? title}
        </DialogTitle>
        <DialogDescription className="text-[10.5px] text-white/65">
          <PhotoCredit photo={photo} />
        </DialogDescription>
      </div>
    </DialogContent>
  </Dialog>
);

/** The photo's button: a click shows it whole; the corner says so. */
const PhotoButton = ({
  children,
  className,
  coarse,
  onOpen,
}: {
  children: ReactNode;
  className?: string;
  coarse: boolean;
  onOpen: () => void;
}) => (
  <button
    aria-label="Foto groß zeigen"
    className={cn(
      "group/photo relative block w-full cursor-zoom-in overflow-hidden focus-visible:outline-2 focus-visible:outline-primary",
      className
    )}
    onClick={onOpen}
    type="button"
  >
    {children}
    <span
      aria-hidden
      className={cn(
        "absolute top-2 right-2 rounded-full bg-black/40 p-1.5 text-white backdrop-blur-sm transition-opacity",
        coarse
          ? "opacity-80"
          : "opacity-0 group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100"
      )}
    >
      <Maximize2Icon className="size-3.5" />
    </span>
  </button>
);

/** Whether a stop's photo stands beside its story (`photoIsTall`), not
 *  over it: on a phone's narrow card the story would be left a sliver. */
function besideStory(photo: WalkPhoto | undefined, coarse: boolean) {
  return photo !== undefined && !coarse && photoIsTall(photo);
}

/**
 * The stop's photograph: what the model cannot draw (a gilded rider, a
 * relief, a room). A wide one spans the card above the story at its own
 * proportion, cut only past a height and then round its `focus`, its
 * caption and credit laid on its lower edge; a tall one stands beside the
 * story, which flows round it (`besideStory`). A click shows it whole.
 * Served by the site itself (ADR 0043: no request to Wikimedia from the
 * visitor's browser), with its credit.
 */
const StopPhoto = ({
  base,
  coarse,
  photo,
  title,
}: {
  base: string | null;
  coarse: boolean;
  photo: WalkPhoto;
  title: string;
}) => {
  const [open, setOpen] = useState(false);
  if (!(base && photo.src)) {
    return null;
  }
  const tall = besideStory(photo, coarse);
  const src = new URL(photo.src, base).href;
  const image = (
    // a small published WebP: not resized again (unoptimized)
    <Image
      // the story points at the photo: never a decorative one
      alt={photo.caption ?? `Foto: ${title}`}
      className={cn(
        "block h-auto w-full bg-muted object-cover",
        photoSize(tall, coarse)
      )}
      height={photo.h}
      loading="lazy"
      src={src}
      style={{ objectPosition: photoPosition(photo) }}
      unoptimized
      width={photo.w}
    />
  );
  const view = (
    <PhotoView
      onOpenChange={setOpen}
      open={open}
      photo={photo}
      src={src}
      title={title}
    />
  );
  if (tall) {
    return (
      <figure
        className="float-right m-0 mt-1 mb-2 ml-4 w-[42%]"
        data-testid="walk-photo"
      >
        <PhotoButton
          className="rounded-lg"
          coarse={coarse}
          onOpen={() => setOpen(true)}
        >
          {image}
        </PhotoButton>
        <figcaption className="mt-1.5 flex flex-col gap-0.5 font-sans text-[10px] text-muted-foreground leading-snug">
          {photo.caption && (
            <span className="text-[11.5px] text-foreground/75">
              {photo.caption}
            </span>
          )}
          <PhotoCredit photo={photo} />
        </figcaption>
        {view}
      </figure>
    );
  }
  return (
    <figure className="relative m-0 shrink-0" data-testid="walk-photo">
      <PhotoButton coarse={coarse} onOpen={() => setOpen(true)}>
        {image}
      </PhotoButton>
      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-linear-to-t from-black/70 via-black/35 to-transparent px-6 pt-10 pb-2 font-sans text-[10px] text-white/75 leading-snug [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">
        {photo.caption && (
          <span className="text-[12px] text-white/95">{photo.caption}</span>
        )}
        <span className="pointer-events-auto self-start">
          <PhotoCredit photo={photo} />
        </span>
      </figcaption>
      {view}
    </figure>
  );
};

/** Where in the walk (one dot a stop) and the stop's title. */
const StopHeading = ({ index, walk }: { index: number; walk: Walk }) => {
  const stop = walk.stops[index];
  return (
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-2.5 text-[10px] font-medium tracking-[0.16em] text-primary uppercase">
        <span className="truncate">{walk.title}</span>
        {/* where in the walk: one dot a stop */}
        <span className="sr-only">
          Station {index + 1} von {walk.stops.length}
        </span>
        <span aria-hidden className="flex shrink-0 items-center gap-1">
          {walk.stops.map((s, i) => (
            <span
              className={cn(
                "block h-1 rounded-full transition-all",
                dotWidth(i, index)
              )}
              key={s.id}
            />
          ))}
        </span>
      </p>
      <h2
        aria-live="polite"
        className={cn(
          story.className,
          "mt-2 text-[1.7rem] font-medium italic leading-[1.1] tracking-[-0.012em] text-balance"
        )}
      >
        {stop.title}
      </h2>
    </div>
  );
};

/** How far (px) a drag on a phone's sheet handle must go to fold or
 *  unfold it; less is a tap, which toggles. */
const SHEET_DRAG_PX = 24;

/**
 * A phone's walk card is a sheet at the bottom with two heights: low, the
 * title and the way on, the scene above it free; high, the story too. Its
 * handle folds and unfolds it, by a tap or a drag up or down.
 */
const SheetHandle = ({
  folded,
  onFold,
}: {
  folded: boolean;
  onFold: (folded: boolean) => void;
}) => {
  const [from, setFrom] = useState<number | null>(null);
  // a drag folds or unfolds on its own; the click that follows it is not
  // a second toggle (a tap, and a key, toggle through the click)
  const [dragged, setDragged] = useState(false);
  return (
    <button
      aria-expanded={!folded}
      aria-label={folded ? "Text zeigen" : "Text einklappen"}
      className="flex w-full shrink-0 touch-none justify-center pt-2 pb-1"
      data-testid="walk-sheet-handle"
      onClick={() => {
        if (dragged) {
          setDragged(false);
          return;
        }
        onFold(!folded);
      }}
      onPointerCancel={() => setFrom(null)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragged(false);
        setFrom(e.clientY);
      }}
      onPointerUp={(e) => {
        const dy = from === null ? 0 : e.clientY - from;
        setFrom(null);
        if (Math.abs(dy) >= SHEET_DRAG_PX) {
          setDragged(true);
          onFold(dy > 0);
        }
      }}
      type="button"
    >
      <span aria-hidden className="h-1.5 w-10 rounded-full bg-foreground/20" />
    </button>
  );
};

/** The way on: back, on or the end. */
const WalkFooter = ({
  index,
  last,
  onClose,
  onIndex,
}: {
  index: number;
  last: boolean;
  onClose: () => void;
  onIndex: (index: number) => void;
}) => (
  <CardFooter className="gap-2 border-t px-5 py-3">
    <Button
      disabled={index === 0}
      onClick={() => onIndex(index - 1)}
      size="lg"
      variant="ghost"
    >
      <ChevronLeftIcon /> Zurück
    </Button>
    <span className="flex-1" />
    <Button
      className="px-3.5"
      data-testid="walk-next"
      onClick={() => (last ? onClose() : onIndex(index + 1))}
      size="lg"
    >
      {last ? "Ende" : "Weiter"} <ChevronRightIcon />
    </Button>
  </CardFooter>
);

/** The card's corner: read aloud (where the browser speaks) and the end. */
const CardActions = ({
  onClose,
  onRead,
  reading,
  supported,
}: {
  onClose: () => void;
  onRead: () => void;
  reading: boolean;
  supported: boolean;
}) => (
  <div className="-mt-1 -mr-2 flex shrink-0 items-center gap-0.5">
    {supported && (
      <Button
        aria-label="Vorlesen"
        aria-pressed={reading}
        className="rounded-full text-muted-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary"
        data-testid="walk-read"
        onClick={onRead}
        size="icon-lg"
        title={reading ? "Nicht mehr vorlesen" : "Vorlesen, schon im Flug"}
        variant="ghost"
      >
        {reading ? <Volume2Icon /> : <VolumeXIcon />}
      </Button>
    )}
    <Button
      aria-label="Spaziergang beenden"
      className="rounded-full text-muted-foreground"
      onClick={onClose}
      size="icon-lg"
      title="Spaziergang beenden"
      variant="ghost"
    >
      <XIcon />
    </Button>
  </div>
);

/**
 * Read aloud: each stop from the start of its glide (the browser's own
 * voice, ADR 0057); a closed card stops talking.
 */
function useStopReading(stop: WalkStop | undefined, notes: string[]) {
  const speech = useSpeech();
  const [reading, setReading] = useState(false);
  // the parts once a stop: a render of the card does not start it again
  const said = useMemo(
    () => (stop && reading ? stopSpeech(stop, notes) : null),
    [stop, reading, notes]
  );
  // the latest engine, read when a stop starts: a voice list that grows
  // late (Chrome's online voices) does not start the stop over
  const engine = useRef(speech);
  useEffect(() => {
    engine.current = speech;
  });
  // one reading per stop and picked voice: another voice starts it over
  const { voice } = speech;
  const take = useMemo(() => (said ? { said, voice } : null), [said, voice]);
  useEffect(() => {
    const { current } = engine;
    if (take) {
      current.speakParts(take.said);
    }
    // a new stop, another voice picked, or reading switched off, cuts
    // this one off
    return () => {
      if (take) {
        current.stop();
      }
    };
  }, [take]);
  return { reading, setReading, speech };
}

/**
 * The card of a walk under way: where in the walk, the stop's story, and
 * the way on. On a touch screen it sits at the top and folds its text
 * away, so the view it describes stays in sight.
 */
export const WalkCard = ({
  coarse,
  index,
  onClose,
  onIndex,
  onPlace,
  walk,
}: {
  coarse: boolean;
  index: number;
  onClose: () => void;
  onIndex: (index: number) => void;
  /** picks a place the story names and opens its card */
  onPlace: (place: WalkPlace) => void;
  walk: Walk;
}) => {
  // a phone's sheet starts low: the title and the way on, the scene above
  const [folded, setFolded] = useState(coarse);
  // the visitor's day: the notes for today and the season
  const today = useOnce(visitDay);
  const { isMobile, openMobile } = useSidebar();
  const walksUrl = useSceneStatus("site")?.walksUrl ?? null;
  const stop = walk.stops[index];
  const notes = useMemo(
    () => (stop ? stopNotes(stop, today) : []),
    [stop, today]
  );
  const { reading, setReading, speech } = useStopReading(stop, notes);
  // the phone's panel sheet covers the scene, and the card with it
  if (!stop || (isMobile && openMobile)) {
    return null;
  }
  const last = index === walk.stops.length - 1;
  const beside = besideStory(stop.photo, coarse);
  // a phone's sheet, folded: the title and the way on
  const low = coarse && folded;
  return (
    <section
      aria-label={`Spaziergang: ${walk.title}`}
      className={cn(
        "pointer-events-auto absolute z-30 flex flex-col",
        coarse
          ? "inset-x-0 bottom-0 max-h-[62dvh]"
          : "bottom-6 left-5 max-h-[min(44rem,calc(100%-3rem))] w-[min(28rem,calc(100%-2.5rem))] lg:w-[30rem]"
      )}
      data-folded={low ? "" : undefined}
      data-testid="walk-card"
    >
      <Card
        className={cn(
          "min-h-0 flex-1 gap-0 bg-background/95 py-0 shadow-xl ring-foreground/[0.07] backdrop-blur-lg",
          coarse
            ? "rounded-t-2xl rounded-b-none pb-[env(safe-area-inset-bottom)]"
            : "rounded-2xl"
        )}
      >
        {coarse && <SheetHandle folded={folded} onFold={setFolded} />}
        {stop.photo && !beside && !low && (
          <StopPhoto
            base={walksUrl}
            coarse={coarse}
            key={`photo:${walk.id}/${stop.id}`}
            photo={stop.photo}
            title={stop.title}
          />
        )}
        <CardHeader className="flex items-start gap-3 px-6 pt-5 pb-1">
          <StopHeading index={index} walk={walk} />
          <CardActions
            onClose={onClose}
            onRead={() => {
              // iOS speaks only what a tap began
              if (!reading) {
                speech.prime();
              }
              setReading((r) => !r);
            }}
            reading={reading}
            supported={speech.supported}
          />
        </CardHeader>
        {reading && (
          <div className="px-6 pt-1">
            <VoicePicker speech={speech} />
          </div>
        )}
        {low && (
          <p className="px-6 pt-1 font-sans text-[10.5px] text-muted-foreground">
            Erzählt von {walk.by} (KI)
          </p>
        )}
        {!low && (
          <CardContent
            className={cn(
              story.className,
              "min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-3 pb-2"
            )}
            key={`${walk.id}/${stop.id}`}
          >
            <StopBody
              aside={
                stop.photo && beside ? (
                  <StopPhoto
                    base={walksUrl}
                    coarse={coarse}
                    photo={stop.photo}
                    title={stop.title}
                  />
                ) : null
              }
              notes={notes}
              onPlace={onPlace}
              stop={stop}
            />
            <p className="mt-4 pb-2 font-sans text-[10.5px] text-muted-foreground leading-snug">
              <FootprintsIcon aria-hidden className="mr-1 inline size-3" />
              Erzählt von {walk.by} (KI), {walk.written}. Die Erzählung ist
              generiert; die Angaben stehen unter „Belege“ mit ihrer Quelle.
            </p>
          </CardContent>
        )}
        <WalkFooter
          index={index}
          last={last}
          onClose={onClose}
          onIndex={onIndex}
        />
      </Card>
    </section>
  );
};
