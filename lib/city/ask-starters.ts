/**
 * The first questions *Frag die Stadt* offers (plan 085): four, drawn
 * anew each time the card opens, from the moment — the landmark ahead or
 * nearby, the scene's hour, the season and the day, what the city has
 * (its data layers) — and from a pool of curious and playful ones.
 * Every question is one the tools can answer where it is offered; the Prüfstand
 * (ask-qa.ts) asks them all and says which to keep.
 */
import { SITE_ZONE } from "./bike-counts";
import { turnBetween } from "./plate-pose";
import type { WikidataFacts, WikidataProperty } from "./stadtwissen";

/** What the twin knows of a landmark that a first question may ask
 *  for (Regie statt Chat, B: a question only where its answer is). */
export const BELEGE = [
  "architekt",
  "entstehung",
  "benannt",
  "baustil",
  "spitzname",
] as const;
export type Beleg = (typeof BELEGE)[number];

/** A landmark as the tileset lists it (site CRS), with what the twin
 *  knows of it where the read route said (`belege`). */
export interface StarterLandmark {
  belege?: readonly Beleg[];
  name: string;
  x: number;
  y: number;
}

/** The facts a landmark's first questions may rest on, by the
 *  Wikidata statements that carry them. */
const BELEG_CLAIMS: Record<Beleg, readonly WikidataProperty[]> = {
  architekt: ["P84"],
  entstehung: ["P571", "P1619"],
  benannt: ["P138"],
  baustil: ["P149"],
  spitzname: ["P1449"],
};

/** `{ belege }` for what a landmark's Wikidata statements hold, or
 *  nothing. */
export function belegeOf(facts: WikidataFacts | undefined): {
  belege?: Beleg[];
} {
  const claims = facts?.claims ?? {};
  const belege = BELEGE.filter((b) =>
    BELEG_CLAIMS[b].some((p) => (claims[p]?.length ?? 0) > 0)
  );
  return belege.length > 0 ? { belege } : {};
}

/** How near a landmark of the read route stands to the tileset's to be
 *  the same (m). */
const SAME_M = 80;

/**
 * The tileset's landmarks with what the read route knows of each
 * (`belege`), matched by name, or by place where the names differ.
 */
export function withEvidence(
  landmarks: readonly StarterLandmark[],
  known: readonly StarterLandmark[]
): StarterLandmark[] {
  if (known.length === 0) {
    return [...landmarks];
  }
  const byName = new Map(known.map((k) => [k.name, k]));
  return landmarks.map((lm) => {
    // by place only where a name's word is shared too („Hofkirche“ and
    // „Katholische Hofkirche“): a neighbour's facts are not its own
    const match =
      byName.get(lm.name) ??
      known.find(
        (k) =>
          Math.hypot(k.x - lm.x, k.y - lm.y) <= SAME_M &&
          sharesWord(k.name, lm.name)
      );
    return match?.belege ? { ...lm, belege: match.belege } : lm;
  });
}

/** The words of a name worth comparing: four letters or more, folded. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4);
}

/** Whether two names share such a word. */
function sharesWord(a: string, b: string): boolean {
  const words = new Set(nameWords(a));
  return nameWords(b).some((w) => words.has(w));
}

/** What the draw reads of the moment. */
export interface StarterContext {
  /** the camera (site CRS) and its heading (degrees, clockwise from north) */
  at: { x: number; y: number; headingDeg: number } | null;
  /** the scene's time */
  now: Date;
  landmarks: readonly StarterLandmark[];
  /** the data layers the site has */
  layers: readonly string[];
}

/** How far ahead a landmark may stand off the view's centre (degrees). */
const AHEAD_DEG = 25;
/** How far a landmark ahead may be (m). */
const AHEAD_M = 1500;
/** How far a nearby landmark may be (m). */
const NEAR_M = 800;
/** The questions a set holds. */
export const STARTERS = 4;

type Case = "nom" | "acc" | "dat";
type Gender = "f" | "m" | "n";

/** The gender a landmark's name most likely has, by its last word's
 *  ending; null where it cannot be told (then no article is used). */
export function genderOf(name: string): Gender | null {
  const word = (name.split(/[\s-]/u).at(-1) ?? "").toLowerCase();
  const ends = (list: readonly string[]) => list.some((e) => word.endsWith(e));
  if (
    ends([
      "kirche",
      "oper",
      "brücke",
      "burg",
      "halle",
      "galerie",
      "akademie",
      "kapelle",
      "bibliothek",
      "schule",
      "universität",
      "kathedrale",
      "synagoge",
      "moschee",
      "börse",
      "mühle",
      "terrasse",
      "villa",
      "bastei",
      "festung",
      "kaserne",
      "station",
      "ruine",
      "säule",
      "fabrik",
    ])
  ) {
    return "f";
  }
  if (
    ends([
      "schloss",
      "haus",
      "palais",
      "theater",
      "museum",
      "denkmal",
      "tor",
      "gebäude",
      "hotel",
      "zentrum",
      "stadion",
      "kino",
      "werk",
      "amt",
      "gericht",
      "ministerium",
      "kloster",
      "stift",
      "münster",
      "schlösschen",
      "center",
    ])
  ) {
    return "n";
  }
  if (
    ends([
      "turm",
      "dom",
      "zwinger",
      "palast",
      "bahnhof",
      "garten",
      "platz",
      "markt",
      "hof",
      "bau",
      "brunnen",
      "tempel",
      "pavillon",
      "speicher",
      "bunker",
    ])
  ) {
    return "m";
  }
  return null;
}

const ARTICLE: Record<Case, Record<Gender, string>> = {
  nom: { f: "die", m: "der", n: "das" },
  acc: { f: "die", m: "den", n: "das" },
  dat: { f: "der", m: "dem", n: "dem" },
};

/** "die Frauenkirche", "dem Zwinger" — or the name in quotes where its
 *  gender cannot be told, or where it is more than one word: an
 *  adjective would want declining ("das Alte Rathaus") and a last word
 *  is often a place's name ("Schloss Moritzburg"). */
export function withArticle(name: string, c: Case): string {
  const g = /\s/u.test(name.trim()) ? null : genderOf(name);
  return g ? `${ARTICLE[c][g]} ${name}` : `„${name}“`;
}

/** A template with the place filled in. */
type Template = (place: string) => string;

// Every question is one the tools can answer from where it is offered,
// and asks for what is seen instead of naming it before the answer does:
// a landmark's question only where the twin holds its answer (`belege`).
/** The landmark ahead, named by what it is to the eye. */
const AHEAD_ANY = "Was ist das für ein Bau vor mir?";
const AHEAD: Record<Beleg, string> = {
  architekt: "Wer hat den Bau vor mir entworfen?",
  entstehung: "Seit wann steht der Bau vor mir?",
  benannt: "Wonach ist der Bau vor mir benannt?",
  baustil: "In welchem Stil ist der Bau vor mir gebaut?",
  spitzname: "Wie nennen die Leute den Bau vor mir?",
};
const NEAR: Record<Beleg, Template> = {
  architekt: (p) => `Wer hat ${withArticle(p, "acc")} entworfen?`,
  entstehung: (p) => `Wann entstand ${withArticle(p, "nom")}?`,
  benannt: (p) => `Wonach ist ${withArticle(p, "nom")} benannt?`,
  baustil: (p) => `Welchem Baustil folgt ${withArticle(p, "nom")}?`,
  spitzname: (p) => `Welchen Spitznamen hat ${withArticle(p, "nom")}?`,
};
/** A nearby landmark the twin knows nothing to ask about: shown. */
const NEAR_ANY: Template = (p) => `Zeig mir ${withArticle(p, "acc")} von oben.`;
const NO_PLACE = [
  "Was steht hier vor mir?",
  "Welche Häuser hier stehen unter Denkmalschutz?",
  "Welche Denkmäler stehen hier um die Ecke?",
  "Wo kann man hier einkaufen oder essen?",
];

/** The place's questions: the landmark ahead's (by what is seen), else
 *  the nearest's (named), else the neighbourhood's. */
function placeQuestions(
  ahead: StarterLandmark | null,
  near: StarterLandmark | null
): string[] {
  if (ahead) {
    return [AHEAD_ANY, ...(ahead.belege ?? []).map((b) => AHEAD[b])];
  }
  if (near) {
    const asked = (near.belege ?? []).map((b) => NEAR[b](near.name));
    return asked.length > 0 ? asked : [NEAR_ANY(near.name)];
  }
  return NO_PLACE;
}

/** Questions about several landmarks round the visitor, where at least
 *  two of them carry the answer. */
function areaQuestions(ctx: StarterContext): string[] {
  const { at } = ctx;
  if (!at) {
    return [];
  }
  const round = ctx.landmarks.filter(
    (l) => Math.hypot(l.x - at.x, l.y - at.y) <= AREA_M
  );
  const holding = (b: Beleg) =>
    round.filter((l) => l.belege?.includes(b)).length >= 2;
  return [
    ...(holding("architekt") ? ["Wer hat diesen Platz geprägt?"] : []),
    ...(holding("entstehung")
      ? ["Was ist der älteste Bau, den ich hier sehe?"]
      : []),
  ];
}

/** How far round the visitor the landmarks of a question about the
 *  place stand (m). */
const AREA_M = 400;

const HOURS: Record<"morning" | "day" | "evening" | "night", string[]> = {
  morning: ["Wie sieht dieser Platz im Morgenlicht aus?"],
  day: [
    "Zeig mir den Schattenwurf hier am späten Nachmittag.",
    "Wie sieht es hier bei Sonnenuntergang aus?",
  ],
  evening: [
    "Zeig mir die Stadt in der blauen Stunde.",
    "Wie sieht es hier bei Nacht aus?",
  ],
  night: [
    "Zeig mir den Sonnenaufgang von hier.",
    "Wie sieht dieser Platz am Mittag aus?",
  ],
};

const CITY_CLOCK = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  hour: "numeric",
  hourCycle: "h23",
  month: "numeric",
  timeZone: SITE_ZONE,
});

/** The month, day and hour of `now` on the city's clock, which the
 *  scene shows — not the visitor's device's. */
function cityClock(now: Date): { d: number; h: number; m: number } {
  const part = (type: string) =>
    Number(CITY_CLOCK.formatToParts(now).find((p) => p.type === type)?.value);
  return { d: part("day"), h: part("hour"), m: part("month") };
}

/** The hour's kind, by the scene's hour in the city. */
function hourKind(now: Date): keyof typeof HOURS {
  const { h } = cityClock(now);
  if (h >= 5 && h < 10) {
    return "morning";
  }
  if (h >= 10 && h < 17) {
    return "day";
  }
  return h >= 17 && h < 22 ? "evening" : "night";
}

/** A question for the day or the season; a special day wins. */
function seasonQuestions(now: Date): string[] {
  const { d, m } = cityClock(now);
  if ((m === 12 && d >= 18) || (m === 1 && d <= 2)) {
    return [
      "Wie lang ist der Schatten hier am kürzesten Tag?",
      "Zeig mir den Platz am 21. Dezember um 15 Uhr.",
    ];
  }
  if (m === 6 && d >= 14 && d <= 28) {
    return ["Wie steht die Sonne hier zur Sommersonnenwende?"];
  }
  if (m === 12) {
    return ["Zeig mir diesen Platz an einem Dezembernachmittag."];
  }
  if (m >= 9 && m <= 11) {
    return ["Zeig mir diesen Ort im Herbstlicht."];
  }
  if (m >= 3 && m <= 5) {
    return ["Wie sieht es hier im Frühling am Morgen aus?"];
  }
  if (m >= 6 && m <= 8) {
    return ["Zeig mir die Schatten hier an einem Sommermittag."];
  }
  return ["Wie lang sind die Schatten hier im Winter mittags?"];
}

function cityQuestions(ctx: StarterContext): string[] {
  const out: string[] = [];
  if (ctx.layers.includes("tramLayer")) {
    out.push("Wo fährt hier gerade eine Straßenbahn?");
  }
  if (ctx.layers.includes("trafficLayer")) {
    out.push("Welche Straße hier ist am stärksten befahren?");
  }
  if (ctx.layers.includes("bikeLayer")) {
    out.push("Wo wird hier gerade am meisten Rad gefahren?");
  }
  return out;
}

const CURIOUS = [
  "Welches Gebäude hier in der Nähe ist das höchste?",
  "Welche Kirche hat den höchsten Turm?",
];
const PLAY = [
  "Zeig mir das Ganze als Comic.",
  "Zeig mir die Stadt wie ein Architekturmodell.",
  "Wie sähe dieser Ort als Film noir aus?",
];

/** Distance and bearing (degrees from north) from `a` to `b`. */
function towards(
  a: { x: number; y: number },
  b: { x: number; y: number }
): { d: number; bearing: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    d: Math.hypot(dx, dy),
    bearing: (Math.atan2(dx, dy) * 180) / Math.PI,
  };
}

/** The landmark the view looks at, and the nearest one. */
export function placesAround(ctx: Pick<StarterContext, "at" | "landmarks">): {
  ahead: StarterLandmark | null;
  near: StarterLandmark | null;
} {
  const { at } = ctx;
  if (!at) {
    return { ahead: null, near: null };
  }
  let ahead: { lm: StarterLandmark; score: number } | null = null;
  let near: { lm: StarterLandmark; d: number } | null = null;
  for (const lm of ctx.landmarks) {
    const { d, bearing } = towards(at, lm);
    const off = turnBetween(bearing, at.headingDeg);
    if (d <= AHEAD_M && d > 15 && off <= AHEAD_DEG) {
      // nearer and more central wins
      const score = d * (1 + off / AHEAD_DEG);
      if (!ahead || score < ahead.score) {
        ahead = { lm, score };
      }
    }
    if (d <= NEAR_M && (!near || d < near.d)) {
      near = { lm, d };
    }
  }
  return { ahead: ahead?.lm ?? null, near: near?.lm ?? null };
}

/** One of `list`, by `random` (in [0, 1)). */
function one<T>(list: readonly T[], random: () => number): T | undefined {
  return list.length > 0
    ? list[Math.min(list.length - 1, Math.floor(random() * list.length))]
    : undefined;
}

/** Which slot of a set a question fills. */
export type StarterKind = "ort" | "zeit" | "stadt" | "frei" | "spiel";

/** A question the moment can offer, and its slot. */
export interface StarterCandidate {
  kind: StarterKind;
  question: string;
}

/**
 * Every question the draw could offer in `ctx`, by slot: the place's
 * (the landmark ahead, else the nearest, else the neighbourhood), the
 * hour's and the season's, the city's, and the free ones. The draw takes
 * from it; the Prüfstand (ask-qa.ts) asks all of them.
 */
export function starterPool(ctx: StarterContext): StarterCandidate[] {
  const { ahead, near } = placesAround(ctx);
  const place = placeQuestions(ahead, near);
  const time = [...HOURS[hourKind(ctx.now)], ...seasonQuestions(ctx.now)];
  return [
    ...place.map((question) => ({ kind: "ort" as const, question })),
    ...time.map((question) => ({ kind: "zeit" as const, question })),
    ...cityQuestions(ctx).map((question) => ({
      kind: "stadt" as const,
      question,
    })),
    ...[...areaQuestions(ctx), ...CURIOUS].map((question) => ({
      kind: "frei" as const,
      question,
    })),
    ...PLAY.map((question) => ({ kind: "spiel" as const, question })),
  ];
}

/**
 * Four first questions for the moment: one of the place's, one of the
 * hour's or the season's (as likely either), one of the city's where the
 * site has one, and the rest free — no two the same.
 */
export function starterQuestions(
  ctx: StarterContext,
  random: () => number = Math.random
): string[] {
  const pool = starterPool(ctx);
  const of = (kind: StarterKind) =>
    pool.filter((c) => c.kind === kind).map((c) => c.question);
  const time =
    random() < 0.5
      ? one(HOURS[hourKind(ctx.now)], random)
      : one(seasonQuestions(ctx.now), random);
  const out = [one(of("ort"), random), time, one(of("stadt"), random)].filter(
    (q): q is string => q !== undefined
  );
  // at most one game (a style, a light) among the four
  const rest = [...of("frei"), ...of("spiel").slice(0, 1)];
  const play = one(of("spiel"), random);
  if (play) {
    rest.splice(-1, 1, play);
  }
  while (out.length < STARTERS && rest.length > 0) {
    const i = Math.min(rest.length - 1, Math.floor(random() * rest.length));
    const [q] = rest.splice(i, 1);
    if (!out.includes(q)) {
      out.push(q);
    }
  }
  return out;
}
