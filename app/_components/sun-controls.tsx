"use client";

/**
 * The panel's sun (scene-sidebar.tsx, *Darstellung*): the day and the
 * minute the scene is lit at, where the sun stands because of it, and the
 * shadow study's instants and sheet (plan 055).
 */
import { CalendarIcon, ImageDownIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { STUDY_DATES, STUDY_HOURS } from "@/lib/city/image-export";
import { sunTimesOn } from "@/lib/city/sun";
import {
  PanelAction,
  PanelNote,
  PanelRow,
  PanelRows,
  PanelSection,
} from "./panel-section";
import type { SunState } from "./sun-rig";

/**
 * The date picker (UI SDK's calendar) is used only inside its popover,
 * which mounts on open: it loads then — or a little earlier, when a pointer or the focus reaches the
 * date (`preloadCalendar`) — in a chunk of its own. Until it lands the
 * popover holds about its size. (The import stays written out inside
 * dynamic(): Next matches the call to its chunk by it.)
 */
const Calendar = dynamic(
  async () => await import("@/components/ui/calendar").then((m) => m.Calendar),
  { ssr: false, loading: () => <div className="h-60 w-48" /> }
);
const preloadCalendar = () => {
  import("@/components/ui/calendar").catch(() => {
    // a failed load is next/dynamic's to report when the popover renders
  });
};

/** What ends a gesture on the time slider, committed or not. */
const GESTURE_ENDS = [
  "pointerup",
  "pointercancel",
  "touchcancel",
  "keyup",
] as const;

/** The day on the date button, "5. März 2026" (what date-fns' `d. MMMM
 *  yyyy` in `de` wrote; the browser's own German needs no locale data). */
const DAY_LABEL = new Intl.DateTimeFormat("de-DE", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

function formatMinutes(minutes: number): string {
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** True for a real instant — suncalc returns null (an Invalid Date before
 *  2.1) on days the sun never rises or sets. */
function isRealDate(date: Date | null | undefined): date is Date {
  return date instanceof Date && !Number.isNaN(date.getTime());
}

/** A sunrise/sunset label, or an em dash when there is no such moment. */
function sunTimeLabel(arrow: string, date: Date | null | undefined): string {
  return isRealDate(date)
    ? `${arrow} ${formatMinutes(minutesOfDay(date))}`
    : `${arrow} –`;
}

const STUDY_CHIP =
  "h-6 rounded-full px-2 font-mono text-[10px] tabular-nums text-muted-foreground data-pressed:border-ring data-pressed:bg-background data-pressed:text-foreground data-pressed:ring-1 data-pressed:ring-ring";

const dateKey = (d: { month: number; day: number }) => `${d.month}-${d.day}`;

/**
 * The shadow study's instants (plan 055): the equinox and the solstices
 * of the shown year, and four hours — one click each, and the whole grid
 * as one sheet.
 */
export const ShadowStudy = ({
  day,
  disabled,
  minutes,
  onStudy,
  ready,
  updateSun,
}: {
  day: Date;
  /** the picture style draws at its own instant: no study to make */
  disabled: boolean;
  minutes: number;
  onStudy: () => void;
  /** the scene is up: there is a picture to save */
  ready: boolean;
  updateSun: (day: Date, minutes: number) => void;
}) => {
  const today = STUDY_DATES.find(
    (d) => d.month === day.getMonth() && d.day === day.getDate()
  );
  return (
    <div className="flex flex-col gap-1.5" data-testid="shadow-study">
      <PanelNote>
        {disabled
          ? "Dieser Bildstil hat sein eigenes Licht: hier gibt es keine Studie."
          : "Ein Stichtag und eine Uhrzeit stellen die Sonne."}
      </PanelNote>
      <ToggleGroup
        aria-label="Stichtag"
        className="grid w-full grid-cols-3 gap-1"
        disabled={disabled}
        onValueChange={(value: string[]) => {
          const d = STUDY_DATES.find((s) => dateKey(s) === value[0]);
          if (d) {
            updateSun(new Date(day.getFullYear(), d.month, d.day), minutes);
          }
        }}
        size="sm"
        spacing={1}
        value={today ? [dateKey(today)] : []}
        variant="outline"
      >
        {STUDY_DATES.map((d) => (
          <ToggleGroupItem
            className={STUDY_CHIP}
            key={dateKey(d)}
            title={d.label}
            value={dateKey(d)}
          >
            {`${d.day}.${d.month + 1}.`}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <ToggleGroup
        aria-label="Uhrzeit"
        className="grid w-full grid-cols-4 gap-1"
        disabled={disabled}
        onValueChange={(value: string[]) => {
          const hour = Number(value[0]);
          if (hour) {
            updateSun(day, hour * 60);
          }
        }}
        size="sm"
        spacing={1}
        value={minutes % 60 === 0 ? [String(minutes / 60)] : []}
        variant="outline"
      >
        {STUDY_HOURS.map((hour) => (
          <ToggleGroupItem
            className={STUDY_CHIP}
            key={hour}
            value={String(hour)}
          >
            {`${hour}:00`}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <PanelRows className="mt-1">
        <PanelRow
          data-testid="export-study"
          disabled={disabled || !ready}
          icon={ImageDownIcon}
          label="Als Blatt speichern"
          note="Diese Ansicht an den drei Stichtagen zu vier Uhrzeiten"
          onClick={onStudy}
        />
      </PanelRows>
    </div>
  );
};

/** A date's minute of the day as a share of the day, else `fallback`. */
const dayShare = (date: Date | null | undefined, fallback: number) =>
  isRealDate(date) ? minutesOfDay(date) / (24 * 60) : fallback;

/** How high the sun stands, in words. */
function sunHeight(sun: SunState | null): string {
  if (!sun) {
    return "";
  }
  return sun.aboveHorizon
    ? `Sonne ${sun.altitudeDeg.toFixed(0)}° hoch`
    : "Sonne unter dem Horizont";
}

/** Sun and time: the date, the minute, and where the sun stands because of it. */
export const SunControls = ({
  day,
  latLng,
  minutes,
  onDefaultTime,
  onNow,
  ownLight,
  previewSun,
  sun,
  updateSun,
}: {
  day: Date;
  latLng: { lat: number; lng: number } | null;
  minutes: number;
  /** the picture style draws at its own instant (render-style.ts
   *  `OwnLight`): why the time does not apply, and the controls rest */
  ownLight: string | null;
  onDefaultTime: () => void;
  /** today, at the clock's minute */
  onNow: () => void;
  previewSun: (day: Date, minutes: number) => void;
  sun: SunState | null;
  updateSun: (day: Date, minutes: number) => void;
}) => {
  // The minute under the thumb while it moves: the thumb and the clock show
  // it at once, while the scene (once a frame) and the rest of the HUD (as
  // a transition) follow behind; letting go hands it over as the minute.
  const [moving, setMoving] = useState<number | null>(null);
  const shown = moving ?? minutes;
  // The slider commits only a gesture that ends on another value than it
  // began on, and not one the system cancels: whatever ends the gesture
  // hands over the minute it had reached, so the thumb is never left
  // holding a minute of its own.
  const dragging = moving !== null;
  const reached = useRef<number | null>(null);
  useEffect(() => {
    const settle = () => {
      const last = reached.current;
      reached.current = null;
      setMoving(null);
      if (last !== null) {
        updateSun(day, last);
      }
    };
    const listen = () => {
      for (const type of GESTURE_ENDS) {
        window.addEventListener(type, settle);
      }
      return () => {
        for (const type of GESTURE_ENDS) {
          window.removeEventListener(type, settle);
        }
      };
    };
    return dragging ? listen() : undefined;
  }, [dragging, day, updateSun]);
  const resting = ownLight !== null;
  const times = latLng ? sunTimesOn(day, latLng.lat, latLng.lng) : null;
  const sunrise = times?.sunrise;
  const sunset = times?.sunset;
  // The track is the day itself: night at both ends, the warm band anchored to
  // this date's real sunrise and sunset rather than to fixed hours.
  const rise = dayShare(sunrise, 0.29);
  const set = dayShare(sunset, 0.8);
  const gradient =
    "linear-gradient(90deg,#2a3050 0%," +
    `#4a4a78 ${(rise - 0.03) * 100}%,#f0c79a ${(rise + 0.02) * 100}%,` +
    `#dfe7ee 50%,#f0c79a ${(set - 0.02) * 100}%,#4a4a78 ${(set + 0.03) * 100}%,` +
    "#2a3050 100%)";
  return (
    <PanelSection
      aside={
        <div className="flex items-center gap-3">
          <PanelAction
            disabled={resting}
            id="sun-now"
            onClick={onNow}
            title="Heutiges Datum und aktuelle Uhrzeit"
          >
            Jetzt
          </PanelAction>
          <PanelAction
            disabled={resting}
            id="sun-default"
            onClick={onDefaultTime}
            title="Der 18. Juli, 14:00 Uhr: der Sommertag, mit dem die Szene startet und auf den ihr Licht abgestimmt ist"
          >
            Sommertag
          </PanelAction>
        </div>
      }
      title="Sonne und Zeit"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-2xl leading-none tabular-nums tracking-tight">
          {formatMinutes(shown)}
        </span>
        <Popover>
          <PopoverTrigger
            disabled={resting}
            onFocus={preloadCalendar}
            onPointerEnter={preloadCalendar}
            render={
              <Button
                className="h-7.5 justify-start font-normal text-xs"
                disabled={resting}
                id="sun-date"
                size="sm"
                variant="outline"
              />
            }
          >
            <CalendarIcon data-icon="inline-start" />
            {DAY_LABEL.format(day)}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-0">
            <Calendar onSelect={(d) => updateSun(d, minutes)} selected={day} />
          </PopoverContent>
        </Popover>
      </div>
      <Slider
        aria-label="Tageszeit"
        className="[&_[data-slot=slider-indicator]]:bg-transparent [&_[data-slot=slider-track]]:bg-[image:var(--sun-gradient)]"
        disabled={resting}
        id="sun-time"
        max={24 * 60 - 1}
        min={0}
        onValueChange={(next) => {
          reached.current = next;
          setMoving(next);
          // the scene follows a drag and a held key alike; the commit
          // comes at the release
          previewSun(day, next);
        }}
        onValueCommit={(value) => {
          reached.current = null;
          setMoving(null);
          updateSun(day, value);
        }}
        step={1}
        style={{ "--sun-gradient": gradient } as CSSProperties}
        value={shown}
      />
      <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums leading-none">
        <span title="Sonnenaufgang">{sunTimeLabel("↑", sunrise)}</span>
        {!ownLight && <span>{sunHeight(sun)}</span>}
        <span title="Sonnenuntergang">{sunTimeLabel("↓", sunset)}</span>
      </div>
      {ownLight && (
        <PanelNote
          className="rounded-lg bg-muted px-2.5 py-1.5"
          data-testid="own-light"
        >
          {ownLight}
        </PanelNote>
      )}
    </PanelSection>
  );
};
