"use client";

/**
 * What the *Entwurf* panel says of a design beyond its place (ADR 0054):
 * its brief (what the file says of itself), the sight lines from where
 * one stands to the site's landmarks with and without it, and the
 * variants picked with it — switched one at a time, compared by their
 * sight lines from one standpoint. All of it stays in the page.
 */
import { EyeIcon, ScaleIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sightChange, sightToday } from "@/lib/city/design-sight";
import type { SightLine, SightPlace } from "@/lib/city/design-sight";
import type { DesignBrief } from "@/lib/city/design-brief";
import { variantMark } from "@/lib/city/design-variants";
import { settle } from "./scene-client";
import type { CityWalkHandle } from "./scene-client";
import { useSceneStatus } from "./scene-status";
import { useSite } from "./site-context";
import { wissenLandmarks } from "./wissen-landmarks";
import {
  setVariantsState,
  useVariants,
  variantFiles,
  variantsState,
} from "./design-variants-store";

type Controls = () => CityWalkHandle["design"] | null;

const NOTE = "text-[11px] text-muted-foreground leading-snug";
const metre = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const SIGHT_NOTE =
  "Von der Kamera aus, mit den geladenen Gebäuden und dem Gelände, ohne Bäume. Nur auf diesem Gerät gerechnet.";

/** The design's brief: its facts, its copyright. */
export const BriefView = ({ brief }: { brief: DesignBrief }) => (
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
    {brief.copyright && <span className={NOTE}>{brief.copyright}</span>}
  </div>
);

/**
 * The site's landmarks as the sight lines take them, each with the ground
 * and the footprint's reach the twin knows for it (`/api/wissen`, the
 * site's own route): a landmark on a tile not loaded yet still stands on
 * its ground.
 */
function useSightPlaces(): () => Promise<SightPlace[]> {
  const site = useSite();
  const landmarks = useSceneStatus("site")?.landmarks;
  return async () => {
    const places = await wissenLandmarks(site.id);
    const known = new Map(places.map((p) => [p.id, p]));
    return (landmarks ?? []).map((l) => {
      const k = known.get(l.id);
      return { name: l.name, x: l.x, y: l.y, h: l.h, z: k?.z, r: k?.r };
    });
  };
}

/** One landmark's line: its name and distance, today, the change. */
const SightRow = ({ line }: { line: SightLine }) => (
  <li className="leading-snug">
    <span className="font-medium">{line.name}</span>{" "}
    <span className="text-muted-foreground">
      · {metre.format(line.distance)} m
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
export const SightView = ({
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
        <span className={NOTE}>Kein Wahrzeichen in Reichweite.</span>
      )}
      {lines && lines.length > 0 && (
        <>
          <ul className="flex flex-col gap-1 text-[11px]">
            {lines.map((line) => (
              <SightRow key={line.name} line={line} />
            ))}
          </ul>
          <span className={NOTE}>
            {SIGHT_NOTE}
            {hidden > 0 &&
              ` Die ${hidden} ausgeblendeten Gebäude im Umriss des Entwurfs fehlen in beiden Rechnungen.`}
          </span>
        </>
      )}
    </div>
  );
};

/** The label of a variant: its title once read, else its file. */
function variantLabel(v: { file: string; title: string | null }): string {
  return v.title ?? v.file.replace(/\.[^.]+$/u, "");
}

/** Puts variant `k` in the scene: the one there keeps its placement
 *  where it was moved, `k` is loaded with its own. */
async function switchTo(controls: Controls, k: number): Promise<void> {
  const c = controls();
  const { list, active } = variantsState();
  const next = list[k];
  if (!(c && next)) {
    return;
  }
  const status = await c.status();
  const shown = list[active];
  if (shown && status && status.name === shown.file) {
    const moved = !(status.source === "file" || status.source === "file-plan");
    shown.placement = moved ? await c.placementText() : null;
  }
  setVariantsState({ ...variantsState(), active: k });
  await c.load(variantFiles(next));
  const loaded = await c.status();
  next.title = loaded?.brief?.title ?? null;
  setVariantsState({ ...variantsState() });
}

/** "ab 47 m" over a landmark's foot, or "verdeckt". */
function seenFrom(h: number | null): string {
  return h === null ? "verdeckt" : `ab ${metre.format(h)} m`;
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

/** The variants picked together: which is in the scene, the switch, and
 *  their sight lines from one standpoint side by side. */
export const VariantsView = ({ controls }: { controls: Controls }) => {
  const { list, active, compared } = useVariants();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const places = useSightPlaces();
  if (list.length < 2) {
    return null;
  }
  // a variant that cannot be read says so here, as a picked file does
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : String(error_));
    }
    setBusy(false);
  };
  const compare = async () => {
    const c = controls();
    if (!c) {
      return;
    }
    const start = variantsState().active;
    const known = await places();
    const results: SightLine[][] = [];
    for (let k = 0; k < list.length; k += 1) {
      await switchTo(controls, k);
      results.push(await c.sightLines(known));
    }
    await switchTo(controls, start);
    setVariantsState({ ...variantsState(), compared: results });
  };
  const first = compared?.[0] ?? null;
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
            settle(run(async () => await switchTo(controls, k)));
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
            key={v.file}
            value={String(k)}
          >
            {variantMark(k)} · {variantLabel(v)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button
        disabled={busy}
        onClick={() => settle(run(compare))}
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
      {first && compared && (
        <>
          <ul className="flex flex-col gap-1 text-[11px]">
            {first.map((line, i) => (
              <li className="leading-snug" key={line.name}>
                <span className="font-medium">{line.name}</span>
                <br />
                <span className="text-muted-foreground">
                  {compareLine(
                    compared.map((lines) => lines?.[i]),
                    line
                  )}
                </span>
              </li>
            ))}
          </ul>
          <span className={NOTE}>
            Höhen über dem Fuß des Wahrzeichens. {SIGHT_NOTE}
          </span>
        </>
      )}
    </div>
  );
};

/** The three together, as the panel shows them under a loaded design —
 *  the panel loads this module only once a design is there. */
export const DesignInsight = ({
  brief,
  controls,
  hidden,
}: {
  brief: DesignBrief | null;
  controls: Controls;
  hidden: number;
}) => (
  <>
    {brief && <BriefView brief={brief} />}
    <VariantsView controls={controls} />
    <SightView controls={controls} hidden={hidden} />
  </>
);
