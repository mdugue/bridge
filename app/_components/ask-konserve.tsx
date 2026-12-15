"use client";

/**
 * *Frag die Stadt* without a key (ADR 0056): the Konserve's answers told
 * ahead (lib/city/konserve.ts), offered above the key form, those about
 * what stands nearest first. A tap plays one as a live answer would —
 * its text, its sources, a flight to its places — marked as told ahead by
 * its author. No model, no key, no request but the site's own file.
 */
import { Button as PlainButton } from "@ui-sdk/react/button";
import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { isKonserve, konserveNearest } from "@/lib/city/konserve";
import type { KonserveAnswer, KonserveFile } from "@/lib/city/konserve";
import { showPlaces } from "./ask-scene-tools";
import type { AskScene } from "./ask-scene-tools";
import { useSceneStatus } from "./scene-status";

/** How many answers the card offers at first. */
const OFFERED = 4;

// "YYYY-MM-DD" parses as midnight UTC: told in UTC, it is that day anywhere
const DAY = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** The site's Konserve, fetched once the card shows it; null until then
 *  or where the site has none. */
function useKonserve(): KonserveFile | null {
  const url = useSceneStatus("site")?.konserveUrl ?? null;
  const [loaded, setLoaded] = useState<{
    url: string;
    file: KonserveFile | null;
  } | null>(null);
  useEffect(() => {
    let live = true;
    if (url) {
      void fetch(url)
        .then(async (res) => (res.ok ? ((await res.json()) as unknown) : null))
        .catch(() => null)
        .then((json) => {
          if (live) {
            setLoaded({ url, file: isKonserve(json) ? json : null });
          }
          return null;
        });
    }
    return () => {
      live = false;
    };
  }, [url]);
  return url && loaded?.url === url ? loaded.file : null;
}

export const AskKonserve = ({
  away,
  scene,
}: {
  /** a conversation runs (its key is checked again): not offered */
  away: boolean;
  scene: AskScene;
}) => {
  const konserve = useKonserve();
  const [open, setOpen] = useState<KonserveAnswer | null>(null);
  const [all, setAll] = useState(false);
  // drawn once the file is there, from where the visitor stands then
  const [offered, setOffered] = useState<KonserveAnswer[] | null>(null);
  if (konserve && offered === null) {
    setOffered(konserveNearest(konserve.antworten, scene.from(), OFFERED));
  }
  if (away || !konserve || offered === null) {
    return null;
  }
  const play = (answer: KonserveAnswer) => {
    setOpen(answer);
    if (answer.places && answer.places.length > 0) {
      void showPlaces(
        scene,
        { ziele: answer.places, aus_der_luft: true },
        undefined,
        true
      );
    }
  };
  if (open) {
    return (
      <section
        className="flex flex-col gap-2 rounded-md bg-muted/50 p-3"
        data-testid="ask-konserve-answer"
      >
        <PlainButton
          className="inline-flex w-fit items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          onClick={() => setOpen(null)}
          type="button"
        >
          <ArrowLeftIcon aria-hidden className="size-3" />
          Andere Fragen
        </PlainButton>
        <p className="font-medium">{open.frage}</p>
        <span className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
          KI · vorab
        </span>
        {open.text.map((p, i) => (
          // a static list: two paragraphs may read alike
          <p className="leading-relaxed text-foreground/90" key={i}>
            {p}
          </p>
        ))}
        <p className="text-[10.5px] text-muted-foreground">
          Vorab erzählt von {konserve.by} (KI),{" "}
          {DAY.format(new Date(konserve.written))}; jeder Satz steht so in den
          Quellen:{" "}
          {open.quellen.map((q, i) => (
            <span key={i}>
              {i > 0 && ", "}
              <a
                className="underline underline-offset-2"
                href={q.url}
                rel="noreferrer"
                target="_blank"
              >
                {q.label}
              </a>
            </span>
          ))}
          .
        </p>
        {open.folgefragen && open.folgefragen.length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            Mit eigenem Schlüssel weiterfragen, etwa: „{open.folgefragen[0]}“
          </p>
        )}
      </section>
    );
  }
  const shown = all ? konserve.antworten : offered;
  return (
    <section className="flex flex-col gap-1.5" data-testid="ask-konserve">
      <p className="text-[12px] text-muted-foreground">
        Ohne Schlüssel: vorab beantwortet
      </p>
      <div className="flex flex-col gap-1">
        {shown.map((a) => (
          <PlainButton
            className="w-fit rounded-full border px-3 py-1 text-left text-[12px] hover:bg-accent"
            data-testid="ask-konserve-question"
            key={a.id}
            onClick={() => play(a)}
            type="button"
          >
            {a.frage}
          </PlainButton>
        ))}
      </div>
      {!all && konserve.antworten.length > shown.length && (
        <PlainButton
          className="w-fit text-[11px] text-muted-foreground underline decoration-dotted underline-offset-2"
          onClick={() => setAll(true)}
          type="button"
        >
          Alle {konserve.antworten.length} zeigen
        </PlainButton>
      )}
      <p className="mt-1 text-[12px] text-muted-foreground">
        Eigene Fragen stellst du mit deinem Schlüssel:
      </p>
    </section>
  );
};
