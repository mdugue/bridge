/**
 * The inquiry card's "Daten" section (plan 052), its second half: what the
 * thing as drawn is made of — the datasets that gave it its form, its
 * colour, its place and its light, each with what it gave, its edition and
 * its credit, and what the viewer worked out itself. The facts the card
 * states are quoted by the card's own source lines (`InquiryCard.sources`),
 * the section's first half. The card loads this module when the section is first
 * opened (a dynamic import, its own chunk), so the boot carries none of
 * it. Facts per object are what the object carries (its property-table
 * flags, the feature's properties); what holds for every thing of a kind
 * says so ("wo …"), never claiming a source an object did not use. No
 * THREE, no DOM.
 */
import {
  hasObjectFlag,
  OBJECT_FLAG_GLASS,
  OBJECT_FLAG_LANDMARK,
  OBJECT_FLAG_METAL,
  OBJECT_FLAG_SHOP,
  OBJECT_SOURCE_GAP,
  OBJECT_SOURCE_SCAN,
  OBJECT_SOURCE_SHOPFRONT,
} from "./city-mesh";
import { decodeDrawn } from "./drawn-facts";
import type { DrawnFacts } from "./drawn-facts";
import { FACADE_UNIT } from "./facade-reading";
import { germanDates } from "./card-lines";
import type { BuildingInquiry, Inquiry } from "./inquiry";
import type {
  BridgeInquiry,
  CanopyInquiry,
  HedgeInquiry,
  MonumentInquiry,
  MoreInquiry,
  TreeInquiry,
} from "./inquiry-features";
import type { BikeInquiry, TrafficInquiry } from "./inquiry-traffic";
import { PLACED } from "./inquiry-design";
import type { DesignInquiry } from "./inquiry-design";
import { isMeasuredRoof } from "./object-facts";
import type { ObjectFacts } from "./object-facts";
import { parseLod2Stand } from "./provenance";
import type { OsmProduct, SiteProvenance, SourceKey } from "./provenance";
import type { Method, Stated } from "./methods";
import type { Provider } from "./site";

export { DRAWN_SOURCE_NAME, drawnGroups } from "./drawn-lines";
export type { DrawnGroup, DrawnRow } from "./drawn-lines";

/** One dataset behind the asked thing. */
export interface LineageEntry {
  /** what the viewer took from it for this thing, in reading order, each
   *  with how it came by it (lib/city/methods.ts) */
  used: Stated[];
  /** the dataset, as the card names it */
  source: string;
  /** its edition for this thing's tile ("" when none is known) */
  stand: string;
  /** its credit line ("" for the viewer's own work) */
  credit: string;
  /** where a person finds the dataset (or this thing in it) */
  url?: string;
}

/** What the lineage needs of the site beyond the manifest. */
export interface LineageSite {
  provider: Pick<Provider, "credit" | "portal" | "products">;
}

const OSM_URL = "https://www.openstreetmap.org/copyright";
const MAPILLARY_URL = "https://www.mapillary.com/";
const WIKIDATA_URL = "https://www.wikidata.org/wiki/";

const FALLBACK: Record<SourceKey, string> = {
  lod2: "3D-Stadtmodell LoD2",
  lsc: "Laserscan",
  dgm: "Digitales Geländemodell DGM1",
  dom: "Digitales Oberflächenmodell DOM1",
  dop: "Digitales Orthophoto",
  dlm: "Basis-DLM",
  osm: "OpenStreetMap",
  trees: "Stadtbaumkataster",
  wikidata: "Wikidata",
};

/** The surveying office's own products (its credit, its portal). */
const OFFICIAL: ReadonlySet<SourceKey> = new Set([
  "lod2",
  "lsc",
  "dgm",
  "dom",
  "dop",
  "dlm",
]);

/** What a source gave, a line per item: its text, with the call's method,
 *  or [text, method] where that item was come by otherwise; a falsy item
 *  is left out. */
type Said = readonly (
  | string
  | readonly [string, Method]
  | false
  | null
  | undefined
  | 0
)[];

const spoken = (used: Said, method: Method): Stated[] =>
  used.flatMap((u): Stated[] => {
    if (typeof u === "string") {
      return u === "" ? [] : [{ text: u, method }];
    }
    return u ? [{ text: u[0], method: u[1] }] : [];
  });

/** Builds the entries for one thing on one tile. */
class Lineage {
  readonly entries: LineageEntry[] = [];

  readonly provenance: SiteProvenance | null;
  private readonly site: LineageSite;
  private readonly tile: string;

  constructor(
    provenance: SiteProvenance | null,
    site: LineageSite,
    tile: string
  ) {
    this.provenance = provenance;
    this.site = site;
    this.tile = tile;
  }

  /** A source of the site's provider or the manifest's, with its edition
   *  for the tile (or `stand` when given). A "dlm" source on a site whose
   *  provider has no Basis-DLM (Hamburg, Berlin) is OSM's, which stands in
   *  for it there (landcover_osm.py, rail_osm.py): `standIn` names the OSM
   *  product it came from. */
  source(
    key: SourceKey,
    used: Said,
    method: Method,
    opts: {
      stand?: string;
      url?: string;
      osm?: OsmProduct;
      standIn?: OsmProduct;
    } = {}
  ): void {
    if (key === "dlm" && !this.site.provider.products.dlm) {
      this.source("osm", used, method, { ...opts, osm: opts.standIn });
      return;
    }
    const said = spoken(used, method);
    if (said.length > 0) {
      this.entries.push({
        source: this.provenance?.sources[key]?.label ?? FALLBACK[key],
        used: said,
        stand: germanDates(opts.stand ?? this.standOf(key, opts.osm)),
        credit: this.creditOf(key),
        url: opts.url ?? this.urlOf(key),
      });
    }
  }

  /** The source's edition: the OSM product's, else the tile's, else the
   *  site-wide one. */
  private standOf(key: SourceKey, osm: OsmProduct | undefined): string {
    const info = this.provenance?.sources[key];
    const own = osm
      ? info?.stands?.[osm]
      : this.provenance?.tiles[this.tile]?.[key];
    return own ?? info?.stand ?? "";
  }

  private creditOf(key: SourceKey): string {
    const info = this.provenance?.sources[key];
    if (key === "osm") {
      return `${info?.credit ?? "© OpenStreetMap-Mitwirkende"}, ${info?.licence ?? "ODbL"}`;
    }
    return info?.credit ?? (OFFICIAL.has(key) ? this.site.provider.credit : "");
  }

  private urlOf(key: SourceKey): string | undefined {
    if (key === "osm") {
      return OSM_URL;
    }
    return OFFICIAL.has(key) ? this.site.provider.portal : undefined;
  }

  /** A source outside the manifest (a data layer's feed). */
  other(entry: LineageEntry): void {
    if (entry.used.length > 0) {
      this.entries.push(entry);
    }
  }

  /** What the viewer works out itself, from no dataset of its own: by
   *  default a design or default of its own (`assumed`). */
  viewer(used: Said): void {
    const said = spoken(used, "assumed");
    if (said.length > 0) {
      this.entries.push({
        source: "Im Viewer",
        used: said,
        stand: "",
        credit: "",
      });
    }
  }
}

/** Everything behind one inquiry, the datasets first, the viewer last. */
export function lineage(
  inquiry: Inquiry,
  provenance: SiteProvenance | null,
  site: LineageSite
): LineageEntry[] {
  const l = new Lineage(
    provenance,
    site,
    "tile" in inquiry ? inquiry.tile : ""
  );
  switch (inquiry.kind) {
    case "building": {
      buildingLineage(l, inquiry, site);
      break;
    }
    case "tree": {
      treeLineage(l, inquiry, site);
      break;
    }
    case "monument": {
      monumentLineage(l, inquiry);
      break;
    }
    case "bridge": {
      bridgeLineage(l, inquiry, site);
      break;
    }
    case "traffic": {
      trafficLineage(l, inquiry);
      break;
    }
    case "bikes": {
      bikeLineage(l, inquiry);
      break;
    }
    case "design": {
      designLineage(l, inquiry);
      break;
    }
    case "canopy": {
      canopyLineage(l, inquiry, site);
      break;
    }
    case "hedge": {
      hedgeLineage(l, inquiry);
      break;
    }
    case "furniture":
    case "lamp":
    case "landing":
    case "stop": {
      osmThingLineage(l, inquiry);
      break;
    }
    default: {
      break;
    }
  }
  return l.entries;
}

/** The LoD2 edition as the card's line says it: "Modell 2024". */
function lod2Stand(provenance: SiteProvenance | null, tile: string): string {
  const stand = provenance?.tiles[tile]?.lod2;
  return stand ? `Modell ${parseLod2Stand(stand).model}` : "";
}

function buildingLineage(
  l: Lineage,
  b: BuildingInquiry,
  site: LineageSite
): void {
  const all = b.tree.length > 0 ? b.tree : [b.picked];
  const facts = all.map((o) => o.facts);
  // (a flag any object of the tree carries)
  const has = (bit: number) => all.some((o) => hasObjectFlag(o.flags, bit));
  const drawn = all.map((o) => decodeDrawn(o.facts.drawn));
  // a facade's glass or metal OSM names — not Wikidata's or the street
  // photos' (photo-glass.ts), which have their own lines, and not a shop
  // window's pane (its own glass object)
  const osmMaterial = all.some(
    (o, i) =>
      o.source !== OBJECT_SOURCE_SHOPFRONT &&
      (hasObjectFlag(o.flags, OBJECT_FLAG_GLASS) ||
        hasObjectFlag(o.flags, OBJECT_FLAG_METAL)) &&
      drawn[i]?.materialFrom === undefined
  );
  const { source } = b.picked;
  const lod2 = source !== OBJECT_SOURCE_SCAN && source !== OBJECT_SOURCE_GAP;
  if (source === OBJECT_SOURCE_SCAN) {
    // small_buildings.py: a box where the scan's surface stands 2–6.5 m up,
    // outside LoD2 and without the split pulses of vegetation
    l.source(
      "lsc",
      [
        "dass hier ein Kleinbau steht, den das Stadtmodell nicht kennt",
        ["Grundriss und Höhe", "computed"],
      ],
      "detected"
    );
  } else if (source === OBJECT_SOURCE_GAP) {
    // structures.py: OSM's height where the surface model was flown
    // before the building stood
    const osmHeight = decodeDrawn(b.picked.facts.drawn).height === "osm";
    l.source(
      "osm",
      [
        "was hier steht und sein Umriss",
        osmHeight && "seine Höhe: die kartierte oder die Geschosse",
      ],
      "taken",
      { osm: "buildings" }
    );
    l.source(
      "dom",
      [
        osmHeight
          ? "dass es beim Bildflug noch nicht stand"
          : "seine Höhe über Gelände und Stadtmodell",
      ],
      osmHeight ? "detected" : "computed"
    );
  } else {
    lod2Lineage(l, b, facts);
  }
  l.source(
    "osm",
    [
      osmMaterial && "Glas oder Metall der Fassade",
      // osm_buildings.py: a shop point inside the footprint, or snapped to
      // the nearest one within a few metres
      has(OBJECT_FLAG_SHOP) && ["Schaufenster im Erdgeschoss", "detected"],
      lod2 && "Fassadenfarbe, wo kartiert",
      lod2 && ["sonst Ziegel oder Putz wie in der Nachbarschaft", "assumed"],
    ],
    "taken",
    { osm: "buildings" }
  );
  // landmarks.py: Wikidata's item matched to the LoD2 objects it covers
  l.source(
    "wikidata",
    [
      // a tile baked before the drawn facts has only the flag to go by
      drawn.some((d) => d.wikidata) ||
      (has(OBJECT_FLAG_LANDMARK) && all.every((o) => !o.facts.drawn))
        ? "eines der Wahrzeichen der Stadt"
        : "",
      drawn.some((d) => d.materialFrom === "wikidata") &&
        "das Material der Fassade",
    ],
    "detected"
  );
  l.other({
    source: "Mapillary",
    used: photoUses(all, drawn),
    stand: "",
    credit: "Mapillary, CC BY-SA 4.0",
    url: MAPILLARY_URL,
  });
  // roof_colour.py: the median of the roof's texels
  l.source(
    "dop",
    [
      site.provider.products.dop !== null &&
        lod2 &&
        "Dachfarbe, wo das Luftbild sie zeigt",
    ],
    "computed"
  );
  l.source(
    "dgm",
    ["Himmelslicht und Horizont, mit dem Stadtmodell berechnet"],
    "computed"
  );
  l.viewer([
    "Tönung je Gebäude, fest gestreut, wo nichts kartiert ist",
    lod2 && "Geschossbänder und Fassadenstruktur",
    ["Licht und Schatten zur Uhrzeit der Szene", "computed"],
  ]);
}

/** What the street photos gave a building (pipeline/bake/windows.py,
 *  facade_traits.py, shopfronts.py): its windows' rhythm, its storey,
 *  its shopfronts, its facade's reading. */
function photoUses(
  all: readonly BuildingInquiry["picked"][],
  drawn: readonly DrawnFacts[]
): Stated[] {
  const uses: Stated[] = [];
  const windows = new Set(drawn.map((d) => d.windows));
  if (windows.has("measured") || windows.has("tree")) {
    uses.push({
      text: "Fensterrhythmus, an seinen Wänden",
      method: "detected",
    });
  }
  if (windows.has("near")) {
    uses.push({
      text: "Fensterrhythmus eines Nachbarhauses",
      method: "assumed",
    });
  }
  if (all.some((o) => o.source === OBJECT_SOURCE_SHOPFRONT)) {
    uses.push({ text: "Schaufenster", method: "detected" });
  }
  if (drawn.some((d) => d.materialFrom === "photos")) {
    uses.push({ text: "Glasfassade", method: "detected" });
  }
  if (all.some((o) => o.flags >= FACADE_UNIT)) {
    uses.push({
      text: "wie gegliedert und dunkel die Fassade ist",
      method: "detected",
    });
  }
  return uses;
}

/** A LoD2 building's own lines: the model, and the surface model where
 *  it rebuilt a roof the model missed (ADR 0036). */
function lod2Lineage(
  l: Lineage,
  b: BuildingInquiry,
  facts: readonly ObjectFacts[]
): void {
  const rebuilt = facts.some((f) => isMeasuredRoof(f.roofType));
  l.source(
    "lod2",
    [
      "Grundriss, Wände und Dach",
      "Höhe und Traufe",
      !rebuilt && facts.some((f) => f.roofType) && "Dachform und -neigung",
      facts.some((f) => f.function) && "Nutzung: das Licht am Abend",
    ],
    "taken",
    { stand: lod2Stand(l.provenance, b.tile) }
  );
  // roofs.py: where the model's roof misses the surface by a threshold,
  // flat levels and measured faces in its place
  l.source(
    "dom",
    [rebuilt && "das Dach, neu gemessen, wo das Stadtmodell es verfehlt"],
    "detected"
  );
}

/** An orchard tree's lineage: OSM's orchard, and DOM1's crown peak where
 *  it measured the tree (cultivated.py), else the orchard's default. */
function orchardLineage(l: Lineage, t: TreeInquiry): void {
  if (t.measured) {
    // cultivated.py: a crown peak of DOM1 inside OSM's orchard
    l.source("osm", ["die Obstwiese, in der er steht"], "taken", {
      osm: "trees",
    });
    l.source(
      "dom",
      ["sein Standort, seine Höhe und Krone: eine Kronenspitze"],
      "detected"
    );
    l.source("dgm", ["der Boden, auf dem er steht"], "taken");
    l.viewer([
      "die Krone aus Grundformen",
      ["Wind und Licht zur Uhrzeit der Szene", "computed"],
    ]);
    return;
  }
  // an orchard's tree: OSM's orchard, at the orchard's default size
  l.source(
    "osm",
    ["die Obstwiese, in der er steht", "sein Standort, wo kartiert"],
    "taken",
    { osm: "trees" }
  );
  l.source("dgm", ["der Boden, auf dem er steht"], "taken");
  l.viewer([
    "sonst sein Standort, im Raster der Obstwiese gesetzt",
    "Höhe und Krone: die Vorgabe der Obstwiese",
    "die Krone aus Grundformen",
    ["Wind und Licht zur Uhrzeit der Szene", "computed"],
  ]);
}

function treeLineage(l: Lineage, t: TreeInquiry, site: LineageSite): void {
  if (t.orchard) {
    orchardLineage(l, t);
    return;
  }
  const drawn: Said = [
    "Standort",
    "Höhe und Krone, wo erfasst",
    ["sonst Höhe und Krone aus der Statistik der Kachel", "assumed"],
    "Gattung: Wuchsform, Austrieb, Herbstfarbe und Laubfall",
  ];
  if (t.osm) {
    l.source("osm", drawn, "taken", { osm: "trees" });
  } else {
    l.source("trees", drawn, "taken");
  }
  l.source("dgm", ["der Boden, auf dem er steht"], "taken");
  l.source(
    "dop",
    [
      site.provider.products.dop !== null &&
        "Laubfarbe aus dem Vegetationsindex",
    ],
    "computed"
  );
  l.viewer([
    "die Krone aus Grundformen je Gattung",
    ["Wind und Licht zur Uhrzeit der Szene", "computed"],
  ]);
}

function monumentLineage(l: Lineage, m: MonumentInquiry): void {
  const p = m.properties;
  const fromDlm = p.source === "dlm" || p.source === "dlm+osm";
  const fromOsm = p.source === "osm" || p.source === "dlm+osm";
  const measured = (p.relief?.dm.length ?? 0) > 0;
  l.source("dlm", [fromDlm && "Standort und Art"], "taken");
  l.source(
    "osm",
    [fromOsm && "das Becken", fromOsm && p.style && "das Wasserspiel"],
    "taken",
    { osm: "fountains" }
  );
  l.source(
    "dom",
    [measured && "die Form, gemessen als Oberfläche über dem Gelände"],
    "computed"
  );
  l.source("dgm", ["der Boden"], "taken");
  l.viewer([fromDlm && !measured && "die Form der Markierung"]);
}

function bridgeLineage(l: Lineage, b: BridgeInquiry, site: LineageSite): void {
  const p = b.properties;
  l.source(
    "dlm",
    ["der Umriss des Decks", "die Art: Straße, Weg oder Bahn"],
    "taken",
    { standIn: "bridges" }
  );
  // bridge.py: the deck line is the lower third of the surface across the
  // deck; the steel above it a rib wherever it rises ≥ 3 m for ≥ 25 m
  l.source(
    "dom",
    [
      site.provider.products.dom && "die Höhe der Fahrbahn",
      (p.ribs?.length ?? 0) > 0 && ["das Tragwerk über dem Deck", "detected"],
    ],
    "computed"
  );
  l.source(
    "dgm",
    ["Widerlager und Rampen", "das Wasser unter der Fahrrinne"],
    "taken"
  );
  l.source(
    "wikidata",
    [p.wikidata && p.structure && "die Bauart des Tragwerks"],
    "taken",
    { url: p.wikidata ? `${WIKIDATA_URL}${p.wikidata}` : undefined }
  );
  l.source(
    "osm",
    [
      !p.wikidata && p.structure && "die Bauart des Tragwerks",
      p.clearance && "die Durchfahrtshöhe: wie tief das Deck ist",
    ],
    "taken",
    { osm: "bridges" }
  );
  l.viewer(["die Pfeiler, außerhalb der Fahrrinne gesetzt"]);
}

function trafficLineage(l: Lineage, t: TrafficInquiry): void {
  l.other({
    source: "Verkehrszählung",
    used: [
      { text: "wie breit die Bänder je Richtung fließen", method: "taken" },
    ],
    stand: "",
    credit: t.credit ?? "",
  });
  l.source("dgm", ["ihr Verlauf über dem Gelände"], "taken");
  l.viewer(["der Verkehr zur Stunde der Szene (typischer Tagesgang)"]);
}

function bikeLineage(l: Lineage, b: BikeInquiry): void {
  l.other({
    source: "Fahrradzählstelle, live",
    used: [{ text: "wie hoch die Säulen je Richtung stehen", method: "taken" }],
    stand: "",
    credit: b.credit ?? "",
  });
  l.source("dgm", ["der Boden"], "taken");
}

/** A planner's design: their file alone, read on the device, and where
 *  it was set. */
function designLineage(l: Lineage, d: DesignInquiry): void {
  l.other({
    source: `${d.file} (deine Datei)`,
    used: [
      { text: "die Form, der Name und die Art des Bauteils", method: "taken" },
      ...(d.design
        ? [{ text: "der Titel des Entwurfs", method: "taken" as const }]
        : []),
      { text: "die Lage", method: PLACED[d.source][1] },
    ],
    stand: "",
    credit: d.copyright ?? "",
  });
  l.viewer([
    ["das Weiß des Modells oder die Farben der Datei", "taken"],
    ["was der Entwurf an Häusern, Bäumen und Boden verdeckt", "computed"],
    ["die Maße des Bauteils und die Höhe über Grund", "computed"],
  ]);
  if (d.aboveGround !== null) {
    l.source("dgm", ["der Boden unter dem gefragten Punkt"], "taken");
  }
}

/** Where each OSM thing was read, and what the viewer gave it. */
const OSM_THINGS: Record<
  Exclude<MoreInquiry["kind"], "canopy" | "hedge">,
  [string, string]
> = {
  lamp: ["Standort", "der Mast, die Leuchte und ihr Licht bei Nacht"],
  furniture: ["Standort, Art und was OSM zur Form sagt", "die Form je Art"],
  stop: ["Standort und Name", "das Haltestellenschild"],
  landing: ["der Umriss und die Art", "Steg, Ponton und Höhe am Wasser"],
};

/** The OSM extract a thing was read from: the furniture's own (baked
 *  again on its own for the flagpoles), else the trees' and lamps'. */
function productOf(m: MoreInquiry): OsmProduct {
  return m.kind === "furniture" ? "furniture" : "trees";
}

/** Whether a thing was found by Mapillary in street photos, not read
 *  from OSM (pipeline/bake/mapillary.py). */
function fromMapillary(m: MoreInquiry): boolean {
  return (
    (m.kind === "lamp" && m.src === "mly") ||
    (m.kind === "furniture" && m.properties.src === "mly")
  );
}

/** A hedge's lineage: its line from the Basis-DLM, OSM or the laser scan,
 *  its height where the scan or the surface model measured it. */
function hedgeLineage(l: Lineage, m: HedgeInquiry): void {
  l.source("dlm", [m.source === "dlm" && "Verlauf"], "taken", {
    standIn: "trees",
  });
  l.source(
    "osm",
    [m.source !== "dlm" && m.source !== "lsc" && "Verlauf"],
    "taken",
    { osm: "trees" }
  );
  l.source("lsc", [m.source === "lsc" && "Verlauf und Höhe"], "detected");
  l.source("lsc", [m.source === "osm+lsc" && "Höhe"], "computed");
  l.source("dom", [m.source === "osm+dom" && "Höhe"], "computed");
  l.source("dgm", ["der Boden"], "taken");
  l.viewer([
    (m.source === "osm" || m.source === "dlm") && "Höhe und Breite",
    m.source === "osm+dom" && "Breite",
  ]);
}

/** A lamp's, a piece of furniture's, a landing's or a stop's lineage: OSM's
 *  point (or Mapillary's), the post height of its street, its ground. */
function osmThingLineage(
  l: Lineage,
  m: Extract<MoreInquiry, { kind: keyof typeof OSM_THINGS }>
): void {
  const [read, drawn] = OSM_THINGS[m.kind];
  if (fromMapillary(m)) {
    l.other({
      source: "Mapillary",
      used: [{ text: "Standort und Art, in Straßenfotos", method: "detected" }],
      stand: "",
      credit: "Mapillary, CC BY-SA 4.0",
      url: MAPILLARY_URL,
    });
    l.source("osm", lampFromOsm(m), "taken", { osm: productOf(m) });
  } else {
    l.source("osm", [read, ...lampFromOsm(m)], "taken", {
      osm: productOf(m),
    });
  }
  if (m.kind === "lamp" && m.heightFrom) {
    // lamp_heights.py: the street's (or its kind's) median post height
    l.source("dom", ["Höhe der Masten an der Straße"], "computed");
  }
  l.source(
    "dgm",
    [
      "der Boden",
      m.kind === "lamp" &&
        m.wall === "wall" && [
          "die Seite der Mauer, an der sie hängt: die tiefere",
          "computed",
        ],
    ],
    "taken"
  );
  l.viewer([
    drawn,
    // a flag's wind and cloth are the viewer's (furniture.ts `flagYaw`)
    m.kind === "furniture" &&
      m.properties.k === "flag" &&
      "der Wind, in den die Fahne weht, und ihr Tuch",
  ]);
}

/** What a lamp's place took from OSM beyond its own point: the wall it
 *  hangs on with no building near (pipeline/bake/lamps.py `on: "wall"`),
 *  the carriageway a tall mast's arm reaches over (lamp_heights.py `arm`). */
function lampFromOsm(m: MoreInquiry): Said {
  if (m.kind !== "lamp") {
    return [];
  }
  return [
    m.wall === "wall" && "die Mauer, an der die Leuchte hängt",
    m.arm === true && [
      "die Fahrbahn, über die der Ausleger reicht",
      "computed",
    ],
  ];
}

function canopyLineage(l: Lineage, c: CanopyInquiry, site: LineageSite): void {
  // canopy.py / lowveg.py: a tree where the surface peaks inside a cell,
  // between 3 and 45 m over the ground, in wood, copse or park
  l.source(
    "dom",
    [
      c.source === "dom" &&
        "dass hier ein Baum steht: die höchste Stelle der Krone",
      c.source === "dom" && ["Höhe der Krone", "computed"],
    ],
    "detected"
  );
  l.source(
    "lsc",
    [
      c.source === "lsc" &&
        "dass hier ein Baum steht: die höchste Stelle der Krone",
      c.source === "lsc" && ["Höhe und Krone", "computed"],
    ],
    "detected"
  );
  l.source(
    "dlm",
    [
      c.source === "row" && "die Baumreihe, auf der er steht",
      c.evergreen === "forest" && "dass er immergrün ist: ein Nadelwald",
    ],
    "taken",
    { standIn: "trees" }
  );
  l.source("dgm", ["der Boden, auf dem er steht"], "taken");
  l.source(
    "dop",
    [
      site.provider.products.dop !== null &&
        "Laubfarbe aus dem Vegetationsindex",
      c.evergreen === "photo" && [
        "dass er immergrün ist: grün im laubfreien Luftbild",
        "detected",
      ],
    ],
    "computed"
  );
  l.viewer([
    "die Krone als Grundform, ohne Gattung",
    c.source === "row" && "ein Baum alle 9 m entlang der Reihe",
  ]);
}
