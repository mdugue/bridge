"use client";

/**
 * A ranking under its answer (Frag die Stadt, „Zählen und messen“): the
 * places `rangfolge` returned (lib/city/ask-measure.ts) as bars, longest
 * first — the tallest, the oldest, the longest — each a button that flies
 * to its place, as a place named in the text does. Drawn from the tool's
 * own result, never from the model's words.
 */
import type { AskPlace } from "./ask-scene-tools";

/** One place of a ranking, as the tool returns it. */
interface RankRow {
  name: string;
  platz: number;
  wert: number;
  x: number;
  y: number;
  z?: number;
}

/** A ranking the card can draw. */
export interface RankView {
  /** what the ranking is of and where, in words */
  caption: string;
  /** what it orders by: an age bar counts the years since */
  measure: "alter" | "hoehe" | "laenge";
  rows: RankRow[];
}

const KINDS: Record<string, string> = {
  baeume: "Bäume",
  gebaeude: "Gebäude",
  denkmale: "Denkmale",
  bruecken: "Brücken",
  haltestellen: "Haltestellen",
  wahrzeichen: "Wahrzeichen",
};

const METRES = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

/** The year an age bar counts to: the page's, read once. */
const THIS_YEAR = new Date().getFullYear();

const MEASURES = {
  alter: "Alter",
  hoehe: "Höhe",
  laenge: "Länge",
} as const;

const isRow = (r: unknown): r is RankRow => {
  const row = r as Partial<RankRow> | null;
  return (
    typeof row?.name === "string" &&
    typeof row.platz === "number" &&
    typeof row.wert === "number" &&
    typeof row.x === "number" &&
    typeof row.y === "number"
  );
};

/** The ranking a `rangfolge` result holds; null for anything else. */
export function rankView(output: unknown): RankView | null {
  const o = output as {
    nach?: unknown;
    rangfolge?: unknown;
    umkreis_m?: unknown;
    was?: unknown;
  } | null;
  const measure = o?.nach;
  if (
    !Array.isArray(o?.rangfolge) ||
    !(measure === "alter" || measure === "hoehe" || measure === "laenge")
  ) {
    return null;
  }
  const rows = o.rangfolge.filter(isRow);
  if (rows.length === 0) {
    return null;
  }
  const where =
    typeof o.umkreis_m === "number"
      ? `im Umkreis von ${o.umkreis_m} m`
      : "im ganzen Stadtmodell";
  const what = KINDS[String(o.was)] ?? "Orte";
  return {
    caption: `${what} nach ${MEASURES[measure]}, ${where}`,
    measure,
    rows,
  };
}

/** A bar's length: the value, or for an age the years since. */
function barOf(view: RankView, wert: number, now: number): number {
  return view.measure === "alter" ? Math.max(now - wert, 0) : wert;
}

export const RankBars = ({
  onPlace,
  view,
}: {
  onPlace: ((place: AskPlace) => void) | null;
  view: RankView;
}) => {
  const now = THIS_YEAR;
  const longest = Math.max(
    ...view.rows.map((r) => barOf(view, r.wert, now)),
    1
  );
  return (
    <figure className="mt-1 flex flex-col gap-1" data-testid="ask-rank">
      <figcaption className="text-[10.5px] text-muted-foreground">
        {view.caption}
      </figcaption>
      <ol className="flex flex-col gap-0.5">
        {view.rows.map((r) => {
          const share = barOf(view, r.wert, now) / longest;
          const label =
            view.measure === "alter"
              ? `seit ${r.wert}`
              : `${METRES.format(r.wert)} m`;
          const place: AskPlace = {
            name: r.name,
            x: r.x,
            y: r.y,
            ...(r.z === undefined ? {} : { z: r.z }),
          };
          return (
            <li key={r.platz}>
              <button
                className="group grid w-full grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-1.5 rounded-sm text-left text-[11.5px] enabled:hover:bg-muted/60 disabled:cursor-default"
                data-testid="ask-rank-row"
                disabled={!onPlace}
                onClick={() => onPlace?.(place)}
                type="button"
              >
                <span className="text-muted-foreground tabular-nums">
                  {r.platz}.
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{r.name}</span>
                  <span
                    aria-hidden
                    className="h-1 rounded-full bg-primary/60"
                    style={{ width: `${Math.max(share * 100, 3)}%` }}
                  />
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </figure>
  );
};
