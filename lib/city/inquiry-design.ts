/**
 * A planner's design asked (ADR 0042, 0054): the card for one of its parts
 * — an IFC element with its type, name and GlobalId, a landscape plan's
 * surface by its class, a glTF's or an OBJ's object by its name — and the
 * design's place, what the file says of itself (its brief's title and
 * copyright), the part's size and the asked point's height. Everything on
 * it comes from the file the planner picked and the placement they gave
 * it, but the height over the ground, which the terrain gives (the
 * *Detailansicht* names it, lineage.ts). No THREE, no DOM.
 */

import {
  decimal,
  factLines,
  firstText,
  metres,
  positionKey,
  stated,
  whole,
} from "./card-lines";
import type { CardFact, CardHeading, InquiryCard } from "./card-lines";
import type { DesignPlacement, PlacementSource } from "./design-placement";
import type { Method } from "./methods";

/** What the file says of one part of the design. */
export interface DesignPartInfo {
  /** its own name (an IFC element's Name, a glTF node's, an OBJ object's) */
  name: string | null;
  /** what it is: an IFC entity (`IfcWall`), a plan's class word */
  type: string | null;
  /** the key it is found by in the planner's model (an IFC GlobalId) */
  id: string | null;
  /** its material's name in the file */
  material: string | null;
}

export interface DesignInquiry {
  kind: "design";
  /** the design's file */
  file: string;
  part: DesignPartInfo;
  /** the part's index among the design's (its key) */
  partIndex: number;
  placement: DesignPlacement;
  source: PlacementSource;
  triangles: number;
  /** where it was asked (EPSG) */
  position: [number, number];
  /** the asked point's height (m a.s.l.) */
  height: number;
  /** its height over the ground or the water under it (m), null where
   *  no ground is loaded there */
  aboveGround: number | null;
  /** the part's size in the design's own frame (m): along its east,
   *  its north, and up */
  partSize: [number, number, number];
  /** the design's title and copyright, as its file says them (its brief) */
  design: string | null;
  copyright: string | null;
}

/** IFC entities by the word a planner says for them. */
const IFC_WORDS: Readonly<Record<string, string>> = {
  IFCBEAM: "Träger",
  IFCBUILDINGELEMENTPROXY: "Bauteil",
  IFCCHIMNEY: "Schornstein",
  IFCCOLUMN: "Stütze",
  IFCCOVERING: "Bekleidung",
  IFCCURTAINWALL: "Vorhangfassade",
  IFCDOOR: "Tür",
  IFCFLOWTERMINAL: "Haustechnik",
  IFCFOOTING: "Fundament",
  IFCFURNISHINGELEMENT: "Ausstattung",
  IFCFURNITURE: "Möbel",
  IFCGEOGRAPHICELEMENT: "Geländeelement",
  IFCMEMBER: "Stab",
  IFCPILE: "Pfahl",
  IFCPLATE: "Platte",
  IFCRAILING: "Geländer",
  IFCRAMP: "Rampe",
  IFCRAMPFLIGHT: "Rampenlauf",
  IFCROOF: "Dach",
  IFCSHADINGDEVICE: "Sonnenschutz",
  IFCSITE: "Grundstück",
  IFCSLAB: "Decke oder Bodenplatte",
  IFCSTAIR: "Treppe",
  IFCSTAIRFLIGHT: "Treppenlauf",
  IFCWALL: "Wand",
  IFCWALLSTANDARDCASE: "Wand",
  IFCWINDOW: "Fenster",
};

/** The word for an IFC entity (`IfcWallStandardCase` → Wand), or null for
 *  a type that is not an IFC entity's name. */
export function ifcTypeWord(type: string | null): string | null {
  // web-ifc names them in the schema's case (IfcWallStandardCase)
  const key = type?.toUpperCase();
  if (!key?.startsWith("IFC")) {
    return null;
  }
  return IFC_WORDS[key] ?? "Bauteil";
}

/** Where the design's place came from, as the card says it, and how
 *  (the *Detailansicht* says the same, lib/city/lineage.ts). */
export const PLACED: Readonly<Record<PlacementSource, [string, Method]>> = {
  file: ["aus den Landeskoordinaten der Datei", "taken"],
  "file-plan": ["Lage aus der Datei, auf das Gelände gesetzt", "detected"],
  "placement-file": ["aus der Lagedatei", "taken"],
  here: ["vor dem Standort abgesetzt", "assumed"],
  manual: ["von Hand gesetzt", "taken"],
};

const coordinate = new Intl.NumberFormat("de-DE", {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

/** "45° im Uhrzeigersinn", "" unturned. */
function turnLine(degrees: number): string {
  const d = (((Math.round(degrees * 10) / 10) % 360) + 360) % 360;
  return d === 0 ? "" : `${coordinate.format(d)}° im Uhrzeigersinn`;
}

/** "8,2 × 429,3 m, 3,4 m hoch": a part's extent along the design's own
 *  axes (east, north) and its height; "" for a part with no extent. */
export function sizeLine([east, north, up]: readonly [
  number,
  number,
  number,
]): string {
  if (!(east > 0 || north > 0 || up > 0)) {
    return "";
  }
  return `${decimal.format(east)} × ${metres(north)}, ${metres(up)} hoch`;
}

/** "115,5 m ü. NHN, 10,4 m über Grund": the asked point's height, and
 *  how far it stands over the ground or water under it. */
export function pointLine(
  d: Pick<DesignInquiry, "height" | "aboveGround">
): string {
  const over =
    d.aboveGround === null
      ? ""
      : `, ${metres(Math.max(0, d.aboveGround))} über Grund`;
  return `${metres(d.height)} ü. NHN${over}`;
}

/** A design part's heading: its own name, else what it is, else the file. */
export function designHeading(d: DesignInquiry): CardHeading {
  const what = ifcTypeWord(d.part.type) ?? d.part.type;
  return { kicker: "Entwurf", title: firstText(d.part.name, what, d.file) };
}

/** The card for a part of the loaded design. */
export function designCard(d: DesignInquiry): InquiryCard {
  const { part, placement } = d;
  const word = ifcTypeWord(part.type);
  const [placed, method] = PLACED[d.source];
  const facts: CardFact[] = factLines([
    ["Entwurf", d.design ?? ""],
    ["Bauteil", word && part.type ? `${word} (${part.type})` : ""],
    ["Fläche", word ? "" : (part.type ?? "")],
    ["Material", part.material ?? ""],
    ["Maße des Bauteils", sizeLine(d.partSize)],
    ["Hier", pointLine(d)],
    ["Datei", d.file],
    ["Rechtswert", `${coordinate.format(placement.east)} m`],
    ["Hochwert", `${coordinate.format(placement.north)} m`],
    ["Unterkante", `${metres(placement.base)} ü. NHN`],
    ["Drehung", turnLine(placement.rotation)],
    ["Platziert", placed, method],
    ["Dreiecke", whole.format(d.triangles)],
  ]);
  return {
    ...designHeading(d),
    address: "",
    facts,
    id: part.id ?? positionKey(d.position),
    idLabel: part.id ? "IFC-GlobalId" : "Lage",
    sources: stated(
      "taken",
      `${d.file}: deine Datei, nur auf diesem Gerät gelesen`,
      ...(d.copyright ? [d.copyright] : [])
    ),
  };
}
