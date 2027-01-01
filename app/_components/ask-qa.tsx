"use client";

/**
 * The Prüfstand of *Frag die Stadt* (ADR 0056, lib/city/ask-qa.ts), in
 * the card behind `?pruefstand=1`: plans every first question at the
 * places that matter, asks each of the chosen models with the visitor's
 * key (two at a time, through /api/frag/pruefen), has a thorough model
 * judge every answer and sums it up — per question keep, change or
 * replace, per model the time to the first word — with the report to
 * download. Beside them the questions about a design of known measures
 * (lib/city/ask-norm.ts), right or wrong without a judge. Its own chunk:
 * nothing of it loads without the knob.
 */
import { DownloadIcon, PlayIcon, RulerIcon, SquareIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ASK_KEY_HEADER,
  ASK_PROVIDER_BY_ID,
  askModel,
} from "@/lib/city/ask-city";
import type { QaAnswer, QaCase, QaPlace, QaVerdict } from "@/lib/city/ask-qa";
import { normCases, normReport } from "@/lib/city/ask-norm";
import type { NormResult } from "@/lib/city/ask-norm";
import { modelSums, qaReport, questionSums } from "@/lib/city/ask-qa-report";
import type { QaResult } from "@/lib/city/ask-qa-report";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { AskKey } from "./ask-key";
import { NormResults } from "./ask-qa-norm";
import { saveFile } from "./save-file";

/** How many cases run at once: a provider's rate limit is the visitor's. */
const AT_ONCE = 2;

interface Props {
  askKey: AskKey;
  city: string;
  site: string;
}

/** What one case returns, as the route sends it. */
interface CaseReply {
  antwort?: QaAnswer;
  urteil?: QaVerdict | null;
  /** why the judge gave no verdict (a failed or late call) */
  urteil_fehler?: string;
  message?: string;
  /** a question about a design of known measures, checked (ask-norm.ts) */
  norm?: Pick<NormResult, "faults" | "text" | "totalMs">;
}

/** The questions about a design: what each asks follows no place. */
const NORMS = normCases(new Date(), { lat: 51, lng: 13 }).map(
  ({ id, question }) => ({ id, question })
);

/** Runs `jobs` `AT_ONCE` at a time until done or stopped. */
async function pool<T>(
  jobs: readonly T[],
  run: (job: T) => Promise<boolean>,
  stopped: () => boolean
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length && !stopped()) {
      const job = jobs[next];
      next += 1;
      if (!(await run(job))) {
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

function download(name: string, text: string, type: string) {
  saveFile(new Blob([text], { type }), name);
}

const CALL_STYLE = {
  behalten: "text-emerald-700 dark:text-emerald-400",
  anpassen: "text-amber-700 dark:text-amber-400",
  ersetzen: "text-destructive",
} as const;

const AskQa = ({ askKey, city, site }: Props) => {
  const def = ASK_PROVIDER_BY_ID[askKey.provider];
  // a gateway reaches every maker: its fast models first, by default
  const routed = def.models.length > 4;
  const [models, setModels] = useState<string[]>(() =>
    def.models.filter((m) => !routed || m.hint === "schnell").map((m) => m.id)
  );
  const [judge, setJudge] = useState(
    () => def.models.find((m) => m.hint === "gründlich")?.id ?? askKey.model
  );
  const [count, setCount] = useState(4);
  const [plan, setPlan] = useState<{
    cases: QaCase[];
    places: QaPlace[];
  } | null>(null);
  const [results, setResults] = useState<QaResult[]>([]);
  const [norms, setNorms] = useState<NormResult[]>([]);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // why verdicts are missing: an answer left unjudged says so
  const [unjudged, setUnjudged] = useState<string[]>([]);
  const stop = useRef<AbortController | null>(null);
  // a closed panel stops its run: nothing spends the key unseen
  useEffect(() => () => stop.current?.abort(), []);

  const loadPlan = async () => {
    setProblem(null);
    setResults([]);
    setUnjudged([]);
    try {
      const res = await fetch("/api/frag/pruefen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ art: "plan", site, orte: count }),
      });
      const body = (await res.json()) as {
        faelle?: QaCase[];
        message?: string;
        orte?: QaPlace[];
      };
      if (!(res.ok && body.faelle && body.orte)) {
        setProblem(body.message ?? `Der Plan schlug fehl (${res.status}).`);
        return;
      }
      setPlan({ cases: body.faelle, places: body.orte });
    } catch {
      setProblem("Keine Verbindung zum Server.");
    }
  };

  /** One request of the Prüfstand with the key: a case's answer, or the
   *  verdict on it. */
  const call = async (
    signal: AbortSignal,
    fields: Record<string, unknown>
  ): Promise<{ body: CaseReply; status: number }> => {
    const res = await fetch("/api/frag/pruefen", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        [ASK_KEY_HEADER]: askKey.key,
      },
      body: JSON.stringify({
        site,
        provider: askKey.provider,
        token: askKey.token,
        ...fields,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as CaseReply;
    return { body, status: res.status };
  };

  /** Whether a refusal ends the run: the key or the request is wrong for
   *  every case. */
  const stops = (
    controller: AbortController,
    body: CaseReply,
    status: number
  ): boolean => {
    if (status !== 401 && status !== 400) {
      return false;
    }
    setProblem(body.message ?? `Abgelehnt (${status}).`);
    controller.abort();
    return true;
  };

  /** Asks one case of one model, then has the judge read the answer;
   *  false where the run must stop (a refused key or request). */
  const runCase = async (
    controller: AbortController,
    c: QaCase,
    model: string
  ): Promise<boolean> => {
    const asked = await call(controller.signal, {
      art: "fall",
      model,
      fall: c,
    });
    if (stops(controller, asked.body, asked.status)) {
      return false;
    }
    const answer: QaAnswer = asked.body.antwort ?? {
      calls: [],
      error: asked.body.message ?? `Antwort ${asked.status}`,
      firstTextMs: null,
      text: "",
      totalMs: 0,
      turns: 0,
    };
    // an answer the provider failed (a rate limit, a timeout) says
    // nothing of its question: it is listed, not judged
    const judgedBy =
      asked.body.antwort && !answer.error
        ? await call(controller.signal, {
            art: "urteil",
            model: judge,
            fall: c,
            antwort: answer,
          })
        : null;
    const verdict = judgedBy?.body.urteil ?? null;
    if (judgedBy && !verdict) {
      const why =
        judgedBy.body.urteil_fehler ??
        judgedBy.body.message ??
        `Bewertung ${judgedBy.status}`;
      setUnjudged((list) => [...list, why]);
    }
    setResults((r) => [...r, { case: c, model, answer, verdict }]);
    return true;
  };

  /** One question about a design of known measures, asked of one model and
   *  checked by the route; false where the run must stop. */
  const runNorm = async (
    controller: AbortController,
    norm: (typeof NORMS)[number],
    model: string
  ): Promise<boolean> => {
    const { body, status } = await call(controller.signal, {
      art: "norm",
      model,
      norm: norm.id,
    });
    if (stops(controller, body, status)) {
      return false;
    }
    const why = body.message ?? `Antwort ${status}`;
    const done = body.norm ?? { faults: [why], text: "", totalMs: 0 };
    setNorms((list) => [...list, { ...norm, ...done, model }]);
    return true;
  };

  /** `run` of each of `cases` by each chosen model, until stopped. */
  const runAll = async <T,>(
    cases: readonly T[],
    run: (c: AbortController, one: T, model: string) => Promise<boolean>
  ) => {
    const controller = new AbortController();
    stop.current = controller;
    setRunning(true);
    setProblem(null);
    await pool(
      cases.flatMap((one) => models.map((model) => ({ model, one }))),
      async ({ model, one }) => {
        try {
          return await run(controller, one, model);
        } catch {
          return !controller.signal.aborted;
        }
      },
      () => controller.signal.aborted
    );
    setRunning(false);
  };

  const start = async () => {
    setResults([]);
    setUnjudged([]);
    await runAll(plan?.cases ?? [], runCase);
  };
  const startNorm = async () => {
    setNorms([]);
    await runAll(NORMS, runNorm);
  };

  const label = (id: string) => askModel(def.id, id)?.label ?? id;
  const sums = useMemo(() => questionSums(results), [results]);
  const byModel = useMemo(() => modelSums(results), [results]);
  const total = plan ? plan.cases.length * models.length : 0;
  const report = () =>
    qaReport(
      results.map((r) => ({ ...r, model: label(r.model) })),
      {
        city,
        date: new Date().toISOString().slice(0, 10),
        judge: label(judge),
        places: plan?.places.map((p) => p.name) ?? [],
      }
    );

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 text-[12px]"
      data-testid="ask-qa"
    >
      <p className="leading-relaxed text-foreground/90">
        Der Prüfstand stellt jede Startfrage an den maßgeblichen Orten allen
        gewählten Modellen, lässt jede Antwort bewerten und sagt, welche Frage
        bleibt, angepasst oder ersetzt werden sollte. Die Fragen zum Entwurf
        gelten Testkörpern mit bekannten Maßen und werden ohne KI geprüft. Er
        läuft mit deinem Schlüssel: jede Antwort und jede Bewertung kostet.
      </p>
      <fieldset className="flex flex-col gap-1" disabled={running}>
        <legend className="text-[11px] text-muted-foreground">Modelle</legend>
        {def.models.map((m) => (
          <label className="flex items-center gap-2" key={m.id}>
            <input
              checked={models.includes(m.id)}
              onChange={(e) =>
                setModels((list) =>
                  e.target.checked
                    ? [...list, m.id]
                    : list.filter((id) => id !== m.id)
                )
              }
              type="checkbox"
            />
            {m.label} <span className="text-muted-foreground">{m.hint}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Bewertung</span>
          <select
            className="rounded-md border bg-background px-1.5 py-1"
            disabled={running}
            onChange={(e) => setJudge(e.target.value)}
            value={judge}
          >
            {def.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">Orte</span>
          <select
            className="rounded-md border bg-background px-1.5 py-1"
            disabled={running}
            onChange={(e) => {
              setCount(Number(e.target.value));
              setPlan(null);
            }}
            value={count}
          >
            {[2, 4, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {running && (
          <Button
            onClick={() => stop.current?.abort()}
            size="sm"
            variant="secondary"
          >
            <SquareIcon /> Anhalten
          </Button>
        )}
        {!running && plan && (
          <Button
            data-testid="ask-qa-start"
            disabled={models.length === 0}
            onClick={() => {
              void start();
            }}
            size="sm"
          >
            <PlayIcon /> {total} Antworten und Bewertungen starten
          </Button>
        )}
        {!running && !plan && (
          <Button
            data-testid="ask-qa-plan"
            onClick={() => {
              void loadPlan();
            }}
            size="sm"
            variant="secondary"
          >
            Fälle planen
          </Button>
        )}
        {!running && (
          <Button
            data-testid="ask-qa-norm"
            disabled={models.length === 0}
            onClick={() => {
              void startNorm();
            }}
            size="sm"
            variant="secondary"
          >
            <RulerIcon /> Entwurf: {NORMS.length * models.length} Antworten
            prüfen
          </Button>
        )}
        {results.length > 0 && (
          <span className="text-muted-foreground">
            {results.length} / {total}
          </span>
        )}
      </div>
      {plan && !running && results.length === 0 && (
        <p className="text-muted-foreground">
          {plan.cases.length} Fälle an {plan.places.length} Orten (
          {plan.places.map((p) => p.name).join("; ")}) × {models.length}{" "}
          Modelle.
        </p>
      )}
      {problem && (
        <p className="text-destructive" role="alert">
          {problem}
        </p>
      )}
      {unjudged.length > 0 && (
        <p
          className="text-amber-700 dark:text-amber-400"
          data-testid="ask-qa-unjudged"
        >
          {unjudged.length === 1
            ? "Eine Bewertung schlug fehl"
            : `${unjudged.length} Bewertungen schlugen fehl`}
          , zuletzt: {unjudged.at(-1)}
        </p>
      )}
      {norms.length > 0 && (
        <NormResults
          label={label}
          onSave={() =>
            download(
              `pruefstand-entwurf-${site}.md`,
              normReport(
                norms.map((r) => ({ ...r, model: label(r.model) })),
                { city, date: new Date().toISOString().slice(0, 10) }
              ),
              "text/markdown;charset=utf-8"
            )
          }
          results={norms}
        />
      )}
      {results.length > 0 && (
        <>
          <table className="w-full border-collapse text-left">
            <thead className="text-[10px] text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">Modell</th>
                <th className="font-normal">erstes Wort</th>
                <th className="font-normal">ohne Text</th>
                <th className="font-normal">Antwort ⌀</th>
              </tr>
            </thead>
            <tbody>
              {byModel.map((m) => (
                <tr className="border-t" key={m.model}>
                  <td className="py-1">{label(m.model)}</td>
                  <td>
                    {m.firstTextMs === null
                      ? "–"
                      : `${(m.firstTextMs / 1000).toFixed(1)} s`}
                  </td>
                  <td>{m.noText}</td>
                  <td>{m.answer.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex flex-col gap-1.5" data-testid="ask-qa-questions">
            {sums.map((q) => (
              <li key={q.template}>
                <span className={cn("font-medium", CALL_STYLE[q.call])}>
                  {q.call}
                </span>{" "}
                {q.template}
                {q.suggestions.length > 0 && (
                  <span className="block text-muted-foreground">
                    → {q.suggestions.join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              onClick={() =>
                download(
                  `pruefstand-${site}.md`,
                  report(),
                  "text/markdown;charset=utf-8"
                )
              }
              size="sm"
              variant="secondary"
            >
              <DownloadIcon /> Bericht
            </Button>
            <Button
              onClick={() =>
                download(
                  `pruefstand-${site}.json`,
                  JSON.stringify(results, null, 1),
                  "application/json"
                )
              }
              size="sm"
              variant="ghost"
            >
              <DownloadIcon /> Daten
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

export default AskQa;
