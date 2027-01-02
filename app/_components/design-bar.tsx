"use client";

/**
 * The loaded designs' bar over the picture (ADR 0054, 0071): the city as
 * it is today and each design, one press apart; what the one shown does to
 * the sight lines from where one stands, as one moves; the comparison of
 * all of them (design-compare.tsx), the questions *Frag die Stadt* answers
 * about them (design-ask-card.tsx), a flight to the design, and the way to
 * its settings in the panel. It stands at the top, clear of the cards, the
 * panel and the question's bar, for as long as a design is loaded. The
 * scene works the sight lines out while the bar asks for them: on a
 * desktop as long as it stands, on a phone while the comparison is open.
 */
import { Button } from "@ui-sdk/react/button";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Toggle } from "@ui-sdk/react/toggle";
import {
  EyeIcon,
  PlaneIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  TableIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "cn";
import { useEffect, useEffectEvent, useState } from "react";
import type { MouseEvent, ReactNode, RefObject } from "react";
import { sightSummary } from "@/lib/city/sight-words";
import type { SightView } from "@/lib/city/design-sight";
import { shortTitles, variantMark } from "@/lib/city/design-variants";
import { DesignAskCard } from "./design-ask-card";
import { DesignCompare } from "./design-compare";
import type { DesignEntry } from "./design-compare";
import type { DesignStatus } from "./design-layer";
import {
  leafThrough,
  showVariant,
  useVariants,
  variantAt,
} from "./design-variants-store";
import type { DesignVariant, VariantPick } from "./design-variants-store";
import { HUD_GLASS } from "./hud-glass";
import { isTextEntry } from "./keyboard-controls";
import { settle } from "./settle";
import type { CityWalkHandle } from "./scene-client";
import { useSceneStatus, useSceneStatusStore } from "./scene-status";
import type { SceneStatus } from "./scene-status";
import { useSite } from "./site-context";
import { sightPlaces } from "./wissen-landmarks";

/** Without its format. */
const fileTitle = (name: string) => name.replace(/\.[^.]+$/u, "");

/** The designs as the bar names them: the variants, or the one design. A
 *  variant not read yet goes by its file. */
function entriesOf(
  list: readonly DesignVariant[],
  status: DesignStatus | null
): DesignEntry[] {
  const found =
    list.length > 0
      ? list.map(({ files: [file], brief, size }) => ({
          name: file.name,
          brief,
          size,
        }))
      : [status].filter((s) => s !== null);
  const titled = found.filter((d) => d.brief?.title);
  const short = shortTitles(titled.map((d) => d.brief?.title ?? ""));
  return found.map((d, k) => {
    const title = d.brief?.title ?? fileTitle(d.name);
    return {
      name: d.name,
      brief: d.brief,
      size: d.size,
      mark: list.length > 0 ? variantMark(k) : "",
      title,
      label: short[titled.indexOf(d)] ?? title,
    };
  });
}

/** Which of them the scene shows. */
function standing(
  list: readonly DesignVariant[],
  status: DesignStatus | null
): VariantPick {
  if (!status?.shown) {
    return "today";
  }
  return list.length > 0 ? variantAt(list, status.name) : 0;
}

const entryOf = (entries: readonly DesignEntry[], pick: VariantPick) =>
  pick === "today" ? null : (entries.at(pick) ?? null);

/** Has the scene work out the site's landmarks past the designs while
 *  `on`: each with the ground and the footprint's reach the twin knows for
 *  it (`/api/wissen`, the site's own route), so that one on a tile not
 *  loaded yet still stands on its ground. */
function useSightWatch(
  handleRef: RefObject<CityWalkHandle | null>,
  on: boolean
): void {
  const site = useSite();
  const landmarks = useSceneStatus("site")?.landmarks;
  useEffect(() => {
    const design = handleRef.current?.design;
    let wanted = on && design !== undefined;
    const ask = async () => {
      const places = await sightPlaces(site.id, landmarks ?? []);
      if (wanted) {
        await design?.watchSight(places);
      }
    };
    if (wanted) {
      settle(ask());
    }
    return () => {
      wanted = false;
      settle(design?.watchSight(null));
    };
  }, [handleRef, landmarks, on, site.id]);
}

/** How long the scene may take to work one design's sight lines out (ms). */
const SIGHT_WAIT = 15_000;

/** Which designs the scene's sight lines are worked out past by now. */
const sightsOf = (store: SceneStatus) => {
  const has = (name: string) =>
    store.get("designSight")?.names.includes(name) === true;
  const wait = async (name: string) => {
    const { promise, resolve } = Promise.withResolvers<null>();
    const check = () => {
      if (has(name)) {
        resolve(null);
      }
    };
    const off = store.subscribe("designSight", check);
    const late = setTimeout(() => resolve(null), SIGHT_WAIT);
    check();
    await promise;
    off();
    clearTimeout(late);
  };
  return { has, wait };
};

/** `,` and `.`: the design before and after the one shown, today's city
 *  being the first; Escape within the bar: `close`. Not while something is
 *  typed, nor in a chord. */
function useBarKeys(leaf: (by: 1 | -1) => void, close: () => void): void {
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      isTextEntry(e.target)
    ) {
      return;
    }
    if (e.key === "," || e.key === ".") {
      leaf(e.key === "," ? -1 : 1);
    } else if (
      e.key === "Escape" &&
      e.target instanceof Element &&
      e.target.closest("[data-designs]")
    ) {
      close();
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

/** A click leaves the focus where it was: the keys stay the scene's. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

const PRESS =
  "flex h-9 touch-manipulation select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 font-medium text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-hud-foreground/60 pointer-coarse:h-11 pointer-coarse:min-w-11";
const QUIET =
  "text-hud-foreground/75 hover:bg-hud-foreground/8 hover:text-hud-foreground";
const ITEM = cn(
  PRESS,
  QUIET,
  "min-w-9 data-checked:bg-hud-foreground data-checked:text-hud data-disabled:opacity-60"
);

/** One thing to do, by its sign. */
const BarButton = ({
  className,
  icon: Icon,
  label,
  onPress,
  title,
}: {
  className?: string;
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  title: string;
}) => (
  <Button
    aria-label={label}
    className={cn(PRESS, QUIET, "shrink-0", className)}
    onClick={onPress}
    onMouseDown={keepFocus}
    title={title}
  >
    <Icon aria-hidden className="size-4" strokeWidth={1.75} />
  </Button>
);

/** Opens one of the cards under the bar, and closes it. */
const BarToggle = ({
  children,
  className,
  icon: Icon,
  label,
  onToggle,
  open,
  title,
}: {
  /** its word, where the bar has the room */
  children?: ReactNode;
  className?: string;
  icon: LucideIcon;
  label: string;
  onToggle: (open: boolean) => void;
  open: boolean;
  title: string;
}) => (
  <Toggle
    aria-label={label}
    className={cn(
      PRESS,
      QUIET,
      "shrink-0 data-pressed:bg-hud-foreground/12 data-pressed:text-hud-foreground",
      className
    )}
    onMouseDown={keepFocus}
    onPressedChange={onToggle}
    pressed={open}
    title={title}
  >
    <Icon aria-hidden className="size-4" strokeWidth={1.75} />
    {children}
  </Toggle>
);

/** Today and the designs, exactly one of them in the city. */
const Switch = ({
  disabled,
  entries,
  onPick,
  pick,
  waiting,
}: {
  disabled: boolean;
  entries: readonly DesignEntry[];
  onPick: (pick: VariantPick) => void;
  pick: VariantPick;
  /** the one picked is on its way */
  waiting: boolean;
}) => (
  <SegmentedControl
    aria-label="In der Stadt"
    className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-xl [scrollbar-width:none]"
    disabled={disabled}
    onValueChange={(value) => {
      if (value !== null) {
        onPick(value === "today" ? value : Number(value));
      }
    }}
    value={String(pick)}
  >
    <SegmentedControlItem
      className={cn(ITEM, "shrink-0")}
      onMouseDown={keepFocus}
      title="Die Stadt, wie sie heute steht"
      value="today"
    >
      Heute
    </SegmentedControlItem>
    {entries.map((e, k) => (
      <SegmentedControlItem
        aria-busy={waiting && k === pick}
        aria-label={e.mark ? `${e.mark}: ${e.title}` : e.title}
        className={cn(
          ITEM,
          "group/item max-w-56 aria-busy:animate-pulse",
          e.mark
            ? "shrink-0 data-checked:shrink @3xl:min-w-0 @3xl:shrink"
            : "min-w-0"
        )}
        key={e.name}
        onMouseDown={keepFocus}
        title={e.title}
        value={String(k)}
      >
        {e.mark && <span className="opacity-70">{e.mark}</span>}
        <span
          className={cn(
            "truncate",
            // (among marks, only the one in the city says its name)
            e.mark && "hidden @3xl:inline @md:group-data-checked/item:inline"
          )}
        >
          {e.label}
        </span>
      </SegmentedControlItem>
    ))}
  </SegmentedControl>
);

/** What the bar says of the sight lines; nothing until they are known. */
const Sight = ({ children }: { children: ReactNode }) => (
  <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-hud-foreground/75">
    <EyeIcon aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
    <span className="truncate">{children}</span>
  </span>
);

/** Under a bar too short for it: the name the mark stands for, what the
 *  design does to the view, and on a phone the questions about it and the
 *  flight to it. */
const Beneath = ({
  children,
  label,
  summary,
}: {
  children: ReactNode;
  label: string;
  summary: string;
}) => (
  <div
    className={cn(
      "pointer-events-auto flex max-w-full items-center rounded-2xl md:pointer-events-none @5xl:hidden",
      !summary && "md:hidden",
      HUD_GLASS
    )}
  >
    <span className="flex min-w-0 flex-col gap-0.5 py-1.5 pl-3 text-[11px] leading-snug md:pr-3">
      <span className="truncate font-medium md:hidden">{label}</span>
      {summary && <Sight>{summary}</Sight>}
    </span>
    {children}
  </div>
);

/** What the scene says the design shown does to the sight lines, "" until
 *  it has. */
const summaryOf = (view: SightView | null, shown: DesignEntry | null) =>
  view && shown
    ? sightSummary(view.studies, view.names.indexOf(shown.name))
    : "";

export const DesignBar = ({
  beside,
  coarse,
  handleRef,
  onAsk,
  onSettings,
}: {
  /** a card stands in the column at the left */
  beside: boolean;
  coarse: boolean;
  handleRef: RefObject<CityWalkHandle | null>;
  /** a question for *Frag die Stadt*: the chat opens and asks it */
  onAsk: (question: string) => void;
  /** opens the panel where the design is placed */
  onSettings: () => void;
}) => {
  const status = useSceneStatus("design");
  const sight = useSceneStatus("designSight");
  const store = useSceneStatusStore();
  const { busy, error, list, reading, wanted } = useVariants();
  const [card, setCard] = useState<"ask" | "compare" | null>(null);
  const comparing = card === "compare";
  useSightWatch(handleRef, !coarse || comparing);

  const entries = entriesOf(list, status);
  const pick = wanted ?? standing(list, status);
  const show = (next: VariantPick) => {
    const c = handleRef.current?.design;
    settle(c && next !== pick ? showVariant(c, next) : undefined);
  };
  const all = () => {
    const c = handleRef.current?.design;
    settle(c && leafThrough(c, pick, sightsOf(store)));
  };
  const waiting = wanted !== null;
  // (held by something else: a pick being loaded)
  const held = busy && !waiting;
  useBarKeys(
    (by) => {
      const picks: VariantPick[] = ["today", ...entries.keys()];
      const next = picks.at((picks.indexOf(pick) + by) % picks.length);
      if (next !== undefined && !held) {
        show(next);
      }
    },
    () => setCard(null)
  );
  const fly = () => settle(handleRef.current?.design.visit());

  const flight = (className: string) => (
    <BarButton
      className={className}
      icon={PlaneIcon}
      label="Zum Entwurf fliegen"
      onPress={fly}
      title="Hinfliegen: der ganze Entwurf im Bild"
    />
  );

  const questions = (className: string) => (
    <BarToggle
      className={className}
      icon={SparklesIcon}
      label="Entwurf befragen"
      onToggle={(open) => setCard(open ? "ask" : null)}
      open={card === "ask"}
      title="Frag die Stadt: Maße, Schatten, Sichtachsen"
    />
  );

  const shown = entryOf(entries, pick);
  const summary = summaryOf(sight, shown);
  const compareWord = entries.length > 1 ? "Vergleichen" : "Steckbrief";
  return (
    <section
      aria-label="Entwürfe"
      className={cn(
        "peer/designs @container pointer-events-none absolute top-3 right-[calc(var(--right-room)+0.25rem)] z-20 flex flex-col items-center gap-2 max-md:right-17 max-md:left-3 max-md:items-start md:top-4 landscape-short:right-40",
        beside ? "md:left-[calc(var(--stack-w)+1.5rem)]" : "md:left-4"
      )}
      // a visitor's design stays in the page (ADR 0054): no agent reads it
      data-agent-hidden=""
      data-designs=""
      data-testid="design-bar"
    >
      <div
        className={cn(
          "pointer-events-auto flex max-w-full items-center gap-1 rounded-2xl p-1",
          HUD_GLASS
        )}
      >
        <Switch
          disabled={held}
          entries={entries}
          onPick={show}
          pick={pick}
          waiting={waiting}
        />
        {summary && (
          <span className="hidden min-w-0 px-2 @5xl:flex">
            <Sight>{summary}</Sight>
          </span>
        )}
        <BarToggle
          icon={TableIcon}
          label={compareWord}
          onToggle={(open) => setCard(open ? "compare" : null)}
          open={comparing}
          title="Maße, Steckbrief und Sichtachsen nebeneinander"
        >
          <span className="hidden @lg:inline">{compareWord}</span>
        </BarToggle>
        {questions("max-md:hidden")}
        {flight("max-md:hidden")}
        <BarButton
          className="max-md:hidden"
          icon={SlidersHorizontalIcon}
          label="Entwurf einstellen"
          onPress={onSettings}
          title="Lage, Maßstab, Farben und andere Dateien"
        />
      </div>
      {error && (
        <p
          className="pointer-events-auto rounded-xl bg-destructive px-3 py-1.5 text-[11px] text-white leading-snug dark:text-background"
          role="alert"
        >
          {error}
        </p>
      )}
      {!comparing && shown && (
        <Beneath label={shown.label} summary={summary}>
          {questions("md:hidden")}
          {flight("md:hidden")}
        </Beneath>
      )}
      {card === "ask" && (
        <DesignAskCard
          // (a phone's button for it goes with the design's name)
          className={cn(!shown && "max-md:hidden")}
          designs={Math.max(1, list.length)}
          onAsk={(question) => {
            setCard(null);
            onAsk(question);
          }}
        />
      )}
      {comparing && (
        <DesignCompare
          entries={entries}
          onAll={reading || waiting ? null : all}
          onShow={show}
          replaced={status?.hidden ?? 0}
          shown={pick === "today" ? -1 : pick}
          view={sight}
        />
      )}
    </section>
  );
};
