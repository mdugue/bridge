/**
 * *Frag die Stadt*'s tools (ADR 0056, 0064), defined once for both sides.
 * The server answers the Stadtwissen ones (`suche_stadt`, `in_der_naehe`,
 * `fakten`, `zaehle`, `rangfolge`, `miss`, `verkehr`, `quellen`) and takes in the
 * follow-up questions (`vorschlaege`, the card's chips). The ones that
 * change the view (`SHOWN_TOOLS`: `zeige`, and `bediene`, which works the
 * page's controls through the agent bridge as a visitor's finger would)
 * it acknowledges at once and the card carries out from the stream, so
 * the model writes on without waiting for the browser; only `was_ist_da`
 * — a ray through the crosshair — and `miss_entwurf` — the visitor's own
 * design, which never leaves their device (ADR 0054) — go to the browser
 * and back. The
 * server never takes a tool list from the request: what the model can do
 * is fixed here.
 */
import { toolDefinition } from "@tanstack/ai";
import { z } from "zod";
import { ASK_LIMITS } from "./ask-city";
import { CITY_VIEW_LABEL } from "./city-view-model";
import { RENDER_STYLES } from "./render-style";
import { SHOTS } from "./ask-shots";

const coordinate = z.number();

export const searchTool = toolDefinition({
  name: "suche_stadt",
  description:
    "Sucht Wahrzeichen, Denkmale, Brunnen und Gebäude dieser Stadt nach Name oder Adresse. Liefert Position (x, y, z), Höhe, id und Quelle; die id nimmt fakten.",
  inputSchema: z.object({
    anfrage: z
      .string()
      .min(2)
      .max(80)
      .describe(
        "Name oder Adresse, z. B. „Frauenkirche“ oder „Augustusstraße 1“"
      ),
  }),
});

/** The neighbourhood's radius where the model names none (m). */
export const NEAR_RADIUS = 120;
/** Where `zaehle` and `rangfolge` count when the model names no radius
 *  (m), and the least it may name. */
export const COUNT_RADIUS = NEAR_RADIUS * 2;
export const COUNT_RADIUS_MIN = 10;
/** How many places a ranking lists when the model names no number. */
export const RANK_SHOWN = 5;

export const nearTool = toolDefinition({
  name: "in_der_naehe",
  description:
    "Was in der Nähe eines Punkts steht, das Nächste zuerst: Wahrzeichen (bis zum Dreifachen des Umkreises), Denkmale, benannte und adressierte Gebäude, mit Abstand in Metern. Ohne x und y um den Besucher. Sagt, um welchen Punkt und welchen Umkreis es gesucht hat.",
  inputSchema: z.object({
    x: coordinate
      .optional()
      .describe("Rechtswert (m, nach Osten); ohne: wo der Besucher steht"),
    y: coordinate
      .optional()
      .describe("Hochwert (m, nach Norden); ohne: wo der Besucher steht"),
    radius: z
      .number()
      .min(10)
      .max(ASK_LIMITS.radius)
      .default(NEAR_RADIUS)
      .describe("Umkreis in Metern"),
  }),
});

export const factsTool = toolDefinition({
  name: "fakten",
  description:
    "Alles, was das Stadtmodell zu einer id weiß: bei einem Wahrzeichen (Q…) Wikidatas Aussagen (Architekt, Baustil, Entstehung, Ereignisse …) mit Quellen, bei einem Gebäude Nutzung, Dach, Höhe, Geschosse, Denkmalschutz.",
  inputSchema: z.object({
    id: z
      .string()
      .min(2)
      .max(80)
      .describe("die id aus suche_stadt oder in_der_naehe"),
  }),
});

/** Where a tool looks: round a point, or in the whole model. */
const lookArea = {
  x: coordinate
    .optional()
    .describe("Rechtswert der Mitte (m); ohne x und y: um den Besucher"),
  y: coordinate.optional().describe("Hochwert der Mitte (m)"),
  radius: z
    .number()
    .min(COUNT_RADIUS_MIN)
    .max(ASK_LIMITS.countRadius)
    .default(COUNT_RADIUS)
    .describe("Umkreis in Metern"),
  ganze_stadt: z
    .boolean()
    .optional()
    .describe("true: im ganzen Stadtmodell statt im Umkreis"),
};

/** Where a count or a ranking looks, and for what. */
const countArea = {
  ...lookArea,
  filter: z
    .string()
    .min(2)
    .max(60)
    .optional()
    .describe(
      "Nur, was so heißt oder so ist: eine Baumart („Linde“), eine Nutzung („Kirche“, „Schule“), eine Denkmalart („Brunnen“), ein Name"
    ),
};

/** What `zaehle` and `rangfolge` count, with the card's word for each. */
export const COUNT_LABELS = {
  baeume: "Bäume",
  gebaeude: "Gebäude",
  denkmale: "Denkmale",
  bruecken: "Brücken",
  haltestellen: "Haltestellen",
  wahrzeichen: "Wahrzeichen",
} as const;
export type CountKind = keyof typeof COUNT_LABELS;
export const COUNT_KINDS = Object.keys(COUNT_LABELS) as [
  CountKind,
  ...CountKind[],
];

/** What a ranking orders by, with the card's word for each. */
export const RANK_LABELS = {
  hoehe: "Höhe",
  alter: "Alter",
  laenge: "Länge",
} as const;
export type RankMeasure = keyof typeof RANK_LABELS;
export const RANK_MEASURES = Object.keys(RANK_LABELS) as [
  RankMeasure,
  ...RankMeasure[],
];

/** The most places a ranking lists. */
export const RANK_MAX = 10;

const countKinds = z.enum(COUNT_KINDS);

export const countTool = toolDefinition({
  name: "zaehle",
  description:
    "Zählt im Stadtmodell: Bäume (Baumkataster, mit Arten), Gebäude (jedes des LoD2-Modells, mit Nutzung), Denkmale und Brunnen, Brücken, Straßenbahnhaltestellen oder Wahrzeichen — um einen Punkt oder im ganzen Modell, auf Wunsch nur eine Art oder nur, was höher ist als ein Wert. Liefert die Anzahl und wovon wie viele. Für „Wie viele …?“. Zahlen nie schätzen: zählen.",
  inputSchema: z.object({
    was: countKinds,
    ...countArea,
    hoeher_als: z
      .number()
      .min(0)
      .max(400)
      .optional()
      .describe("nur, was höher ist als so viele Meter"),
  }),
});

export const rankTool = toolDefinition({
  name: "rangfolge",
  description:
    "Die ersten Plätze nach einem Maß, mit Wert und Lage: Bäume nach Höhe oder Alter (Pflanzjahr), Gebäude nach Höhe, Wahrzeichen nach Höhe oder Alter (Entstehung), Brücken nach Länge — um einen Punkt oder im ganzen Modell. Für „das höchste …“, „die ältesten …“, „die längste …“. Die Plätze kannst du danach mit zeige zeigen; die Karte zeigt sie als Balken.",
  inputSchema: z.object({
    was: countKinds,
    nach: z.enum(RANK_MEASURES),
    ...countArea,
    anzahl: z.number().int().min(1).max(RANK_MAX).default(RANK_SHOWN),
    umgekehrt: z
      .boolean()
      .optional()
      .describe("true: das andere Ende (die niedrigsten, jüngsten, kürzesten)"),
  }),
});

/** What `verkehr` answers about, with the card's word for each. */
export const TRAFFIC_LABELS = {
  kfz: "den Kfz-Verkehr",
  strassenbahn: "die Straßenbahnen",
} as const;
export type TrafficKind = keyof typeof TRAFFIC_LABELS;
export const TRAFFIC_KINDS = Object.keys(TRAFFIC_LABELS) as [
  TrafficKind,
  ...TrafficKind[],
];
/** Where `verkehr` looks when the model names no radius (m): a counted
 *  street or a stop is seldom nearer. */
export const TRAFFIC_RADIUS = 500;

export const trafficTool = toolDefinition({
  name: "verkehr",
  description:
    "Der Verkehr in Zahlen. kfz: die am stärksten befahrenen Straßen mit gezählten Fahrzeugen am Tag, Zähljahr und Zählweise, dazu eine Schätzung für die Stunde der Szenenzeit. strassenbahn: welche Bahnen nach Fahrplan gerade wo fahren (Linie, Ziel, nächster Halt, Abstand) und die nächsten Abfahrten der nächsten Haltestellen. Ohne x und y um den Besucher, ohne uhrzeit und datum zur Szenenzeit. Für „Welche Straße ist am stärksten befahren?“, „Wie viel Verkehr ist auf …?“, „Wo fährt gerade eine Straßenbahn?“, „Wann kommt die nächste Bahn?“. Radverkehr kennt es nicht.",
  inputSchema: z.object({
    was: z.enum(TRAFFIC_KINDS),
    ...lookArea,
    radius: lookArea.radius.default(TRAFFIC_RADIUS),
    name: z
      .string()
      .max(60)
      .optional()
      .describe(
        "nur diese Straße, Linie („11“) oder Haltestelle („Postplatz“), auch außerhalb des Umkreises"
      ),
    uhrzeit: z
      .string()
      .max(5)
      .optional()
      .describe("HH:MM statt der Szenenzeit"),
    datum: z
      .string()
      .max(10)
      .optional()
      .describe("JJJJ-MM-TT statt des Datums der Szene"),
    anzahl: z.number().int().min(1).max(RANK_MAX).default(RANK_SHOWN),
  }),
});

const measurePoint = z
  .object({
    id: z
      .string()
      .min(2)
      .max(80)
      .optional()
      .describe("eine id aus den anderen Werkzeugen"),
    name: z
      .string()
      .min(2)
      .max(80)
      .optional()
      .describe("ein Name, den das Stadtmodell kennt"),
    x: coordinate.optional(),
    y: coordinate.optional(),
  })
  .refine(
    (p) =>
      p.id !== undefined ||
      p.name !== undefined ||
      (p.x !== undefined && p.y !== undefined),
    { error: "ein Ort braucht id, name oder x und y" }
  )
  .describe("ein Ort: id, Name oder x und y");

export const measureTool = toolDefinition({
  name: "miss",
  description:
    "Misst zwischen zwei Orten: Abstand (Luftlinie, m), Richtung (Grad und Himmelsrichtung), Gehzeit auf der Luftlinie, und wo das Modell sie kennt den Höhenunterschied des Bodens und der Spitzen. Ohne von: vom Besucher aus. Für „Wie weit ist es zu …?“, „Wie viel höher ist … als …?“.",
  inputSchema: z.object({
    von: measurePoint.optional(),
    nach: measurePoint,
  }),
});

export const sourcesTool = toolDefinition({
  name: "quellen",
  description:
    "Wer die Daten des Stadtmodells herausgibt, unter welcher Lizenz und mit welchem Stand.",
  inputSchema: z.object({}),
});

export const lookTool = toolDefinition({
  name: "was_ist_da",
  description:
    "Fragt das Stadtmodell, was dort steht, wohin die Ansicht zeigt (die Bildmitte; im Modell der Ort, auf den es ausgerichtet ist) — das Gebäude, den Baum, das Denkmal oder die Brücke — und öffnet dessen Karte im Viewer. Liefert Art, Name, Adresse, gemessene Fakten und Quellen. Für „Was ist das da vorne?“.",
  inputSchema: z.object({}),
});

/** The most places one `zeige` shows. */
export const SHOW_TARGETS = 8;
/** The widest footprint radius a place may name (m): what
 *  `knowledgeOf` caps a landmark's at. */
export const SHOW_RADIUS = 1000;

export const showTool = toolDefinition({
  name: "zeige",
  description:
    "Fliegt die Ansicht zu einem oder mehreren Orten, so dass sie ganz und gut sichtbar im Bild stehen: die Kamera rechnet Abstand, Richtung und Neigung aus Grundriss und Höhe selbst. Unter der Antwort erscheint jeder Ort als Knopf, ein Klick fliegt hin. Gib alle Orte an, um die es geht, auch verworfene Kandidaten — den wichtigsten zuerst. Ohne aus_der_luft=false sieht der Besucher von schräg oben darauf; mit aus_der_luft=false steht er auf der Straße vor dem ersten.",
  inputSchema: z.object({
    ziele: z
      .array(
        z.object({
          name: z.string().min(1).max(200).describe("wie der Ort heißt"),
          x: coordinate.describe("Rechtswert"),
          y: coordinate.describe("Hochwert"),
          z: z
            .number()
            .optional()
            .describe("Grund in m über NN (aus den Werkzeugen)"),
          h: z
            .number()
            .min(0)
            .max(400)
            .optional()
            .describe("Höhe über Grund (m)"),
          r: z
            .number()
            .min(0)
            .max(SHOW_RADIUS)
            .optional()
            .describe("Radius des Grundrisses (m)"),
        })
      )
      .min(1)
      .max(ASK_LIMITS.results), // a search's whole list; the first eight are shown
    alle: z
      .boolean()
      .default(true)
      .describe(
        "bei mehreren Orten: alle in einer Ansicht (true) oder nur den ersten (false, wenn er die Antwort ist und die anderen Vergleiche sind)"
      ),
    aus_der_luft: z.boolean().default(true),
    bild: z
      .enum(SHOTS)
      .optional()
      .describe(
        "die Bildsorte: markieren (der Ort ist schon gut im Bild: kein Flug, nur die Nummer), fassade (ein Gebäude, Fragen nach Bau, Stil, Alter: schräg von vorn, niedrig, Sonne im Rücken), ueberblick (mehrere Orte, „wo“, Vergleiche), blick (die Kamera bleibt stehen und dreht sich nur: „was sehe ich“, Richtungen, Sichtachsen). Ohne Angabe: markieren, wenn alles schon im Bild steht, sonst ueberblick."
      ),
  }),
});

/** The most steps one `bediene` call takes. */
export const OPERATE_STEPS = 8;

/** One argument of a step: a word, a number or a yes/no, or a short
 *  list of words or numbers (`setLayers`' layers, a range's ends). */
const stepWord = z.union([z.string().max(200), z.number()]);
const stepArg = z.union([
  z.string().max(200),
  z.number(),
  z.boolean(),
  z.array(stepWord).max(24),
]);

export const operateTool = toolDefinition({
  name: "bediene",
  description: [
    "Bedient die Ansicht und das Bedienfeld des Besuchers, so wie er es mit dem Finger tut: Uhrzeit, Bildstil, Datenebenen, Gehen/Fliegen/Modell, und jeden Regler, der unter „bedienung.regler“ im Vorab-Abschnitt steht (mit ref, label, actions und Wert). Jeder Schritt nennt ref (die ref oder das label eines Reglers), action (eine seiner actions) und args.",
    `Die ${CITY_VIEW_LABEL} (ref „${CITY_VIEW_LABEL}“) ist immer da: setTime(„20:15“ | „2026-06-21“ | „2026-06-21 20:15“, Ortszeit), setStyle(Stil), setLayer(Ebene, true|false), setLayers([Ebene, …]: genau diese an), setMode(„walk“ | „fly“ | „model“), select(Name) und show(Name) für einen Ort aus ihren items (was gerade im Bild ist).`,
    `Stile: ${RENDER_STYLES.map((st) => `${st.id} (${st.label}: ${st.description})`).join("; ")}.`,
    "Andere Regler: setValue(Wert aus items oder Zahl zwischen min und max), setChecked(true|false), setPressed(true|false), press().",
    "Mit vorschau=true probiert der Besucher die Änderung nur an und wählt dann Übernehmen oder Zurück: nimm das für „Wie sähe es aus, wenn …?“.",
  ].join("\n"),
  inputSchema: z.object({
    schritte: z
      .array(
        z.object({
          ref: z.string().min(1).max(120),
          action: z.string().min(1).max(40),
          args: z.array(stepArg).max(4).default([]),
        })
      )
      .min(1)
      .max(OPERATE_STEPS),
    vorschau: z.boolean().default(false),
  }),
});

/** The longest follow-up question a chip carries. */
const SUGGESTION_CHARS = 70;

export const suggestTool = toolDefinition({
  name: "vorschlaege",
  description:
    "Zeigt unter deiner Antwort bis zu drei kurze Folgefragen als Knöpfe, die der Besucher antippen kann. Rufe es am Ende jeder Antwort einmal auf, im selben Zug wie den Text der Antwort, statt Folgefragen in den Text zu schreiben.",
  inputSchema: z.object({
    fragen: z
      .array(z.string().min(3).max(SUGGESTION_CHARS))
      .min(1)
      .max(3)
      .describe(
        "Folgefragen aus Sicht des Besuchers, z. B. „Wer hat sie gebaut?“"
      ),
  }),
});

/** What `miss_entwurf` measures, with the card's word for each. */
export const DESIGN_LABELS = {
  masse: "Maße und Abstände",
  schatten: "Schatten auf die Nachbarn",
  sichtachsen: "Sichtachsen",
} as const;
export type DesignMeasure = keyof typeof DESIGN_LABELS;
const DESIGN_MEASURES = Object.keys(DESIGN_LABELS) as [
  DesignMeasure,
  ...DesignMeasure[],
];

export const designTool = toolDefinition({
  name: "miss_entwurf",
  description:
    "Misst den 3D-Entwurf, den der Besucher in seinem Browser geladen hat, auf seinem Gerät: masse (Höhe, Oberkante, Grundfläche, Länge, Breite, ersetzte Gebäude, Abstände zu den nächsten Nachbarn), schatten (wie viele Sonnenstunden er welchen Nachbarn an einem Tag nimmt, und wie lang sein Schatten um eine Uhrzeit ist), sichtachsen (ab welcher Höhe die Wahrzeichen vom Standort des Besuchers aus zu sehen sind, heute und mit dem Entwurf). Mit varianten=true misst es jede geladene Variante und stellt sie nebeneinander. Jede lage im Ergebnis nimmt zeige.",
  inputSchema: z.object({
    was: z
      .array(z.enum(DESIGN_MEASURES))
      .min(1)
      .max(DESIGN_MEASURES.length)
      .describe("nur, wonach gefragt ist: schatten dauert am längsten"),
    varianten: z
      .boolean()
      .default(false)
      .describe("true: alle geladenen Varianten vergleichen"),
    datum: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional()
      .describe(
        "Tag für den Schatten, „2027-06-21“; ohne: der 21. März, an dem Besonnung üblicherweise beurteilt wird"
      ),
    uhrzeit: z
      .string()
      .regex(/^\d{1,2}:\d{2}$/u)
      .optional()
      .describe("Uhrzeit für die Schattenlänge, „15:00“; ohne: 12:00"),
    abstand_zu: z
      .object({
        name: z.string().min(1).max(120),
        x: coordinate,
        y: coordinate,
      })
      .optional()
      .describe(
        "ein Ort aus suche_stadt, zu dem der Abstand gemessen wird; nur bei masse"
      ),
  }),
});

/** What the model asks of a design, as the browser gets it. */
export type DesignToolInput = z.input<typeof designTool.inputSchema>;

/** The tools the browser runs and answers, by name: the card binds each.
 *  `miss_entwurf` is offered only where a design is loaded
 *  (ask-run.ts). */
export const BROWSER_TOOLS = [lookTool, designTool] as const;

/**
 * The tools that change the view: the server acknowledges each at once
 * (ask-run.ts), the card carries it out when its call arrives
 * (ask-effects.ts) — the model needs nothing back from them. `bediene`
 * is checked against the controls the card sent (ask-surface.ts).
 */
export const SHOWN_TOOLS = [showTool, operateTool] as const;
