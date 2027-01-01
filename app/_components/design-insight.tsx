"use client";

/**
 * What the *Entwurf* panel says of a design beyond its place (ADR 0054):
 * what one may ask *Frag die Stadt* about it, its brief (what the file
 * says of itself), the sight lines from where one stands to the site's
 * landmarks with and without it, and the variants picked with it —
 * switched one at a time, compared by their sight lines from one
 * standpoint. All of it stays in the page but what a question measures.
 */
import { EyeIcon, ScaleIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { designQuestions } from "@/lib/city/design-questions";
import { sightChange, sightToday } from "@/lib/city/design-sight";
import type { SightLine, SightPlace } from "@/lib/city/design-sight";
import type { DesignBrief } from "@/lib/city/design-brief";
import { whole } from "@/lib/city/card-lines";
import { variantMark } from "@/lib/city/design-variants";
import type { DesignStatus } from "./design-layer";
import { PanelNote } from "./panel-section";
import { settle } from "./scene-client";
import type { CityWalkHandle } from "./scene-client";
import { useSceneStatus } from "./scene-status";
import { useSite } from "./site-context";
import { sightPlaces } from "./wissen-landmarks";
import {
  compareVariants,
  showVariant,
  useVariants,
  variantAt,
} from "./design-variants-store";
import type { DesignVariant } from "./design-variants-store";

type Controls = () => CityWalkHandle["design"] | null;

const SIGHT_NOTE =
  "Von der Kamera aus, mit den Gebäuden in der Nähe und dem Gelände; fernere Gebäude und Bäume zählen nicht. Nur auf diesem Gerät gerechnet.";

/** The questions the design can be asked, and what goes out with one. */
const AskView = ({ onAsk }: { onAsk: (question: string) => void }) => {
  const { isMobile, setOpen } = useSidebar();
  const { list } = useVariants();
  const ask = (question: string) => {
    // a phone's drawer covers the chat
    if (isMobile) {
      setOpen(false);
    }
    onAsk(question);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium text-[11px]">Frag die Stadt</span>
      <div className="flex flex-col items-stretch gap-1">
        {designQuestions(Math.max(1, list.length)).map((q) => (
          <Button
            className="h-auto justify-start whitespace-normal py-1 text-left"
            data-testid="design-question"
            key={q}
            onClick={() => ask(q)}
            size="sm"
            type="button"
            variant="outline"
          >
            <SparklesIcon data-icon="inline-start" />
            {q}
          </Button>
        ))}
      </div>
      <PanelNote>
        Gemessen wird auf diesem Gerät. Mit der Antwort gehen Titel, Lage, Maße
        und Messwerte des Entwurfs an deinen KI-Anbieter, aus der Karte eines
        Bauteils auch dessen Name, nie die Datei oder ihre Geometrie.
      </PanelNote>
    </div>
  );
};

/** The design's brief: its facts, its copyright. */
const BriefView = ({ brief }: { brief: DesignBrief }) => (
  <div className="flex flex-col gap-1">
    {brief.facts.length > 0 && (
      <dl className="grid grid-cols-[fit-content(40%)_1fr] gap-x-2 gap-y-0.5 text-[11px] leading-snug">
        {brief.facts.map((fact) => (
          <div className="contents" key={fact.label}>
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="min-w-0 break-words">{fact.value}</dd>
          </div>
        ))}
      </dl>
    )}
    {brief.copyright && <PanelNote>{brief.copyright}</PanelNote>}
  </div>
);

/** The site's landmarks for the sight lines (wissen-landmarks.ts). */
function useSightPlaces(): () => Promise<SightPlace[]> {
  const site = useSite();
  const landmarks = useSceneStatus("site")?.landmarks;
  return async () => await sightPlaces(site.id, landmarks ?? []);
}

/** One landmark's line: its name and distance, today, the change. */
const SightRow = ({ line }: { line: SightLine }) => (
  <li className="leading-snug">
    <span className="font-medium">{line.name}</span>{" "}
    <span className="text-muted-foreground">
      · {whole.format(line.distance)} m
    </span>
    <br />
    <span className="text-muted-foreground">
      {sightToday(line)}
      {line.today === null ? "" : `, ${sightChange(line)}`}
    </span>
  </li>
);

/** The sight lines from where one stands, at a press. `hidden`: the
 *  buildings in the design's outline set aside, missing from both sums. */
const SightView = ({
  controls,
  hidden,
}: {
  controls: Controls;
  hidden: number;
}) => {
  const [lines, setLines] = useState<SightLine[] | null>(null);
  const [busy, setBusy] = useState(false);
  const places = useSightPlaces();
  const ask = async () => {
    const c = controls();
    if (!c) {
      return;
    }
    setBusy(true);
    try {
      setLines(await c.sightLines(await places()));
    } catch (error) {
      setBusy(false);
      throw error;
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Button
        disabled={busy}
        onClick={() => settle(ask())}
        size="sm"
        title="Ab welcher Höhe die Wahrzeichen von hier zu sehen sind, heute und mit dem Entwurf"
        type="button"
        variant="outline"
      >
        <EyeIcon data-icon="inline-start" />
        {busy ? "Rechnet …" : "Sichtachsen von hier"}
      </Button>
      {lines && lines.length === 0 && (
        <PanelNote>Kein Wahrzeichen in Reichweite.</PanelNote>
      )}
      {lines && lines.length > 0 && (
        <>
          <ul className="flex flex-col gap-1 text-[11px]">
            {lines.map((line) => (
              <SightRow key={line.name} line={line} />
            ))}
          </ul>
          <PanelNote>
            {SIGHT_NOTE}
            {hidden > 0 &&
              ` Die ${hidden} ausgeblendeten Gebäude im Umriss des Entwurfs fehlen in beiden Rechnungen.`}
          </PanelNote>
        </>
      )}
    </div>
  );
};

/** The label of a variant: its title once read, else its file. */
function variantLabel({ files, title }: DesignVariant): string {
  return title ?? files[0].name.replace(/\.[^.]+$/u, "");
}

/** "ab 47 m" over a landmark's foot, or "verdeckt". */
function seenFrom(h: number | null): string {
  return h === null ? "verdeckt" : `ab ${whole.format(h)} m`;
}

/** The comparison's line for one landmark: today, then each variant. */
function compareLine(
  lines: readonly (SightLine | undefined)[],
  today: SightLine
): string {
  const marks = lines.map(
    (line, k) => `${variantMark(k)} ${line ? seenFrom(line.withDesign) : "–"}`
  );
  return `heute ${seenFrom(today.today)} · ${marks.join(" · ")}`;
}

/** The variants picked together: which is in the city (the design named
 *  `shown`), the switch, and their sight lines from one standpoint side by
 *  side. */
const VariantsView = ({
  controls,
  shown,
}: {
  controls: Controls;
  shown: string;
}) => {
  const { list, busy, error, compared } = useVariants();
  const places = useSightPlaces();
  if (list.length < 2) {
    return null;
  }
  const active = variantAt(list, shown);
  const show = (k: number) => {
    const c = controls();
    settle(c ? showVariant(c, k) : undefined);
  };
  const compare = () => {
    const c = controls();
    settle(c ? compareVariants(c, places) : undefined);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium text-[11px]" id="design-variants">
        Varianten{" "}
        <span className="text-muted-foreground">(eine in der Stadt)</span>
      </span>
      <ToggleGroup
        aria-labelledby="design-variants"
        className="w-full flex-col items-stretch"
        deselectable={false}
        disabled={busy}
        onValueChange={(value: string[]) => {
          const k = Number(value[0]);
          if (Number.isInteger(k) && k !== active) {
            show(k);
          }
        }}
        orientation="vertical"
        size="sm"
        spacing={1}
        value={[String(active)]}
        variant="outline"
      >
        {list.map((v, k) => (
          <ToggleGroupItem
            className="justify-start truncate px-2 data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
            key={v.files[0].name}
            value={String(k)}
          >
            {variantMark(k)} · {variantLabel(v)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        disabled={busy}
        onClick={compare}
        size="sm"
        title="Lädt jede Variante nacheinander und rechnet ihre Sichtachsen vom selben Standpunkt"
        type="button"
        variant="outline"
      >
        <ScaleIcon data-icon="inline-start" />
        {busy ? "Rechnet …" : "Sichtachsen vergleichen"}
      </Button>
      {error && (
        <p className="text-[11px] text-destructive leading-snug" role="alert">
          {error}
        </p>
      )}
      {compared && (
        <>
          <ul className="flex flex-col gap-1 text-[11px]">
            {compared[0].map((line, i) => (
              <li className="leading-snug" key={line.name}>
                <span className="font-medium">{line.name}</span>
                <br />
                <span className="text-muted-foreground">
                  {compareLine(
                    compared.map((lines) => lines[i]),
                    line
                  )}
                </span>
              </li>
            ))}
          </ul>
          <PanelNote>
            Höhen über dem Fuß des Wahrzeichens. {SIGHT_NOTE}
          </PanelNote>
        </>
      )}
    </div>
  );
};

/** All of it, as the panel shows it under a loaded design. */
export const DesignInsight = ({
  controls,
  onAsk,
  status,
}: {
  controls: Controls;
  onAsk: (question: string) => void;
  status: DesignStatus;
}) => (
  <>
    <AskView onAsk={onAsk} />
    {status.brief && <BriefView brief={status.brief} />}
    <VariantsView controls={controls} shown={status.name} />
    <SightView controls={controls} hidden={status.hidden} />
  </>
);
