/**
 * A measured design in the words *Frag die Stadt* answers from (ADR 0054,
 * 0056): the scene's figures (design-figures.ts) as `miss_entwurf` gives
 * them to the model — rounded, in German keys, each with what it counts —
 * and a comparison of variants side by side. What is not measured is not
 * here: no estimate, no norm's verdict, no noise, no wind. No THREE, no
 * DOM.
 */
import { towardCompass } from "./compass";
import { LEAST_SUN_DEG, STEP_MINUTES } from "./design-figures";
import type {
  DesignFigures,
  DesignNeighbour,
  DesignShade,
} from "./design-figures";
import type { SightLine } from "./design-sight";

/** The day sunlight is judged by in Germany where none is asked for. */
export const SUN_DAY = "03-21";
/** The most variants one call measures. */
export const VARIANTS_MOST = 4;
/** With several, each lists fewer of its neighbours. */
const LISTED = { one: 8, several: 4 };

/** One design as it was measured. */
export interface MeasuredDesign {
  /** its mark among the variants ("A"), null for a single design */
  mark: string | null;
  /** whether it stands in the city when the answer is read */
  shown: boolean;
  figures: DesignFigures;
  /** from where the visitor stood, null where not asked */
  sight: readonly SightLine[] | null;
}

/** What the answer says besides the figures. */
export interface DesignQuestion {
  /** whether the sizes and the neighbours were asked for */
  sizes: boolean;
  /** the minute of `day` its shadow was asked at, null: none */
  shadow: { day: string; minutes: number } | null;
  /** the place a gap was asked to */
  to: string | null;
  /** variants there are beyond those measured */
  left: number;
}

/** The day and the minute `miss_entwurf` was asked for, those of `year`
 *  where it named none; null for one there is not. */
export function askedMoment(
  ask: { datum?: string; uhrzeit?: string },
  year: number
): { day: string; minutes: number } | null {
  const day = ask.datum ?? `${year}-${SUN_DAY}`;
  const [h, m] = (ask.uhrzeit ?? "12:00").split(":").map(Number);
  const at = new Date(`${day}T12:00:00Z`);
  // (the 30th of February reads as a day in March)
  const real = !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
  return real && h < 24 && m < 60 ? { day, minutes: h * 60 + m } : null;
}

/** To one decimal; a whole number from 100 on. */
const metres = (v: number) =>
  Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
const tenth = (v: number) => Math.round(v * 10) / 10;

const DAY = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "long",
  timeZone: "UTC",
});
const dayText = (day: string) => DAY.format(new Date(`${day}T12:00:00Z`));

/** "10:45" for 645 minutes. */
export const clockText = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(Math.round(minutes % 60)).padStart(2, "0")}`;

/** A place as `zeige` takes it. */
const placeOf = (p: {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number | null;
}) => ({
  x: Math.round(p.x),
  y: Math.round(p.y),
  z: Math.round(p.z),
  ...(p.h === null ? {} : { h: metres(p.h) }),
  r: Math.round(p.r),
});

const nameOf = (n: DesignNeighbour) =>
  n.name || n.addr || "Gebäude ohne Namen und Adresse";

/** A neighbour's gap, and that it stands in the design where it does. */
const gapFields = (gap: number) =>
  gap > 0
    ? { abstand_m: metres(gap) }
    : { abstand_m: 0, ueberschneidet_den_entwurf: true };

const neighbourPlace = (n: DesignNeighbour) => placeOf({ ...n, h: n.height });

function sizeFields(f: DesignFigures, listed: number) {
  return {
    masse: {
      hoehe_m: metres(f.height),
      ...(f.overGround === null
        ? {}
        : { hoehe_ueber_tiefstem_gelaende_m: metres(f.overGround) }),
      oberkante_m_ue_nn: tenth(f.top),
      ...(f.area === null ? {} : { grundflaeche_von_oben_m2: metres(f.area) }),
      laenge_m: metres(f.length),
      breite_m: metres(f.width),
      bauteile_der_datei: f.parts,
    },
    ...(f.stands ? besideFields(f, listed) : {}),
  };
}

/** What it takes the place of and what stands beside it. */
function besideFields(f: DesignFigures, listed: number) {
  return {
    ersetzt_gebaeude: f.replaced.count,
    ...(f.replaced.names.length > 0 ? { ersetzt_namen: f.replaced.names } : {}),
    naechste_gebaeude: f.near.slice(0, listed).map((n) => ({
      name: nameOf(n),
      ...gapFields(n.gap),
      richtung: towardCompass(n.bearing),
      ...(n.height === null ? {} : { hoehe_m: metres(n.height) }),
      lage: neighbourPlace(n),
    })),
  };
}

function shadeFields(shade: DesignShade, listed: number) {
  return {
    besonnung: {
      tag: dayText(shade.day),
      untersuchte_gebaeude: shade.looked,
      gebaeude_mit_weniger_sonne: shade.losing,
      gebaeude_mit_mehr_sonne: shade.gaining,
      am_staerksten_betroffen: shade.buildings.slice(0, listed).map((b) => ({
        name: nameOf(b),
        ...gapFields(b.gap),
        // at the facade's hardest hit point
        sonnenstunden_heute: tenth(b.sun.today),
        sonnenstunden_mit_entwurf: tenth(b.sun.withDesign),
        verlust_stunden: tenth(b.sun.today - b.sun.withDesign),
        fassade_mit_verlust_m2: Math.round(b.sun.lostArea),
        ...(b.sun.darkest === null
          ? {}
          : { schatten_am_groessten_um: clockText(b.sun.darkest) }),
        lage: neighbourPlace(b),
      })),
    },
  };
}

function shadowFields(
  { shadow: s }: DesignFigures,
  { day, minutes }: { day: string; minutes: number }
) {
  const at = { tag: dayText(day), um: clockText(minutes) };
  return {
    schattenwurf_auf_ebenem_boden: s
      ? {
          ...at,
          laenge_m: metres(s.length),
          faellt_nach: towardCompass(s.toward),
          sonnenhoehe_grad: tenth(s.sun),
        }
      : { ...at, hinweis: "Die Sonne steht unter dem Horizont." },
  };
}

/** The landmarks the design hides more of, by the metre a card counts. */
const hiddenMore = (lines: readonly SightLine[]) =>
  lines.filter((l) => Math.round(l.lost) >= 1).length;

const sightFields = (lines: readonly SightLine[]) => ({
  wahrzeichen_schlechter_zu_sehen: hiddenMore(lines),
  sichtachsen: lines.map((l) => ({
    name: l.name,
    entfernung_m: metres(l.distance),
    heute: l.today === null ? "verdeckt" : `ab ${metres(l.today)} m Höhe`,
    ...(l.today === null
      ? {}
      : {
          mit_entwurf:
            l.withDesign === null
              ? "ganz verdeckt"
              : `ab ${metres(l.withDesign)} m Höhe`,
          davon_neu_verdeckt_m: metres(l.lost),
        }),
  })),
});

function designFields(d: MeasuredDesign, q: DesignQuestion, listed: number) {
  const { figures: f } = d;
  return {
    ...(d.mark ? { variante: d.mark } : {}),
    ...(f.title ? { titel: f.title } : {}),
    steht_gerade_in_der_stadt: d.shown,
    lage: placeOf({ ...f.at, h: f.overGround ?? f.height }),
    ...(q.sizes ? sizeFields(f, listed) : {}),
    ...(f.to && q.to
      ? {
          abstand_zu: {
            name: q.to,
            ...gapFields(f.to.gap),
            gemessen_bis: f.to.building
              ? "zur nächsten Wand des Gebäudes"
              : "zum genannten Punkt",
          },
        }
      : {}),
    ...(f.shade ? shadeFields(f.shade, listed) : {}),
    ...(q.shadow && f.stands ? shadowFields(f, q.shadow) : {}),
    ...(d.sight ? sightFields(d.sight) : {}),
  };
}

/** The sum of the hours the listed neighbours lose, and the most one
 *  does. */
const lossOf = (shade: DesignShade | null) =>
  Math.max(
    0,
    ...(shade?.buildings ?? []).map((b) => b.sun.today - b.sun.withDesign)
  );

/** The variants against the first: what a comparison asks, subtracted
 *  here and not by the model. */
function comparison(designs: readonly MeasuredDesign[]) {
  const [a, ...rest] = designs;
  return rest.map((b) => {
    const [f, g] = [a.figures, b.figures];
    return {
      variante: `${b.mark} gegenüber ${a.mark}`,
      hoehe_m: metres(g.height - f.height),
      ...(f.area === null || g.area === null
        ? {}
        : { grundflaeche_von_oben_m2: metres(g.area - f.area) }),
      ...(f.shade && g.shade
        ? {
            gebaeude_mit_weniger_sonne: g.shade.losing - f.shade.losing,
            groesster_verlust_stunden: tenth(lossOf(g.shade) - lossOf(f.shade)),
          }
        : {}),
      ...(a.sight && b.sight
        ? {
            wahrzeichen_schlechter_zu_sehen:
              hiddenMore(b.sight) - hiddenMore(a.sight),
          }
        : {}),
    };
  });
}

/** What is not in the figures, said with them. */
function notes(designs: readonly MeasuredDesign[], q: DesignQuestion) {
  const shaded = designs.some((d) => d.figures.shade);
  return [
    "Geplant, nicht gebaut. Grundriss und Abstände von oben gesehen.",
    ...(shaded
      ? [
          `Gezählt ist direkte Sonne auf den Fassaden der Nachbarn, ab ${LEAST_SUN_DEG}° Sonnenhöhe, alle ${STEP_MINUTES} Minuten, an der am stärksten betroffenen Stelle, nur mit den Gebäuden des Stadtmodells: ohne Bäume, Gelände und Wolken. Kein Nachweis nach DIN EN 17037.`,
        ]
      : []),
    ...(designs.some((d) => !d.figures.stands)
      ? [
          "Ein Entwurf ohne Baukörper (nur Geländeflächen oder eine einzelne Wand) hat hier keine Grundfläche, keine Nachbarn, keine Abstände und keinen Schatten: nicht gemessen, nicht null. Sag das dazu.",
        ]
      : []),
    ...(designs.some((d) => d.figures.stands && d.figures.area === null)
      ? [
          "Ohne grundflaeche_von_oben_m2 hat die Datei nur Wände, kein Dach und keine Decke.",
        ]
      : []),
    ...((q.sizes || shaded) && designs.some((d) => d.figures.incomplete)
      ? [
          "Um den Entwurf waren nicht alle Gebäude geladen: Nachbarn und Schatten können fehlen. Sag das dazu.",
        ]
      : []),
    ...(q.left > 0 ? [`${q.left} weitere Varianten sind nicht gemessen.`] : []),
  ];
}

/** `miss_entwurf`'s result. */
export function designAnswer(
  designs: readonly MeasuredDesign[],
  question: DesignQuestion
): Record<string, unknown> {
  const listed = designs.length > 1 ? LISTED.several : LISTED.one;
  return {
    ok: true,
    quelle: "Entwurf, im Browser gemessen",
    entwuerfe: designs.map((d) => designFields(d, question, listed)),
    ...(designs.length > 1 ? { vergleich: comparison(designs) } : {}),
    hinweise: notes(designs, question),
  };
}
