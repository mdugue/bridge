"use client";

/**
 * The loaded designs side by side, under their bar (design-bar.tsx, ADR
 * 0054): what each does to the sight lines from where one stands, worked
 * out as one moves, and what its file says of it. A column's head puts
 * that design in the city. What holds for all of them is said once. All of
 * it stays in the page.
 */
import { Button } from "@ui-sdk/react/button";
import { cn } from "cn";
import type { ReactNode } from "react";
import { sizeLine, whole } from "@/lib/city/card-lines";
import type { DesignBrief } from "@/lib/city/design-brief";
import { leftAlone, seenFrom, sightWord } from "@/lib/city/sight-words";
import type { SightStudy, SightView } from "@/lib/city/design-sight";
import { factRows } from "@/lib/city/design-variants";
import type { DesignStatus } from "./design-layer";
import { PanelNote } from "./panel-section";

/** A design as the bar and the comparison show it. */
export interface DesignEntry {
  /** its file, which names it in the scene's reports */
  name: string;
  /** A, B, … among variants, "" for the one design */
  mark: string;
  /** its title, and the same without what its variants share */
  title: string;
  label: string;
  brief: DesignBrief | null;
  size: DesignStatus["size"] | null;
}

const CELL = "border-border/60 border-t px-2.5 py-1.5 text-left align-top";
/** The first column stays while the others are scrolled by. */
const LABEL = cn(
  CELL,
  "sticky left-0 z-1 w-36 min-w-28 bg-popover font-normal text-muted-foreground max-md:w-28"
);

const Group = ({ children, span }: { children: ReactNode; span: number }) => (
  <tr>
    <th
      className="border-t px-2.5 pt-3 pb-1 text-left font-semibold text-xs"
      colSpan={span}
      scope="rowgroup"
    >
      <span className="sticky left-2.5">{children}</span>
    </th>
  </tr>
);

/** A row's values: one that holds for every design stands across them. */
const Values = ({
  same,
  shown,
  values,
}: {
  /** what it says for all of them at once, where they do not differ */
  same?: ReactNode;
  /** the column in the city, -1 for none */
  shown: number;
  values: readonly { key: string; value: ReactNode }[];
}) =>
  same && values.length > 1 ? (
    <td className={CELL} colSpan={values.length}>
      {same}
    </td>
  ) : (
    values.map(({ key, value }, column) => (
      <td className={cn(CELL, column === shown && "bg-accent/60")} key={key}>
        {value}
      </td>
    ))
  );

/** One landmark: how it is seen today, and what each design does to it. */
const SightRow = ({
  entries,
  names,
  shown,
  study,
}: {
  entries: readonly DesignEntry[];
  /** the designs the study is past, by file */
  names: readonly string[];
  shown: number;
  study: SightStudy;
}) => {
  const words = entries.map((e) => ({
    key: e.name,
    said: sightWord(study, names.indexOf(e.name)),
  }));
  return (
    <tr>
      <th className={LABEL} scope="row">
        <span className="font-medium text-foreground">{study.name}</span>
        <br />
        {whole.format(study.distance)} m · heute {seenFrom(study.today)}
      </th>
      <Values
        shown={shown}
        values={words.map(({ key, said }) => ({
          key,
          value: (
            <>
              <span
                className={cn(
                  "tabular-nums",
                  said?.loses ? "font-semibold" : "text-muted-foreground"
                )}
              >
                {said?.word ?? "–"}
              </span>
              {said?.rest && (
                <span className="text-muted-foreground"> · {said.rest}</span>
              )}
            </>
          ),
        }))}
      />
    </tr>
  );
};

/** One fact of each design. */
const FactRow = ({
  entries,
  label,
  shown,
  values,
}: {
  entries: readonly DesignEntry[];
  label: string;
  shown: number;
  values: readonly (string | null)[];
}) => (
  <tr>
    <th className={LABEL} scope="row">
      {label}
    </th>
    <Values
      same={
        values.every((v) => v === values[0]) && (
          <>
            {values[0]}
            <span className="text-muted-foreground"> (bei allen)</span>
          </>
        )
      }
      shown={shown}
      values={entries.map((e, k) => ({ key: e.name, value: values[k] ?? "–" }))}
    />
  </tr>
);

/** The landmarks' names, null without any. */
const namesOf = (studies: readonly SightStudy[]) =>
  studies.length > 0 ? studies.map((s) => s.name).join(", ") : null;

/** What the sight lines count, and what they leave out. `same`: the
 *  landmarks no design takes anything of. */
function sightNote(
  view: SightView | null,
  same: readonly SightStudy[],
  designs: number,
  replaced: number
): string {
  if (!view) {
    return "Rechnet …";
  }
  if (view.studies.length === 0) {
    return "Kein Wahrzeichen in Reichweite.";
  }
  const unchanged = namesOf(same);
  const hidden = namesOf(view.studies.filter((s) => s.today === null));
  return [
    unchanged &&
      `Mit ${designs > 1 ? "jedem" : "dem"} Entwurf wie heute zu sehen: ${unchanged}.`,
    hidden && `Von hier heute schon verdeckt: ${hidden}.`,
    "„Ab“ nennt die Höhe über dem Fuß des Wahrzeichens, von der an es zu sehen ist. Von der Kamera aus, mit den Gebäuden in der Nähe und dem Gelände; fernere Gebäude und Bäume zählen nicht. Nur auf diesem Gerät gerechnet.",
    replaced > 0 &&
      `Die ${replaced} ausgeblendeten Gebäude im Umriss des Entwurfs fehlen in allen Rechnungen.`,
  ]
    .filter(Boolean)
    .join(" ");
}

const Sights = ({
  entries,
  onAll,
  replaced,
  shown,
  view,
}: {
  entries: readonly DesignEntry[];
  onAll: (() => void) | null;
  replaced: number;
  shown: number;
  view: SightView | null;
}) => {
  const missing =
    onAll && view && entries.some((e) => !view.names.includes(e.name));
  const span = entries.length + 1;
  const files = entries.map((e) => e.name);
  const seen = view?.studies.filter((s) => s.today !== null) ?? [];
  const same = seen.filter((s) => leftAlone(s, files, view?.names ?? []));
  const changed = seen.filter((s) => !same.includes(s));
  return (
    <tbody>
      <Group span={span}>
        Sichtachsen von hier{" "}
        <span className="font-normal text-[11px] text-muted-foreground max-md:hidden">
          rechnet mit, während du dich bewegst
        </span>
        {missing && (
          <Button
            className="ml-1 h-7 rounded-lg bg-accent px-2 font-medium text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9"
            onClick={onAll}
            title="Stellt jeden Entwurf kurz in die Stadt und rechnet von hier aus"
          >
            Für alle rechnen
          </Button>
        )}
      </Group>
      {changed.map((study) => (
        <SightRow
          entries={entries}
          key={study.name}
          names={view?.names ?? []}
          shown={shown}
          study={study}
        />
      ))}
      <tr>
        <td className={CELL} colSpan={span}>
          <PanelNote className="sticky left-2.5 w-fit max-w-[min(44rem,calc(100cqw-1.5rem))]">
            {sightNote(view, same, entries.length, replaced)}
          </PanelNote>
        </td>
      </tr>
    </tbody>
  );
};

/** What the files say of their designs, and how large each is. */
const Facts = ({
  entries,
  shown,
}: {
  entries: readonly DesignEntry[];
  shown: number;
}) => {
  const rows = [
    {
      label: "Ausdehnung",
      values: entries.map((e) => (e.size ? sizeLine(e.size) : null)),
    },
    ...factRows(entries.map((e) => e.brief?.facts ?? [])),
    {
      label: "Urheber",
      values: entries.map((e) => e.brief?.copyright ?? null),
    },
  ];
  return (
    <tbody>
      <Group span={entries.length + 1}>Steckbrief</Group>
      {rows
        .filter(({ values }) => values.some(Boolean))
        .map((row) => (
          <FactRow entries={entries} key={row.label} shown={shown} {...row} />
        ))}
    </tbody>
  );
};

export const DesignCompare = ({
  entries,
  onAll,
  onShow,
  replaced,
  shown,
  view,
}: {
  entries: readonly DesignEntry[];
  /** puts in the city, one after another, the designs `view` lacks; null
   *  while they come by themselves */
  onAll: (() => void) | null;
  onShow: (column: number) => void;
  /** the buildings in the design's outline set aside */
  replaced: number;
  /** the column in the city, -1 for none */
  shown: number;
  view: SightView | null;
}) => (
  <section
    aria-label="Entwürfe im Vergleich"
    className="pointer-events-auto max-h-[min(25rem,48svh)] w-full max-w-5xl overflow-auto overscroll-contain rounded-2xl border bg-popover text-popover-foreground shadow-lg select-text"
  >
    <table className="w-full border-separate border-spacing-0 text-[11px] leading-snug">
      <caption className="sr-only">
        Die geladenen Entwürfe nebeneinander
      </caption>
      <thead>
        <tr>
          <th className="sticky top-0 left-0 z-3 bg-popover" scope="col">
            <span className="sr-only">Merkmal</span>
          </th>
          {entries.map((e, column) => (
            <th
              className={cn(
                "sticky top-0 z-2 min-w-36 bg-popover p-1 text-left align-top font-normal max-md:min-w-30"
              )}
              key={e.name}
              scope="col"
            >
              <Button
                aria-pressed={column === shown}
                className="flex w-full items-start gap-1.5 rounded-lg px-1.5 py-1.5 text-left font-semibold text-xs leading-snug outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent"
                onClick={() => onShow(column)}
                title={`${e.title} in die Stadt stellen`}
              >
                {e.mark && (
                  <span className="text-muted-foreground">{e.mark}</span>
                )}
                <span className="line-clamp-2">{e.label}</span>
              </Button>
            </th>
          ))}
        </tr>
      </thead>
      <Sights
        entries={entries}
        onAll={onAll}
        replaced={replaced}
        shown={shown}
        view={view}
      />
      <Facts entries={entries} shown={shown} />
    </table>
  </section>
);
