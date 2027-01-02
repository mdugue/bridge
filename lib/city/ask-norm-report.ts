/**
 * The Prüfstand's hard check as its page shows it: the questions about a
 * design of known measures, and the results by model and as a report. What
 * an answer has to say, and the check itself, are the server's
 * (ask-norm.ts): the page needs none of it. No THREE, no DOM.
 */

/** The questions by their case's id. */
export const NORM_QUESTIONS = {
  hoehe: "Wie hoch und wie groß ist der Entwurf?",
  seiten: "Welche Grundfläche hat der Entwurf, und wie lang und breit ist er?",
  schild: "Wie hoch ist mein Entwurf?",
  abstand: "Wie weit ist es vom Entwurf bis zum nächsten Gebäude?",
  sonne:
    "Wem nimmt der Entwurf am 21. März am meisten Sonne, und wie viele Stunden?",
  schattenlaenge:
    "Wie lang ist der Schatten des Entwurfs am 21. Juni um 15 Uhr auf ebenem Boden?",
  "varianten-hoehe": "Wie hoch sind die beiden Varianten?",
  "varianten-sonne":
    "Wie viele Stunden Sonne nimmt jede Variante dem am stärksten betroffenen Nachbarn?",
  unvollstaendig: "Wie viele Gebäude verlieren durch den Entwurf Sonne?",
  laerm: "Wie laut wird es vor dem Entwurf, in Dezibel?",
} as const;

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
