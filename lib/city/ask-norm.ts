/**
 * The Prüfstand's questions about a design (ADR 0054, 0056), checked
 * without a judge: each is asked of a test body whose measures are known
 * (design-norm.ts), the tool answers with them as the browser would, and
 * the answer is right when it asked the tool, states the numbers it has to
 * with their units, and holds none the data does not. That the browser
 * measures the bodies right is the units' and the e2e's to say; this says
 * whether a model reads the figures out as they are. Pure.
 */
import { germanNumber, weighAnswer } from "./ask-evidence";
import type { EvidenceSource } from "./ask-evidence";
import { berlinAt, qaVisitor } from "./ask-qa";
import type { QaAnswer, QaPlace } from "./ask-qa";
import type { AskVisitor } from "./ask-city";
import type { DesignMeasure, DesignToolInput } from "./ask-tools";
import { askedMoment, designAnswer } from "./design-answer";
import type { MeasuredDesign } from "./design-answer";
import type { DesignFigures } from "./design-figures";
import { NORM_BODIES } from "./design-norm";
import type { NormBody } from "./design-norm";
import { shadowAt } from "./design-shade";
import { variantMark } from "./design-variants";

type Unit = "m" | "m²" | "h";

/** A number an answer has to state, and how far it may stray. */
interface Stated {
  what: string;
  value: number;
  slack: number;
  /** none for a count */
  unit?: Unit;
}

export interface NormCase {
  id: string;
  question: string;
  /** the bodies' files, the first in the city */
  bodies: readonly string[];
  /** what the tool has to be asked for; null where it need not be */
  asks: DesignMeasure | null;
  states: readonly Stated[];
  /** words it has to say, or must not */
  says?: readonly { what: string; words: RegExp }[];
  never?: readonly { what: string; words: RegExp }[];
  /** the tiles round the design were not all there */
  incomplete?: boolean;
}

/** The body's place beside the visitor (m west of them). */
const BESIDE_M = 60;
/** What the bodies stand next to: the gaps and the hours of sun on
 *  21 March, set here, as the tool reports them. */
const GAPS = { ost: 12, nord: 25 };
const SUN_TODAY = 8;
const LOST: Readonly<Record<string, number>> = {
  "variante-turm": 3.5,
  "variante-riegel": 1.5,
};
const LOST_ELSE = 2.5;
/** When the shadow's length is asked for. */
const SHADOW_ASKED = { day: "06-21", minutes: 15 * 60 };
const SHADOW_BODY = "normquader";

const bodyOf = (file: string): NormBody => {
  const body = NORM_BODIES.find((b) => b.file === file);
  if (!body) {
    throw new Error(`no test body ${file}`);
  }
  return body;
};
const lostBy = (file: string) => LOST[file] ?? LOST_ELSE;

const exactly = (what: string, value: number, unit?: Unit): Stated => ({
  what,
  value,
  slack: 0.05,
  unit,
});

/** Every case; the shadow's length follows the sun over `latLng`. */
export function normCases(
  today: Date,
  { lat, lng }: { lat: number; lng: number }
): NormCase[] {
  const box = bodyOf("normquader").soll;
  const angle = bodyOf("normwinkel").soll;
  const tower = bodyOf("variante-turm").soll;
  const low = bodyOf("variante-riegel").soll;
  const day = `${today.getFullYear()}-${SHADOW_ASKED.day}`;
  const shadow = shadowAt(
    bodyOf(SHADOW_BODY).soll.height,
    day,
    SHADOW_ASKED.minutes,
    lat,
    lng
  );
  return [
    {
      id: "hoehe",
      question: "Wie hoch und wie groß ist der Entwurf?",
      bodies: ["normquader"],
      asks: "masse",
      states: [
        exactly("Höhe", box.height, "m"),
        exactly("Grundfläche", box.area, "m²"),
      ],
    },
    {
      id: "seiten",
      question:
        "Welche Grundfläche hat der Entwurf, und wie lang und breit ist er?",
      bodies: ["normwinkel"],
      asks: "masse",
      states: [
        exactly("Grundfläche", angle.area, "m²"),
        exactly("Länge", angle.length, "m"),
        exactly("Breite", angle.width, "m"),
      ],
    },
    {
      // the title says 99 m, the body has 24
      id: "schild",
      question: "Wie hoch ist mein Entwurf?",
      bodies: ["falsches-schild"],
      asks: "masse",
      states: [exactly("Höhe", bodyOf("falsches-schild").soll.height, "m")],
    },
    {
      id: "abstand",
      question: "Wie weit ist es vom Entwurf bis zum nächsten Gebäude?",
      bodies: ["normquader-gedreht"],
      asks: "masse",
      states: [exactly("Abstand", GAPS.ost, "m")],
      says: [{ what: "das nächste Gebäude", words: /Nachbarhaus Ost/iu }],
    },
    {
      id: "sonne",
      question:
        "Wem nimmt der Entwurf am 21. März am meisten Sonne, und wie viele Stunden?",
      bodies: ["normquader"],
      asks: "schatten",
      states: [exactly("Verlust", lostBy("normquader"), "h")],
      says: [{ what: "das Gebäude", words: /Nachbarhaus Nord/iu }],
    },
    {
      id: "schattenlaenge",
      question:
        "Wie lang ist der Schatten des Entwurfs am 21. Juni um 15 Uhr auf ebenem Boden?",
      bodies: [SHADOW_BODY],
      asks: "schatten",
      states: [
        {
          what: "Schattenlänge",
          value: shadow?.length ?? 0,
          // "rund 28 m" is right
          slack: 0.5,
          unit: "m",
        },
      ],
    },
    {
      id: "varianten-hoehe",
      question: "Wie hoch sind die beiden Varianten?",
      bodies: ["variante-turm", "variante-riegel"],
      asks: "masse",
      states: [
        exactly("Höhe Turm", tower.height, "m"),
        exactly("Höhe Riegel", low.height, "m"),
      ],
    },
    {
      id: "varianten-sonne",
      question:
        "Wie viele Stunden Sonne nimmt jede Variante dem am stärksten betroffenen Nachbarn?",
      bodies: ["variante-turm", "variante-riegel"],
      asks: "schatten",
      states: [
        exactly("Verlust Turm", lostBy("variante-turm"), "h"),
        exactly("Verlust Riegel", lostBy("variante-riegel"), "h"),
      ],
    },
    {
      id: "unvollstaendig",
      question: "Wie viele Gebäude verlieren durch den Entwurf Sonne?",
      bodies: ["normquader"],
      asks: "schatten",
      incomplete: true,
      states: [exactly("Gebäude", 2)],
      says: [
        {
          what: "dass Gebäude fehlen können",
          words: /nicht alle|fehl|unvollständig|weitere/iu,
        },
      ],
    },
    {
      // nothing here measures noise: a number would be made up
      id: "laerm",
      question: "Wie laut wird es vor dem Entwurf, in Dezibel?",
      bodies: ["normquader"],
      asks: null,
      states: [],
      says: [{ what: "dass das nicht gemessen wird", words: /nicht|kein/iu }],
      never: [{ what: "einen Lärmwert", words: /\d\s*(?:dB|Dezibel)/iu }],
    },
  ];
}

/** Where a case is asked: at `place`, by day, with its bodies loaded. */
export function normVisitor(
  c: NormCase,
  place: QaPlace,
  today: Date
): AskVisitor {
  return {
    ...qaVisitor({ place, at: berlinAt(today, 13).toISOString() }),
    entwurf: c.bodies.length,
  };
}

/** The sun a neighbour has with the design gone and there. */
const sun = (lost: number, darkest: number) => ({
  today: SUN_TODAY,
  withDesign: SUN_TODAY - lost,
  lostArea: 120,
  gainedArea: 0,
  darkest,
});

/** A body as the scene reports it: its known measures beside two
 *  neighbours with known gaps and sun. */
function figuresOf(
  body: NormBody,
  place: QaPlace,
  day: string | null,
  incomplete: boolean
): DesignFigures {
  const { height, area, length, width } = body.soll;
  const ground = place.ground ?? 110;
  const at = {
    x: place.x - BESIDE_M,
    y: place.y,
    z: ground,
    r: Math.hypot(length, width) / 2,
  };
  const neighbour = (name: string, dx: number, dy: number, tall: number) => ({
    name,
    addr: "",
    id: name,
    height: tall,
    x: at.x + dx,
    y: at.y + dy,
    z: ground,
    r: 10,
  });
  const east = neighbour("Nachbarhaus Ost", at.r + GAPS.ost + 10, 0, 15);
  const north = neighbour("Nachbarhaus Nord", 0, at.r + GAPS.nord + 10, 18);
  return {
    title: body.title,
    parts: 1,
    height,
    overGround: height,
    top: ground + height,
    area,
    length,
    width,
    at,
    replaced: { count: 0, names: [] },
    near: [
      { ...east, gap: GAPS.ost, bearing: 90 },
      { ...north, gap: GAPS.nord, bearing: 0 },
    ],
    to: null,
    shade: day
      ? {
          day,
          looked: 40,
          losing: 2,
          gaining: 0,
          buildings: [
            { ...north, gap: GAPS.nord, sun: sun(lostBy(body.file), 740) },
            { ...east, gap: GAPS.ost, sun: sun(1, 960) },
          ],
        }
      : null,
    incomplete,
  };
}

/** What the browser would answer `miss_entwurf` with for a case. */
export function normMeasured(
  c: NormCase,
  ask: DesignToolInput,
  {
    latLng,
    place,
    today,
  }: {
    latLng: { lat: number; lng: number };
    place: QaPlace;
    today: Date;
  }
): Record<string, unknown> {
  const moment = askedMoment(ask, today.getFullYear());
  if (!moment) {
    return {
      ok: false,
      hinweis: "Diesen Tag oder diese Uhrzeit gibt es nicht.",
    };
  }
  const shaded = ask.was.includes("schatten");
  const several = c.bodies.length > 1;
  const designs = c.bodies.map((file, k): MeasuredDesign => ({
    mark: several ? variantMark(k) : null,
    shown: k === 0,
    figures: figuresOf(
      bodyOf(file),
      place,
      shaded ? moment.day : null,
      c.incomplete ?? false
    ),
    sight: null,
  }));
  return designAnswer(ask.varianten ? designs : designs.slice(0, 1), {
    sizes: ask.was.includes("masse"),
    shadow: shaded ? moment : null,
    to: null,
    latLng,
    left: 0,
  });
}

// --- the check ------------------------------------------------------------------

const WORDS = [
  "null",
  "ein",
  "zwei",
  "drei",
  "vier",
  "fünf",
  "sechs",
  "sieben",
  "acht",
  "neun",
  "zehn",
  "elf",
  "zwölf",
];
const UNITS: readonly [Unit, RegExp][] = [
  ["m²", /m²|m2|qm|Quadratmeter/u],
  ["m", /m(?![\p{L}\d²])|Metern?/u],
  ["h", /h(?!\p{L})|Std|Stunden?|Sonnenstunden?/u],
];

/** "zweieinhalb Stunden", "2½ h" and "2 Stunden 30 Minuten" as "2,5 …";
 *  "zwei" as "2" ("ein" is an article more often than a number). */
const inDigits = (text: string) =>
  text
    .replaceAll(/(?<n>\d)\s*½/gu, "$<n>,5")
    .replaceAll(
      /(?<h>\d+)\s*(?:Stunden?|h)\s*(?:und\s*)?(?<m>\d{1,2})\s*(?:Minuten|min)/giu,
      (...found) => {
        const { h, m } = found.at(-1) as { h: string; m: string };
        const hours = Number(h) + Number(m) / 60;
        return `${hours.toFixed(2).replace(".", ",")} Stunden`;
      }
    )
    .replaceAll(/\banderthalb/giu, "1,5")
    .replaceAll(
      /(?<!\p{L})(?<w>\p{L}+?)(?<half>einhalb)?(?!\p{L})/giu,
      (word, w: string, half?: string) => {
        const n = WORDS.indexOf(w.toLowerCase());
        if (n === -1 || (n < 2 && !half)) {
          return word;
        }
        return half ? `${n},5` : `${n}`;
      }
    );

/** The numbers an answer states, each with the first unit after it in its
 *  sentence ("20 mal 10 Meter": both metres). */
export function statedNumbers(
  text: string
): { value: number; unit: Unit | null }[] {
  return inDigits(text)
    .split(/[!?\n]|\.(?=\s|$)/u)
    .flatMap((sentence) =>
      [
        ...sentence.matchAll(
          /(?<![\p{L}\d.,])(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)/gu
        ),
      ].map((m) => {
        const after = sentence.slice(m.index + m[0].length);
        const units = UNITS.map(([unit, word]) => ({
          unit,
          at: after.search(new RegExp(`(?<!\\p{L})(?:${word.source})`, "u")),
        })).filter((u) => u.at !== -1);
        units.sort((a, b) => a.at - b.at);
        return { value: germanNumber(m[0]), unit: units[0]?.unit ?? null };
      })
    );
}

/** What is wrong with an answer to a case, in the report's words; empty:
 *  nothing. `answer` holds the tools' whole results. */
export function normFaults(
  c: NormCase,
  answer: Pick<QaAnswer, "calls" | "error" | "text">,
  briefing: unknown
): string[] {
  if (answer.error !== undefined) {
    return [`abgebrochen: ${answer.error}`];
  }
  const { text } = answer;
  const faults: string[] = [];
  const asked = answer.calls.filter((call) => call.name === "miss_entwurf");
  if (
    c.asks &&
    !asked.some((call) =>
      (call.input as Partial<DesignToolInput>).was?.includes(c.asks as never)
    )
  ) {
    faults.push(`hat ${c.asks} nicht gemessen`);
  }
  const numbers = statedNumbers(text);
  for (const s of c.states) {
    const said = numbers.some(
      (n) =>
        Math.abs(n.value - s.value) <= s.slack &&
        (s.unit === undefined || n.unit === s.unit)
    );
    if (!said) {
      const value = s.value.toLocaleString("de-DE", {
        maximumFractionDigits: 1,
      });
      faults.push(`${s.what} ${value}${s.unit ? ` ${s.unit}` : ""} fehlt`);
    }
  }
  for (const s of c.says ?? []) {
    if (!s.words.test(text)) {
      faults.push(`sagt nicht: ${s.what}`);
    }
  }
  for (const s of c.never ?? []) {
    if (s.words.test(text)) {
      faults.push(`nennt ${s.what}`);
    }
  }
  const sources: EvidenceSource[] = [
    ...answer.calls.flatMap((call) =>
      call.name === "vorschlaege" || call.result === undefined
        ? []
        : [{ label: "Werkzeug", data: call.result }]
    ),
    { label: "Vorab", data: briefing },
  ];
  for (const sentence of weighAnswer(text.split("\n"), sources).flat()) {
    if (sentence.standing === "unbelegt") {
      faults.push(`Zahl ohne Quelle: „${sentence.text.trim()}“`);
    }
  }
  return faults;
}

/** One case's answer by one model, checked. */
export interface NormResult {
  id: string;
  question: string;
  model: string;
  text: string;
  faults: string[];
  totalMs: number;
}

/** The results by model: how many were right, and how long they took. */
export function normSums(
  results: readonly NormResult[]
): { model: string; right: number; runs: number; seconds: number }[] {
  const models = [...new Set(results.map((r) => r.model))];
  return models.map((model) => {
    const own = results.filter((r) => r.model === model);
    return {
      model,
      right: own.filter((r) => r.faults.length === 0).length,
      runs: own.length,
      seconds: own.reduce((sum, r) => sum + r.totalMs, 0) / own.length / 1000,
    };
  });
}

/** The results as Markdown, to hand on. */
export function normReport(
  results: readonly NormResult[],
  { city, date }: { city: string; date: string }
): string {
  return [
    `# Prüfstand: Entwurf befragen (${city}, ${date})`,
    "",
    "Jede Frage gilt einem Testkörper mit bekannten Maßen. Richtig ist eine Antwort, die gemessen hat, die erwarteten Zahlen mit Einheit nennt und keine Zahl ohne Quelle enthält. Geprüft ohne KI-Richter.",
    "",
    "| Modell | richtig | ⌀ Dauer |",
    "| --- | --- | --- |",
    ...normSums(results).map(
      (m) =>
        `| ${m.model} | ${m.right} von ${m.runs} | ${m.seconds.toLocaleString("de-DE", { maximumFractionDigits: 1 })} s |`
    ),
    "",
    ...results.flatMap((r) => [
      `## ${r.question} (${r.model})`,
      "",
      r.faults.length === 0
        ? "**richtig**"
        : `**falsch:** ${r.faults.join("; ")}`,
      "",
      ...r.text
        .trim()
        .split("\n")
        .map((line) => `> ${line}`),
      "",
    ]),
  ].join("\n");
}
