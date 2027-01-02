"use client";

/**
 * *Frag die Stadt* (ADR 0056): the card where a visitor asks about the
 * city with their own key. Its own chunk (city-walk.tsx loads it on the
 * first open), so the chat client, the tool schemas and this card cost a
 * visitor nothing until they ask — and nothing of three.js is in it.
 *
 * The answers are generated and say so; the tools the model used stand
 * in one line above the answer (a click lists each), so the visitor sees
 * what it looked up and what it did to the view, and the places it
 * showed are links in its text. The first questions read the moment
 * (`lib/city/ask-starters.ts`).
 */
import { Button as PlainButton } from "@ui-sdk/react/button";
import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import type { UIMessage } from "@tanstack/ai-react";
import {
  ClipboardCheckIcon,
  EarIcon,
  ArrowUpIcon,
  HistoryIcon,
  KeyRoundIcon,
  LoaderIcon,
  MapPinIcon,
  MessageCircleQuestionIcon,
  MicIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
  SquareIcon,
  SquarePenIcon,
  Volume2Icon,
  VolumeXIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import {
  ASK_KEY_HEADER,
  ASK_LIMITS,
  ASK_VISITOR_HEADER,
  askModel,
  askVisitorHeader,
  ASK_PROVIDER_BY_ID,
  ASK_PROVIDERS,
  isAskProvider,
  maskedKey,
  plausibleKey,
  providerForKey,
} from "@/lib/city/ask-city";
import type { AskModel, AskProviderId } from "@/lib/city/ask-city";
import { nearReach } from "@/lib/city/ask-knowledge";
import { BRIEFING_EVENT } from "@/lib/city/ask-briefing";
import type { BriefingEventValue } from "@/lib/city/ask-briefing";
import { evidenceCount, weighAnswer } from "@/lib/city/ask-evidence";
import type { WeighedSentence } from "@/lib/city/ask-evidence";
import { mentionRuns } from "@/lib/city/ask-mentions";
import type { MentionRun } from "@/lib/city/ask-mentions";
import { starterQuestions } from "@/lib/city/ask-starters";
import { flyIntoLine } from "./prompt-flight";
import {
  COUNT_LABELS,
  DESIGN_LABELS,
  COUNT_RADIUS,
  NEAR_RADIUS,
  RANK_LABELS,
  TRAFFIC_LABELS,
} from "@/lib/city/ask-tools";
import { askFailure, codedRefusals } from "@/lib/city/ask-failure";
import { createAskSession } from "@/lib/city/ask-session";
import type { AskSession } from "@/lib/city/ask-session";
import { Button } from "@/components/ui/button";
import { Message, MessageContent } from "@/components/ui/message";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectGroupLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import { cn } from "cn";
import { useSidebar } from "@/components/ui/sidebar";
import { AnswerChipRows, answerChips, offeredChips } from "./ask-chips";
import { lastAnswer, shownCalls, useShownEffects } from "./ask-effects";
import type { AnswerMeasure } from "@/lib/city/crash-trail";
import type { Operate } from "./ask-effects";
import { ASK_CARD_ATTR, pageBridge } from "./agent-bridge";
import type { Bridge } from "./agent-bridge";
import { namesCityView } from "@/lib/city/ask-surface";
import type { Surface } from "@/lib/city/ask-surface";
import type { ViewBefore } from "@/lib/city/ask-ways";
import { CITY_VIEW_LABEL, modeOf } from "@/lib/city/city-view-model";
import { clearAskKey, readAskKey, writeAskKey } from "./ask-key";
import type { AskKey } from "./ask-key";
import { placesShown } from "@/lib/city/ask-shown";
import { sceneTools, showPlaces } from "./ask-scene-tools";
import type { AskPlace, AskScene } from "./ask-scene-tools";
import type { AskTarget } from "@/lib/city/ask-view";
import { useSite } from "./site-context";
import {
  AskNotices,
  makeNotices,
  noticeSelected,
  OPERATED,
  SELECTED,
  SELECTED_MS,
  useOperated,
  useOperatedNotice,
} from "./ask-notices";
import {
  ASK_BAR,
  ASK_FULL,
  ASK_HALF,
  AskSheet,
  SheetMenu,
  SheetMenuItem,
  SheetStatus,
} from "./ask-sheet";
import type { AskSheetPorts, AskSnap, SheetNotice } from "./ask-sheet";
import { detailShows, useSceneStatus } from "./scene-status";
import { askRight, leftTaken, stageClass } from "./ask-stage";
import type { AskOver } from "./scene-status";
import type { Notices } from "./ask-notices";
import { VoicePicker } from "./voice-picker";
import { useOnce } from "./use-once";
import { EvidenceLine, evidenceSources, Weighed } from "./ask-evidence";
import { AskKonserve } from "./ask-konserve";
import { RankBars, rankView } from "./ask-rank";
import type { CardAnswer, CardQuestion } from "./card-ask";
import { useDictation, useSpeech } from "./ask-voice";
import type { Dictation, Speech } from "./ask-voice";

// the Prüfstand (`?pruefstand=1`): its own chunk, only with the knob
const AskQa = lazy(async () => await import("./ask-qa"));

/** Whether the page was opened with the Prüfstand's knob. */
function wantsQa(): boolean {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("pruefstand") === "1"
  );
}
/** A tap's handler: the session's event, in the tap's call stack (iOS
 *  speaks only what a tap began). */
const pressed =
  (
    session: AskSession,
    type: "hearingPressed" | "micPressed" | "readingPressed" | "stopPressed"
  ) =>
  () => {
    session.dispatch({ type });
  };

interface Props {
  /** a question the Detailansicht asks (card-ask.tsx) */
  cardQuestion?: CardQuestion | null;
  coarse: boolean;
  /** the answer to it, for the Detailansicht to tell back */
  onCardAnswer?: (answer: CardAnswer) => void;
  /** an answer ended: its numbers, never its words (crash-trail.ts) */
  onMeasured?: (measure: AnswerMeasure) => void;
  /** the chat has asked the card's question */
  onCardTaken?: (n: number) => void;
  onClose: () => void;
  /** the places the last answer named, for the Stadtansicht */
  onPlaces?: (places: readonly AskPlace[]) => void;
  /** what keeps a phone's Detailansicht over the sheet, or under it */
  detail?: Pick<AskOver, "card" | "hushed">;
  /** a question goes out: the Detailansicht's own, or one typed */
  onQuestion?: (fromCard: boolean) => void;
  /** a phone's sheet stands above its bar (the scene's controls yield),
   *  and whether it takes the whole screen (the key's form) */
  onRaised?: (raised: boolean, whole: boolean) => void;
  scene: AskScene;
  site: string;
}

const AskCity = ({
  cardQuestion = null,
  coarse: coarseNow,
  detail,
  onCardAnswer,
  onCardTaken,
  onClose,
  onMeasured,
  onPlaces,
  onQuestion,
  onRaised,
  scene,
  site,
}: Props) => {
  // sheet or card for as long as it is open: a pointer that changes (a
  // mouse attached) would mount the conversation anew, and end it
  const coarse = useOnce(() => coarseNow);
  const [key, setKey] = useState<AskKey | null>(() => {
    const stored = readAskKey();
    // a key checked without a token (a server not yet set up, or a local
    // one) is checked again rather than refused at the first question
    return stored?.token && stored.expires > Date.now() ? stored : null;
  });
  // one voice, one microphone and one session per card: a new key keeps
  // the Hörmodus, reading aloud and iOS's primed engine
  const speech = useSpeech();
  const dictation = useDictation();
  // the hooks' latest values, for the session's ports: set in a layout
  // effect, which runs before every passive effect of the commit — the
  // child Conversation's run first and dispatch (an answer's end reads
  // it aloud), so a passive one here would hand them last render's
  const latest = useRef({ dictation, scene, speech });
  useLayoutEffect(() => {
    latest.current = { dictation, scene, speech };
  });
  // the conversation's handler for a question the microphone heard
  const onSpoken = useRef<(text: string) => void>(() => {
    // no conversation: nothing to ask
  });
  const hearSpoken = useCallback((handler: (text: string) => void) => {
    onSpoken.current = handler;
  }, []);
  const session = useOnce(() =>
    createAskSession({
      speech: {
        prime: () => latest.current.speech.prime(),
        speak: (text) => latest.current.speech.speak(text),
        stop: () => latest.current.speech.stop(),
        supported: () => latest.current.speech.supported,
      },
      dictation: {
        start: () =>
          latest.current.dictation.start((text) => onSpoken.current(text)),
        stop: () => latest.current.dictation.stop(),
        abort: () => latest.current.dictation.abort(),
      },
      scene: {
        setListening: (on) => latest.current.scene.setListening(on),
        haltAnswerGlide: () => latest.current.scene.haltAnswerGlide(),
      },
    })
  );
  // the Hörmodus (the Sprachführer, ADR 0057): a soft vignette, the scene
  // barely drawn, the answers read aloud
  const { hearing, reading } = useSyncExternalStore(
    session.subscribe,
    session.state,
    session.state
  );
  // a new conversation is a new card body: a new thread, new first questions
  const [round, setRound] = useState(0);
  const qa = useOnce(wantsQa);
  const [checking, setChecking] = useState(false);
  const [qaOpened, setQaOpened] = useState(false);
  // the conversation shows: a key stands and the Prüfstand is not open
  const talking = key !== null && !checking;
  const aside = useSidebarOpen();
  // the selection's cards stand at the left: the stage keeps clear of them
  const inquiry = useSceneStatus("inquiry");
  const mode = useSceneStatus("mode");
  const city = useSite().name;
  useEffect(
    () => () => {
      session.dispatch({ type: "closed" });
    },
    [session]
  );
  // the microphone's close: an answer owed to it is read now
  const wasListening = useRef(false);
  useEffect(() => {
    if (wasListening.current && !dictation.listening) {
      session.dispatch({ type: "micClosed" });
    }
    wasListening.current = dictation.listening;
  }, [dictation.listening, session]);
  useEffect(() => {
    session.dispatch({ type: "paused", on: !key });
  }, [key, session]);
  // the key the conversation runs on, kept while the form is open
  const [held, setHeld] = useState(key);
  // the whole conversation, on demand: the answer itself shows in the
  // city, its last turn under the question (ADR 0066)
  const [verlauf, setVerlauf] = useState(false);
  const notices = useOnce(makeNotices);
  useEffect(() => () => notices.dismiss(), [notices]);
  const { covered, onSnap, ports, rest } = useAskSheet(
    coarse,
    talking,
    onRaised,
    detail
  );
  const menu = key && (
    <AskMenu
      askKey={key}
      onClose={onClose}
      onKey={() => setKey(null)}
      onNew={() => setRound((r) => r + 1)}
      onQa={
        qa
          ? () => {
              setQaOpened(true);
              setChecking(true);
            }
          : null
      }
    />
  );
  // a desktop's conversation stands in the city itself: no card, the
  // answer as a caption over a veil, the field below it (ADR 0067)
  const stage = !coarse && talking;
  const frame = (content: ReactNode) => {
    if (coarse) {
      return (
        <AskSheet
          covered={covered}
          onClose={onClose}
          onSnap={onSnap}
          snap={rest}
        >
          {content}
        </AskSheet>
      );
    }
    return (
      <div
        className={
          stage
            ? stageClass(aside, leftTaken(aside, inquiry !== null, mode))
            : dockClass(aside, verlauf && talking)
        }
        // the caption covers the picture's bottom: the framing keeps the
        // places above it (free-view.ts)
        data-scene-cover=""
        data-stage={stage ? "" : undefined}
        data-testid="ask-dock"
      >
        {content}
      </div>
    );
  };
  return (
    <>
      {hearing && <HearingVeil onEnd={pressed(session, "hearingPressed")} />}
      <section
        aria-label="Frag die Stadt"
        className="contents"
        data-testid="ask-card"
        {...{ [ASK_CARD_ATTR]: "" }}
      >
        {frame(
          <>
            <AskHead
              askKey={key}
              checking={checking}
              hidden={talking}
              onClose={onClose}
              onKey={() => setKey(null)}
              onNew={() => setRound((r) => r + 1)}
              onQa={
                qa
                  ? () => {
                      setQaOpened(true);
                      setChecking((on) => !on);
                    }
                  : null
              }
            />
            {/* once opened, the Prüfstand stays while the card is open (a run
            goes on behind the conversation); the conversation stays behind
            it, its answer still streaming */}
            {key && qaOpened && (
              <div
                className={cn(
                  "flex min-h-0 flex-1 flex-col",
                  !checking && "hidden"
                )}
              >
                <Suspense fallback={null}>
                  <AskQa askKey={key} city={city} site={site} />
                </Suspense>
              </div>
            )}
            {held && (
              // a renewed token keeps the conversation: it stays mounted, hidden,
              // while the key is checked again (or the Prüfstand is open), and
              // remounts only for another key
              <div className={talking ? "contents" : "hidden"}>
                <Conversation
                  askKey={key ?? held}
                  cardQuestion={cardQuestion}
                  onQuestion={onQuestion}
                  onCardAnswer={onCardAnswer}
                  onCardTaken={onCardTaken}
                  onMeasured={onMeasured}
                  paused={!talking}
                  dictation={dictation}
                  hearing={hearing}
                  key={`${held.provider}:${held.key}:${round}`}
                  notices={notices}
                  sheet={coarse ? { ...ports, menu } : null}
                  stage={
                    coarse
                      ? null
                      : {
                          menu,
                          onClose,
                          onVerlauf: () => setVerlauf((on) => !on),
                        }
                  }
                  verlauf={coarse ? ports.full : verlauf}
                  onKeyProblem={() => setKey(null)}
                  onPlaces={onPlaces}
                  onSpoken={hearSpoken}
                  reading={reading}
                  scene={scene}
                  session={session}
                  site={site}
                  speech={speech}
                />
              </div>
            )}
            {!key && (
              <KeyForm
                // no conversation yet: the answers told ahead come first
                intro={<AskKonserve away={held !== null} scene={scene} />}
                waiting={waitingFor(cardQuestion)}
                // a forgotten key ends the conversation that runs on it
                onForget={() => {
                  setHeld(null);
                  session.dispatch({ type: "keyForgotten" });
                }}
                onKey={(k) => {
                  writeAskKey(k);
                  setKey(k);
                  setHeld(k);
                }}
              />
            )}
          </>
        )}
      </section>
      {!coarse && <AskNotices notices={notices} />}
    </>
  );
};

/**
 * The card's head: what answers, and the card's own switches. A phone's
 * conversation has them in its menu (`hidden`, ask-sheet.tsx).
 */
const AskHead = ({
  askKey,
  checking,
  hidden,
  onClose,
  onKey,
  onNew,
  onQa,
}: {
  askKey: AskKey | null;
  /** the Prüfstand is open */
  checking: boolean;
  hidden: boolean;
  onClose: () => void;
  onKey: () => void;
  onNew: () => void;
  /** opens or closes the Prüfstand, where the knob is set */
  onQa: (() => void) | null;
}) =>
  hidden ? null : (
    <header className="flex items-start gap-2 px-4 pt-3 pb-2">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-medium tracking-[0.14em] text-primary uppercase">
          Frag die Stadt
        </p>
        <h2 className="font-heading text-base leading-tight">
          {askKey
            ? `${ASK_PROVIDER_BY_ID[askKey.provider].label} · ${modelLabel(askKey)}`
            : "Mit deinem eigenen Schlüssel"}
        </h2>
      </div>
      {askKey && onQa && (
        <PlainButton
          aria-label="Prüfstand"
          aria-pressed={checking}
          className={cn(
            "rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground",
            checking && "bg-muted text-foreground"
          )}
          data-testid="ask-qa-open"
          onClick={onQa}
          title="Prüfstand: alle Startfragen prüfen"
          type="button"
        >
          <ClipboardCheckIcon className="size-4" />
        </PlainButton>
      )}
      {askKey && (
        <>
          <PlainButton
            aria-label="Neues Gespräch"
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            data-testid="ask-new"
            onClick={onNew}
            title="Neues Gespräch beginnen"
            type="button"
          >
            <SquarePenIcon className="size-4" />
          </PlainButton>
          <PlainButton
            aria-label="Schlüssel ändern"
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={onKey}
            title={`Schlüssel ${maskedKey(askKey.key)} ändern`}
            type="button"
          >
            <KeyRoundIcon className="size-4" />
          </PlainButton>
        </>
      )}
      <PlainButton
        aria-label="Frag die Stadt schließen"
        className="-mr-1 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={onClose}
        title="Schließen"
        type="button"
      >
        <XIcon className="size-4" />
      </PlainButton>
    </header>
  );

/**
 * A phone's sheet (ask-sheet.tsx): where it rests, what the
 * conversation may ask of it, and whether the Detailansicht's sheet
 * lies over it. The key's form and the Prüfstand take its whole height.
 */
function useAskSheet(
  coarse: boolean,
  talking: boolean,
  onRaised: ((raised: boolean, whole: boolean) => void) | undefined,
  detail: Pick<AskOver, "card" | "hushed"> | undefined
) {
  const [snap, setSnap] = useState<AskSnap>(ASK_HALF);
  const rest = talking ? snap : ASK_FULL;
  const whole = coarse && !talking;
  const covered = detailShows(useSceneStatus("inquiry"), {
    ...detail,
    open: true,
    whole,
  });
  const raised = coarse && rest !== ASK_BAR && !covered;
  useEffect(() => {
    onRaised?.(raised, whole);
  }, [onRaised, raised, whole]);
  useEffect(() => () => onRaised?.(false, false), [onRaised]);
  const ports = useMemo<Omit<AskSheetPorts, "menu">>(() => {
    const fromBar = () => setSnap((at) => (at === ASK_BAR ? ASK_HALF : at));
    return {
      full: snap === ASK_FULL,
      onAnswered: fromBar,
      onAsked: () => setSnap(ASK_BAR),
      onFocus: () => setSnap(ASK_FULL),
      onRaise: fromBar,
    };
  }, [snap]);
  return { covered, onSnap: setSnap, ports, rest };
}

/** A phone's menu rows: what a desktop's card has in its head. */
const AskMenu = ({
  askKey,
  onClose,
  onKey,
  onNew,
  onQa,
}: {
  askKey: AskKey;
  onClose: () => void;
  onKey: () => void;
  onNew: () => void;
  /** opens the Prüfstand, where the knob is set */
  onQa: (() => void) | null;
}) => (
  <div className="flex flex-col" data-menu-row>
    <SheetMenuItem
      data-testid="ask-new"
      icon={<SquarePenIcon />}
      onClick={onNew}
    >
      Neues Gespräch
    </SheetMenuItem>
    <SheetMenuItem icon={<KeyRoundIcon />} onClick={onKey}>
      Schlüssel {maskedKey(askKey.key)} ändern
    </SheetMenuItem>
    {onQa && (
      <SheetMenuItem
        data-testid="ask-qa-open"
        icon={<ClipboardCheckIcon />}
        onClick={onQa}
      >
        Prüfstand
      </SheetMenuItem>
    )}
    <SheetMenuItem icon={<XIcon />} onClick={onClose}>
      Frag die Stadt schließen
    </SheetMenuItem>
    <p className="mt-1 border-t px-2.5 pt-2 pb-1 text-[11px] text-muted-foreground leading-snug">
      {ASK_PROVIDER_BY_ID[askKey.provider].label} · {modelLabel(askKey)}.{" "}
      {AI_NOTE}
    </p>
  </div>
);

/** The Hörmodus's veil and its way out. */
const HearingVeil = ({ onEnd }: { onEnd: () => void }) => (
  <>
    {/* a soft vignette, not a blackout: the city stays visible */}
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-20 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(0_0_0/0.28))]"
    />
    <PlainButton
      aria-label="Hörmodus beenden"
      // the bottom holds the question (a phone's sheet, a desktop's
      // dock), a desktop's top centre the notices: below them
      className="pointer-events-auto absolute top-16 left-1/2 z-20 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-full bg-black/45 px-3 py-1.5 text-[12px] text-white/85 shadow-sm backdrop-blur-sm hover:bg-black/60"
      data-testid="ask-hearing"
      onClick={onEnd}
      type="button"
    >
      Hörmodus · die Antworten werden vorgelesen · beenden
    </PlainButton>
  </>
);

/**
 * Where the question stands on a desktop: at the bottom, beside the
 * selection's cards (`--stack-w`: city-walk.tsx's column), so neither moves for the other; clear of the rail or the
 * open sidebar (`--ask-right`); at least 24rem wide, over the cards'
 * column only where the screen has no room beside it.
 */
const ASK_DOCK =
  "bottom-6 right-(--ask-right) left-[max(1rem,min(calc(var(--stack-w)+2rem),calc(100%-var(--ask-right)-24rem)))] max-w-[36rem]";

/** A desktop's frame, the dock (a phone's is its sheet, ask-sheet.tsx). */
function dockClass(aside: boolean, verlauf: boolean): string {
  return cn(
    "pointer-events-auto absolute z-30 flex flex-col rounded-xl bg-background/95 shadow-xl backdrop-blur-lg",
    ASK_DOCK,
    // the whole conversation: the dock rises to the top of the screen
    verlauf ? "top-16" : "max-h-[min(30rem,calc(100%-3rem))]",
    askRight(aside)
  );
}

/** Whether the scene's sidebar stands open beside the city (desktop). */
function useSidebarOpen(): boolean {
  const { isMobile, open } = useSidebar();
  return open && !isMobile;
}

// --- the key ------------------------------------------------------------------

/** A provider's models by maker, in the catalogue's order. */
function makersOf(
  models: readonly AskModel[]
): [AskModel["maker"], AskModel[]][] {
  const by = new Map<AskModel["maker"], AskModel[]>();
  for (const m of models) {
    by.set(m.maker, [...(by.get(m.maker) ?? []), m]);
  }
  return [...by];
}

/** A model as the picker lists it: its name, and what it is good for. */
const ModelName = ({ model }: { model: AskModel | undefined }) =>
  model ? (
    <span className="flex items-baseline gap-1.5">
      {model.label}
      <span className="text-muted-foreground">{model.hint}</span>
    </span>
  ) : null;

/** The question a key form holds until a key stands. */
const waitingFor = (asked: CardQuestion | null): string | null =>
  asked ? asked.text : null;

const KeyForm = ({
  intro,
  onForget,
  onKey,
  waiting = null,
}: {
  /** what the card offers before a key (the Konserve) */
  intro?: ReactNode;
  /** a question asked before a key stood (a landmark's flag): it is
   *  asked as soon as one does */
  waiting?: string | null;
  onForget: () => void;
  onKey: (key: AskKey) => void;
}) => {
  const [stored, setStored] = useState(readAskKey);
  const [provider, setProvider] = useState<AskProviderId>(
    stored?.provider ?? "anthropic"
  );
  const [model, setModel] = useState(
    stored?.model ?? ASK_PROVIDER_BY_ID.anthropic.models[0].id
  );
  // a stored key whose token ran out comes back for one more check
  const [text, setText] = useState(stored?.key ?? "");
  const [remember, setRemember] = useState(stored?.remember ?? false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const def = ASK_PROVIDER_BY_ID[provider];

  const pickProvider = (id: AskProviderId) => {
    setProvider(id);
    setModel(ASK_PROVIDER_BY_ID[id].models[0].id);
  };
  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const key = text.trim();
    if (!plausibleKey(key)) {
      setProblem("Das sieht nicht nach einem Schlüssel aus.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/schluessel", {
        method: "POST",
        headers: { "Content-Type": "application/json", [ASK_KEY_HEADER]: key },
        body: JSON.stringify({ provider }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        expires?: number;
        message?: string;
        token?: string;
      };
      if (res.ok) {
        onKey({
          provider,
          model,
          key,
          remember,
          token: body.token ?? "",
          expires: body.expires ?? Date.now() + ASK_LIMITS.tokenMs,
        });
      } else {
        setProblem(body.message ?? `Die Prüfung schlug fehl (${res.status}).`);
      }
    } catch {
      setProblem("Keine Verbindung zum Server.");
    }
    setBusy(false);
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 text-[13px]"
      onSubmit={(e) => {
        void submit(e);
      }}
    >
      {waiting && (
        <p
          className="rounded-lg bg-primary/8 px-3 py-2 text-[13px]"
          data-testid="ask-pending"
        >
          <span className="font-medium">{waiting}</span>
          <span className="text-muted-foreground">
            {" "}
            stellt Frag die Stadt, sobald dein Schlüssel steht.
          </span>
        </p>
      )}
      {intro}
      <p className="leading-relaxed text-foreground/90">
        Frag nach Gebäuden, Plätzen und Geschichte — die Antwort zeigt dir den
        Ort im Modell. Das Sprachmodell läuft mit deinem eigenen Schlüssel und
        auf deine Kosten; eine Frage kostet meist unter einem Cent.
      </p>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-muted-foreground" id="ask-provider">
          Woher dein Schlüssel ist
        </span>
        <Select
          items={ASK_PROVIDERS.map((p) => ({ value: p.id, label: p.label }))}
          onValueChange={(v) => {
            if (isAskProvider(v)) {
              pickProvider(v);
            }
          }}
          value={provider}
        >
          <SelectTrigger
            aria-labelledby="ask-provider"
            className="w-full"
            data-testid="ask-provider"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ASK_PROVIDERS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-muted-foreground" id="ask-model">
          Modell
        </span>
        <Select
          items={def.models.map((m) => ({ value: m.id, label: m.label }))}
          onValueChange={(v) => {
            if (typeof v === "string") {
              setModel(v);
            }
          }}
          value={model}
        >
          <SelectTrigger
            aria-labelledby="ask-model"
            className="w-full"
            data-testid="ask-model"
          >
            <SelectValue>
              {({ value }) => (
                <ModelName model={askModel(def.id, String(value))} />
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {makersOf(def.models).map(([maker, models]) => (
              <SelectGroup key={maker}>
                {def.models.length > models.length && (
                  <SelectGroupLabel>{maker}</SelectGroupLabel>
                )}
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    <ModelName model={m} />
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-muted-foreground">
          Schlüssel ({def.prefix}…) ·{" "}
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href={def.keysUrl}
            rel="noreferrer"
            target="_blank"
          >
            einen erstellen
          </a>
        </span>
        <input
          autoComplete="off"
          className="rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
          data-testid="ask-key"
          onChange={(e) => {
            setText(e.target.value);
            // from ten characters on, so typing "sk-" does not jump to
            // OpenAI on the way to "sk-ant-"
            const guess =
              e.target.value.trim().length >= 10
                ? providerForKey(e.target.value)
                : null;
            if (guess && guess !== provider) {
              pickProvider(guess);
            }
          }}
          placeholder={`${def.prefix}…`}
          spellCheck={false}
          type="password"
          value={text}
        />
      </label>
      <label className="flex items-start gap-2 text-[12px]">
        <input
          checked={remember}
          className="mt-0.5"
          onChange={(e) => setRemember(e.target.checked)}
          type="checkbox"
        />
        <span>
          Auf diesem Gerät merken. Sonst vergisst der Browser ihn, wenn der Tab
          schließt.
        </span>
      </label>
      {problem && (
        <p className="text-[12px] text-destructive" role="alert">
          {problem}
        </p>
      )}
      <Button disabled={busy || text.trim() === ""} size="sm" type="submit">
        {busy ? <LoaderIcon className="animate-spin" /> : <KeyRoundIcon />}
        Prüfen und loslegen
      </Button>
      <p className="text-[11px] leading-snug text-muted-foreground">
        Der Schlüssel bleibt in deinem Browser. Zu jeder Frage geht er über
        unseren Server direkt an {def.label}; gespeichert oder protokolliert
        wird er dort nicht.{" "}
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href="/datenschutz#frag-die-stadt"
          target="_blank"
        >
          Datenschutz
        </a>
        {stored && (
          <>
            {" · "}
            <PlainButton
              className="underline underline-offset-2 hover:text-foreground"
              onClick={() => {
                clearAskKey();
                setStored(null);
                onForget();
                setText("");
              }}
              type="button"
            >
              gespeicherten Schlüssel löschen
            </PlainButton>
          </>
        )}
      </p>
    </form>
  );
};

// --- the conversation -------------------------------------------------------------

/** Read aloud, speak a question, the Hörmodus: where the browser can. */
const VoiceBar = ({
  busy,
  dictation,
  hearing,
  reading,
  session,
  sheet = false,
  speech,
}: {
  /** an answer is on its way: no second question by voice */
  busy: boolean;
  dictation: Dictation;
  hearing: boolean;
  reading: boolean;
  session: AskSession;
  /** in a phone's menu: a thumb's targets */
  sheet?: boolean;
  speech: Speech;
}) => {
  if (!(speech.supported || dictation.supported)) {
    return null;
  }
  const chip = cn(
    "flex items-center gap-1 rounded-full border hover:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground",
    sheet ? "h-9 px-3 text-[13px]" : "px-2 py-0.5 text-[11px]"
  );
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5",
        sheet ? "border-b px-1 pt-1 pb-2" : "px-3 pt-2"
      )}
    >
      {dictation.supported && (
        <PlainButton
          aria-pressed={dictation.listening}
          className={cn(chip, "disabled:opacity-50")}
          disabled={busy && !dictation.listening}
          onClick={pressed(session, "micPressed")}
          title="Frage sprechen (der Browser erkennt die Sprache)"
          type="button"
        >
          <MicIcon className="size-3" />
          {dictation.listening ? "Ich höre …" : "Sprechen"}
        </PlainButton>
      )}
      {speech.supported && (
        <PlainButton
          aria-pressed={reading}
          className={chip}
          onClick={pressed(session, "readingPressed")}
          title="Antworten vorlesen"
          type="button"
        >
          {reading ? (
            <Volume2Icon className="size-3" />
          ) : (
            <VolumeXIcon className="size-3" />
          )}
          Vorlesen
        </PlainButton>
      )}
      {reading && <VoicePicker className="h-6 text-[11px]" speech={speech} />}
      {speech.supported && (
        <PlainButton
          aria-pressed={hearing}
          className={chip}
          onClick={pressed(session, "hearingPressed")}
          title="Hörmodus: die Szene ruht, die Antworten werden vorgelesen — für unterwegs, das Telefon in der Tasche"
          type="button"
        >
          <EarIcon className="size-3" />
          Hörmodus
        </PlainButton>
      )}
      {dictation.problem && (
        <span className="text-[11px] text-destructive" role="alert">
          {dictation.problem}
        </span>
      )}
    </div>
  );
};

const Conversation = ({
  askKey,
  cardQuestion,
  onQuestion,
  onCardAnswer,
  onCardTaken,
  onMeasured,
  paused,
  dictation,
  hearing,
  notices,
  onKeyProblem,
  onPlaces,
  onSpoken,
  reading,
  scene,
  session,
  sheet,
  site,
  speech,
  stage,
  verlauf,
}: {
  askKey: AskKey;
  cardQuestion: CardQuestion | null;
  onQuestion: ((fromCard: boolean) => void) | undefined;
  onCardAnswer: ((answer: CardAnswer) => void) | undefined;
  onCardTaken: ((n: number) => void) | undefined;
  onMeasured: ((measure: AnswerMeasure) => void) | undefined;
  /** hidden while the key is checked again: a card's question waits */
  paused: boolean;
  dictation: Dictation;
  hearing: boolean;
  /** the card's notices (ask-notices.tsx) */
  notices: Notices;
  onKeyProblem: () => void;
  onPlaces: ((places: readonly AskPlace[]) => void) | undefined;
  /** where the card's microphone hands a question to this conversation */
  onSpoken: (handler: (text: string) => void) => void;
  reading: boolean;
  scene: AskScene;
  session: AskSession;
  /** a phone: the sheet it stands in (ask-sheet.tsx); null on a desktop */
  sheet: AskSheetPorts | null;
  site: string;
  speech: Speech;
  /** a desktop: the stage's menu, its way out and its Verlauf; null on a
   *  phone */
  stage: AskStagePorts | null;
  /** the whole conversation, or its last turn only */
  verlauf: boolean;
}) => {
  const tools = useMemo(() => sceneTools(scene), [scene]);
  // the page's controls as the agent bridge sees them (agent-bridge.ts):
  // taken when a question is asked, sent with it and its resumes
  const bridge = useOnce(() => pageBridge(site));
  // one per question, in its order: each stands under its own question
  const surfaces = useOnce(() => keptValue<(Surface | null)[]>([]));
  const operate = useCallback<Operate>(
    (steps) => {
      void bridge.operate(steps);
    },
    [bridge]
  );
  // the server's briefing for each question, in the conversation's
  // order: the answer is checked against it (ask-evidence.ts), and every
  // request sends them back so the questions read as they first did
  const briefings = useOnce(questionBriefings);
  // the question the Detailansicht asked, while its answer is written
  const cardAsked = useOnce(() => keptValue<CardQuestion | null>(null));
  // what was selected when the question was asked: an answer that
  // selects its places offers it back
  const selectedBefore = useOnce(() => keptValue<readonly AskTarget[]>([]));
  const sceneRef = useRef(scene);
  useLayoutEffect(() => {
    sceneRef.current = scene;
  });
  // a phone says in its status line that the answer's places replaced a
  // selection, for a while
  const [restore, setRestore] = useState<(() => void) | null>(null);
  useEffect(() => {
    const id = restore
      ? setTimeout(() => setRestore(null), SELECTED_MS)
      : undefined;
    return () => clearTimeout(id);
  }, [restore]);
  const sheetRef = useRef(sheet);
  useLayoutEffect(() => {
    sheetRef.current = sheet;
  });
  // the conversation remounts for another key (keyed by it): fixed here
  const secret = askKey.key;
  const connection = useMemo(
    () =>
      // per request: where the visitor stands now goes with each question
      // (and each resume), so the server rounds a search on it
      fetchServerSentEvents("/api/frag", () => {
        // a card's question is about what the card showed when it asked,
        // whatever is open now
        const about = cardAsked.get()?.about;
        const visitor = {
          ...scene.where(),
          seitenverhaeltnis: scene.aspect(),
          ...(about ? { auswahl: about } : {}),
        };
        // a header too long for its name keeps the pose at least
        const at =
          askVisitorHeader(visitor) ??
          askVisitorHeader({ ...visitor, auswahl: undefined });
        return {
          // a refusal's code reaches the card as an answer's error does
          fetchClient: codedRefusals(fetch),
          headers: {
            [ASK_KEY_HEADER]: secret,
            ...(at ? { [ASK_VISITOR_HEADER]: at } : {}),
          },
          // the route keeps no run to rejoin: a drop is the answer's end
          reconnect: { maxAttempts: 0 },
          body: {
            vorab: briefings.all(),
            ...(surfaces.get().length > 0 ? { bedienung: surfaces.get() } : {}),
          },
        };
      }),
    [secret, scene, briefings, cardAsked, surfaces]
  );
  // one conversation per card: the provider's prompt cache is keyed by it
  const threadId = useOnce(() => crypto.randomUUID());
  // drawn once per conversation from the moment, not per render
  const starters = useOnce(() => starterQuestions(scene.moment()));
  const chat = useChat({
    threadId,
    connection,
    tools,
    onCustomEvent: (name, value) => {
      const event = value as Partial<BriefingEventValue> | null;
      if (name === BRIEFING_EVENT && typeof event?.frage === "number") {
        briefings.set(event.frage, event.vorab);
      }
    },
    forwardedProps: {
      site,
      provider: askKey.provider,
      model: askKey.model,
      token: askKey.token,
      voice: reading,
    },
  });
  const handleClear = () => {
    briefings.clear();
    surfaces.set([]);
    onPlaces?.([]);
    chat.clear();
  };
  // the session runs this conversation's answers while it is mounted;
  // its end stops the answer and the scene's waits (ask-session.ts)
  const chatRef = useRef(chat);
  useEffect(() => {
    chatRef.current = chat;
  });
  const questionRef = useRef(onQuestion);
  useEffect(() => {
    questionRef.current = onQuestion;
  });
  useEffect(() => {
    // counts the questions and the stops: a question that waited through
    // a stop, or past the conversation's end, is not sent
    let turn = 0;
    const send = async (q: string, voice: boolean) => {
      turn += 1;
      const mine = turn;
      // the selection is read before the question goes: its answer may
      // replace it, however fast it ends (a scene that does not answer
      // holds no question back)
      selectedBefore.set([]);
      setRestore(null);
      if (sheetRef.current) {
        sheetRef.current.onAsked();
        // the keyboard goes: the bar and the answer stand over the city
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
      questionRef.current?.(cardAsked.get()?.about !== undefined);
      await Promise.all([
        bridge.ready(),
        Promise.race([
          rememberPicked(sceneRef.current, selectedBefore),
          new Promise((resolve) => {
            setTimeout(resolve, PICKED_WAIT_MS);
          }),
        ]),
      ]);
      if (mine !== turn) {
        // stopped while it waited: the session is told nothing loads
        session.dispatch({ type: "answerEnded", text: "", failed: false });
        return;
      }
      const n = chatRef.current.messages.filter(
        (m) => m.role === "user"
      ).length;
      const list = Array.from(
        { length: n + 1 },
        (_, i) => surfaces.get()[i] ?? null
      );
      list[n] = bridge.surface();
      surfaces.set(list);
      bridge.asked();
      await chatRef.current.sendMessage(q, { body: { voice } });
    };
    const detach = session.attachRun({
      // `voice` with the question itself: a spoken one turns reading on
      // in the same tap, before forwardedProps has seen it
      send: (q, voice) => {
        void send(q, voice);
      },
      stop: () => {
        turn += 1;
        chatRef.current.stop();
      },
    });
    return () => {
      turn += 1;
      session.dispatch({ type: "conversationEnded" });
      detach();
    };
  }, [session, bridge, surfaces, selectedBefore, cardAsked]);
  const modelName = modelLabel(askKey);
  // the view the answer changed: its notice is set before the loading
  // edge's below (effects run in order), so an answer's selection notice,
  // the newer, stands in front for its while and this one shows after it
  const lastAnswered = turnsOf(chat.messages).at(-1);
  const trial = lastAnswered ? triedOut(lastAnswered.answer) : false;
  const operated = useOperated(bridge, !chat.isLoading);
  useOperatedNotice(notices, bridge, trial, operated && !sheet);
  // the answer's clock, from its question to its end, across a scene
  // tool's requests (crash-trail.ts AnswerMeasure)
  const clock = useRef<AnswerClock | null>(null);
  const measuredRef = useRef(onMeasured);
  useEffect(() => {
    measuredRef.current = onMeasured;
  });
  useEffect(() => {
    const c = clock.current;
    if (chat.isLoading && c && c.firstText === undefined) {
      const last = turnsOf(chat.messages).at(-1);
      const said = last?.answer.some((m) =>
        m.parts.some((p) => p.type === "text" && p.content.trim() !== "")
      );
      if (said) {
        c.firstText = performance.now();
      }
    }
  }, [chat.isLoading, chat.messages]);
  // the chat's loading edges are the answer's start and end
  const wasLoading = useRef(false);
  useEffect(() => {
    if (chat.isLoading && !wasLoading.current) {
      clock.current ??= { start: performance.now() };
      session.dispatch({ type: "answerStarted" });
    } else if (!chat.isLoading && wasLoading.current) {
      const text = lastAnswer(chat.messages);
      const failed = chat.error !== undefined;
      // the answer's places, for the Stadtansicht's select and show
      const answer = turnsOf(chat.messages).at(-1)?.answer ?? [];
      onPlaces?.(placesShown(answerChips(answer).places, scene.within));
      // its places replaced a selection: that one is a tap away
      const before = selectedBefore.get();
      if (before.length > 0 && selectedPlaces(answer, scene)) {
        const back = () => scene.select(before);
        if (sheetRef.current) {
          setRestore(() => back);
        } else {
          noticeSelected(notices, back);
        }
      }
      // (between a scene tool's requests the answer has not ended)
      if (text || failed) {
        sheetRef.current?.onAnswered();
        stopClock(clock, (c) =>
          measuredRef.current?.(
            answerMeasure(chat.messages, briefings, c, failed)
          )
        );
      }
      session.dispatch({ type: "answerEnded", text, failed });
      // the card's question: told back once its answer has its text (a
      // scene tool's request ends without)
      const asked = cardAsked.get();
      if (asked && (text || failed)) {
        onCardAnswer?.({ n: asked.n, text, model: modelName, failed });
        cardAsked.set(null);
      }
    }
    wasLoading.current = chat.isLoading;
  }, [
    chat.isLoading,
    chat.messages,
    chat.error,
    session,
    onCardAnswer,
    modelName,
    cardAsked,
    briefings,
    onPlaces,
    scene,
    notices,
    selectedBefore,
  ]);
  // a question the Detailansicht asks, once nothing else loads (after the
  // edge above, so the session knows the last answer ended) and the key
  // stands; one the session turns away waits for the next chance
  useEffect(() => {
    if (!cardQuestion || chat.isLoading || paused || cardAsked.get()) {
      return;
    }
    const q = capped(cardQuestion.text);
    cardAsked.set(cardQuestion);
    if (q && session.dispatch({ type: "typed", text: q }) === "sent") {
      onCardTaken?.(cardQuestion.n);
    } else {
      cardAsked.set(null);
    }
  }, [cardQuestion, chat.isLoading, paused, session, onCardTaken, cardAsked]);
  // ended while its answer was written (closed, a new conversation, a
  // new key): the card says so instead of waiting on
  const cardAnswerRef = useRef(onCardAnswer);
  const modelNameRef = useRef(modelName);
  useLayoutEffect(() => {
    cardAnswerRef.current = onCardAnswer;
    modelNameRef.current = modelName;
  });
  useEffect(
    () => () => {
      const asked = cardAsked.get();
      if (asked) {
        cardAnswerRef.current?.({
          n: asked.n,
          text: "",
          model: modelNameRef.current,
          failed: true,
        });
      }
    },
    [cardAsked]
  );
  useShownEffects(chat.messages, scene, operate);
  const [text, setText] = useState("");
  const ask = (question: string) => {
    const q = capped(question);
    if (q && session.dispatch({ type: "typed", text: q }) === "sent") {
      setText("");
    }
  };
  // a chip's question is asked as typed, and leaves a typed draft where
  // it is
  const askChip = (question: string) => {
    const q = capped(question);
    if (q) {
      session.dispatch({ type: "typed", text: q });
    }
  };
  // a spoken question gets a spoken answer; one heard while an answer
  // still loads (or while the key is checked again, or before a run is
  // attached) waits in the field,
  // empty or not: never over what was typed; a spoken question that is
  // asked leaves a typed draft where it is
  const askSpoken = (question: string) => {
    const q = capped(question);
    if (q && session.dispatch({ type: "spoken", text: q }) === "draft") {
      setText((t) => t || q);
    }
  };
  useEffect(() => {
    onSpoken(askSpoken);
  });
  // a renewed token (same key, no remount) clears the error it answered
  // (each check sets a new expiry, with or without a token)
  const [renewed, setRenewed] = useState({
    at: askKey.expires,
    error: undefined as Error | undefined,
  });
  if (renewed.at !== askKey.expires) {
    // only an error the check answers: one about the key
    const keyError = chat.error && askFailure(chat.error).key;
    setRenewed({
      at: askKey.expires,
      error: keyError ? chat.error : undefined,
    });
  }
  const failure =
    chat.error && chat.error !== renewed.error ? askFailure(chat.error) : null;
  // a phone's status line: the waiting words, how the last answer begins
  const waiting = useWaitingLine(chat.isLoading);
  const said = lastAnswer(chat.messages);
  const turns = turnsOf(chat.messages);
  // without the Verlauf, the last turn alone: the answer shows in the city
  const from = verlauf ? 0 : Math.max(0, turns.length - 1);

  const scroller = (
    <MessageScrollerProvider>
      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport className="px-4">
          <MessageScrollerContent className="gap-4 pb-3">
            {chat.messages.length === 0 && !stage && (
              <div className="flex flex-col gap-2 pt-1 text-[13px]">
                <p className="text-foreground/90 leading-relaxed">
                  Was möchtest du wissen? Die Antwort zeigt dir den Ort.
                </p>
                {starters.map((s) => (
                  <PlainButton
                    className="w-fit rounded-full border px-3 py-1 text-left text-[12px] hover:bg-accent"
                    data-testid="ask-starter"
                    key={s}
                    onClick={() => ask(s)}
                    type="button"
                  >
                    {s}
                  </PlainButton>
                ))}
              </div>
            )}
            {turns.slice(from).map((t, i) => {
              const k = from + i;
              const pending = chat.isLoading && k === turns.length - 1;
              const asked =
                turns.slice(0, k + 1).filter((u) => u.question).length - 1;
              const chips =
                t.answer.length > 0
                  ? offeredChips(
                      answerChips(t.answer),
                      askedBefore(turns, k),
                      viewOf(surfaces.get()[asked])
                    )
                  : null;
              // those on the city, the first eight: the chips and the
              // links in the text offer these
              const places = placesShown(chips?.places ?? [], scene.within);
              return (
                <MessageScrollerItem
                  data-older={k < turns.length - 1 ? "" : undefined}
                  key={t.question?.id ?? t.answer[0].id}
                >
                  {t.question && (
                    <Question message={t.question} stage={stage !== null} />
                  )}
                  {(t.answer.length > 0 || pending) && (
                    <Answer
                      briefing={t.question ? briefings.get(asked) : undefined}
                      messages={t.answer}
                      onPlace={
                        chat.isLoading
                          ? null
                          : (place) => {
                              void showPlaces(scene, {
                                ziele: [place],
                                aus_der_luft: !chips?.onFoot,
                              });
                            }
                      }
                      pending={pending}
                      places={places}
                    />
                  )}
                  {chips && !pending && (
                    <AnswerChipRows
                      ask={askChip}
                      busy={chat.isLoading}
                      chips={chips}
                      operate={operate}
                      places={places}
                      scene={scene}
                    />
                  )}
                </MessageScrollerItem>
              );
            })}
            {failure && (
              <p className="text-[12px] text-destructive" role="alert">
                {failure.text}{" "}
                {failure.key && (
                  <PlainButton
                    className="underline underline-offset-2"
                    onClick={onKeyProblem}
                    type="button"
                  >
                    Schlüssel prüfen
                  </PlainButton>
                )}
                {failure.reset && (
                  <PlainButton
                    className="underline underline-offset-2"
                    onClick={handleClear}
                    type="button"
                  >
                    Neu beginnen
                  </PlainButton>
                )}
              </p>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
      </MessageScroller>
    </MessageScrollerProvider>
  );
  const voice = (
    <VoiceBar
      busy={chat.isLoading}
      dictation={dictation}
      hearing={hearing}
      reading={reading}
      session={session}
      sheet={sheet !== null}
      speech={speech}
    />
  );
  const field = (
    <AskField
      focus={stage !== null}
      large={sheet !== null}
      onAsk={ask}
      onFocus={sheet?.onFocus}
      onText={setText}
      text={text}
    />
  );
  const send = (
    <SendButton
      disabled={text.trim() === ""}
      round={stage !== null}
      large={sheet !== null}
      loading={chat.isLoading}
      onStop={pressed(session, "stopPressed")}
    />
  );
  const submit = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    ask(text);
  };
  if (sheet) {
    const { onRaise: raise } = sheet;
    // one line under the field: what an answer did, with its way back,
    // else how the last answer begins
    return (
      <>
        <form className="flex items-end gap-2 px-3 pb-1" onSubmit={submit}>
          {field}
          <SheetMenu>
            {voice}
            {sheet.menu}
          </SheetMenu>
          {send}
        </form>
        <SheetStatus
          notice={sheetNotice(restore, operated, trial, bridge, () =>
            setRestore(null)
          )}
          onRaise={raise}
          text={statusText(chat.isLoading, waiting, failure !== null, said)}
          working={chat.isLoading}
        />
        <div className="flex min-h-0 flex-1 flex-col border-t pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]">
          {scroller}
        </div>
      </>
    );
  }
  if (stage) {
    return (
      <AskStage
        ask={ask}
        field={field}
        send={send}
        failed={failure !== null}
        turns={turns.length}
        ports={stage}
        scroller={scroller}
        starters={starters}
        submit={submit}
        verlauf={verlauf}
        voice={voice}
      />
    );
  }
  return (
    <>
      {scroller}
      {voice}
      <form
        className="flex items-end gap-2 border-t px-3 py-2"
        onSubmit={submit}
      >
        {field}
        {send}
      </form>
      <p className="px-4 pb-2 text-[10px] text-muted-foreground leading-snug">
        <MessageCircleQuestionIcon aria-hidden className="mr-1 inline size-3" />
        {AI_NOTE}
      </p>
    </>
  );
};

/**
 * A desktop's conversation (ADR 0067): the last turn as a caption over
 * its veil, or the first questions before any, and under it the field,
 * its menu and its way out.
 */
const AskStage = ({
  ask,
  failed,
  field,
  ports,
  scroller,
  send,
  starters,
  submit,
  turns,
  verlauf,
  voice,
}: {
  ask: (question: string) => void;
  failed: boolean;
  field: ReactNode;
  ports: AskStagePorts;
  scroller: ReactNode;
  send: ReactNode;
  starters: readonly string[];
  /** the conversation's turns: with one or a failure, the caption shows */
  turns: number;
  submit: (e: { preventDefault: () => void }) => void;
  verlauf: boolean;
  voice: ReactNode;
}) => {
  const { menu, onClose: handleClose, onVerlauf: handleVerlauf } = ports;
  return (
    <>
      {turns > 0 || failed ? (
        <AskVeil older={verlauf && turns > 1}>{scroller}</AskVeil>
      ) : (
        <div className="pointer-events-auto flex flex-wrap justify-center gap-2">
          {starters.map((s) => (
            <PlainButton
              className="rounded-full border border-white/70 bg-background/85 px-3 py-1 text-[13px] shadow-sm backdrop-blur-md hover:bg-background"
              data-testid="ask-starter"
              key={s}
              onClick={(event) => {
                // the chip morphs into the line as a landmark's flag does
                void flyIntoLine(event.currentTarget);
                ask(s);
              }}
              type="button"
            >
              {s}
            </PlainButton>
          ))}
        </div>
      )}
      <form
        className="pointer-events-auto mx-auto flex w-full max-w-[36rem] items-center gap-1 rounded-[1.5rem] border border-white/60 bg-background/90 p-1.5 pl-4 shadow-[0_8px_30px_rgb(20_12_40/0.18)] backdrop-blur-xl"
        // a landmark's flag morphs into it (prompt-flight.ts)
        data-ask-field=""
        onSubmit={submit}
      >
        {field}
        {send}
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        <SheetMenu compact>
          {voice}
          <div data-menu-row>
            <SheetMenuItem
              aria-pressed={verlauf}
              data-testid="ask-verlauf"
              icon={<HistoryIcon />}
              onClick={handleVerlauf}
            >
              Verlauf
            </SheetMenuItem>
          </div>
          {menu}
        </SheetMenu>
        <PlainButton
          aria-label="Frag die Stadt schließen"
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={handleClose}
          type="button"
        >
          <XIcon className="size-4" />
        </PlainButton>
      </form>
    </>
  );
};

/** What a desktop's stage hands its conversation. */
interface AskStagePorts {
  /** the rare switches: a new conversation, the key, the Prüfstand */
  menu: ReactNode;
  onClose: () => void;
  onVerlauf: () => void;
}

/**
 * The caption's ground: no card, a soft blurred shade rising from the
 * bottom of the screen, densest under the text and fading to nothing at
 * its edges, with the text white over it (the theme's dark tokens). The
 * Verlauf raises it; older turns stand fainter, like a film's credits.
 */
const AskVeil = ({
  children,
  older,
}: {
  children: ReactNode;
  older: boolean;
}) => (
  <div
    className={cn(
      "dark pointer-events-none relative flex min-h-0 flex-col text-center [&_[data-said]]:pointer-events-auto [&_[data-question]]:pointer-events-auto [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_fieldset]:pointer-events-auto text-foreground [text-shadow:0_1px_12px_rgb(10_8_20/0.55)]",
      "transition-[opacity,translate] duration-500 ease-out starting:translate-y-1.5 starting:opacity-0",
      // over the veil a place is white, underlined in the accent; a source
      // is a quiet white: magenta type does not read on the shade
      "[&_[data-place-link]]:text-white [&_[data-place-link]]:decoration-2 [&_[data-place-link]]:decoration-primary [&_[data-place-link]]:decoration-solid [&_[data-place-link]]:underline-offset-4 [&_[data-source]]:text-white/55",
      "[&_[data-said]]:text-[17px] [&_[data-said]]:leading-[1.45] [&_[data-question]]:text-[12.5px] [&_[data-question]]:text-white/70 [&_fieldset]:justify-center",
      older
        ? "max-h-[min(36rem,60vh)] [&_[data-older]]:opacity-50"
        : "max-h-[min(22rem,45vh)]"
    )}
    data-testid="ask-veil"
  >
    {/* wider than the screen and fading to nothing in every direction:
        no edge of it is ever seen */}
    <div
      aria-hidden
      className="pointer-events-none absolute -inset-x-[100vw] -top-36 -bottom-40 -z-10 bg-[radial-gradient(min(58vw,50rem)_100%_at_50%_100%,rgb(18_15_30/0.78),rgb(18_15_30/0.58)_42%,rgb(18_15_30/0.24)_72%,transparent)] backdrop-blur-xl [mask-image:radial-gradient(min(62vw,54rem)_100%_at_50%_100%,#000_38%,transparent)]"
    />
    {/* a long answer scrolls under a soft top edge, never a hard cut */}
    <div className="flex min-h-0 flex-col pt-6 [mask-image:linear-gradient(to_bottom,transparent,#000_1.75rem)]">
      {children}
    </div>
  </div>
);

/** A desktop's field takes the keys when the stage opens (a stable
 *  callback ref: it runs on mount, not on every render). */
const focusOnMount = (el: HTMLTextAreaElement | null) => {
  el?.focus();
};

/** A phone's field is a thumb high in type its browser does not zoom
 *  into; a desktop's pill holds one 14 px line, as tall as its buttons. */
function fieldSize(large: boolean, pill: boolean): string {
  if (large) {
    return "min-h-11 py-2.5 text-base";
  }
  return pill ? "min-h-9 py-2 text-[14px]" : "min-h-9 py-1.5 text-[13px]";
}

/** The question's field: Enter asks, Shift+Enter breaks the line. */
const AskField = ({
  focus = false,
  large,
  onAsk,
  onFocus,
  onText,
  text,
}: {
  /** taken when it mounts: a desktop's stage, opened to ask */
  focus?: boolean;
  /** a phone's: a thumb's height, and type its browser does not zoom into */
  large: boolean;
  onAsk: (question: string) => void;
  onFocus: (() => void) | undefined;
  onText: (text: string) => void;
  text: string;
}) => (
  <textarea
    aria-label="Deine Frage"
    className={cn(
      "max-h-28 flex-1 resize-none rounded-md",
      // the stage's pill is its frame
      focus
        ? "self-center bg-transparent px-0 leading-5 outline-none placeholder:text-muted-foreground/80"
        : "border bg-background px-2",
      fieldSize(large, focus)
    )}
    data-testid="ask-input"
    maxLength={ASK_LIMITS.questionChars}
    onChange={(e) => onText(e.target.value)}
    onFocus={onFocus}
    onKeyDown={(e) => {
      // keys typed here are the question's, not the walker's
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        onAsk(text);
      }
    }}
    placeholder="Frag die Stadt …"
    ref={focus ? focusOnMount : undefined}
    rows={1}
    value={text}
  />
);

/** Asks the question; while its answer comes, stops it. */
const SendButton = ({
  disabled,
  large,
  loading,
  onStop,
  round = false,
}: {
  disabled: boolean;
  large: boolean;
  loading: boolean;
  onStop: () => void;
  /** a desktop's pill: a round button, its arrow up */
  round?: boolean;
}) =>
  loading ? (
    <Button
      aria-label="Antwort abbrechen"
      className={cn(large && "size-11", round && "size-9 rounded-full")}
      onClick={onStop}
      size="icon-sm"
      type="button"
      variant="secondary"
    >
      <SquareIcon />
    </Button>
  ) : (
    <Button
      aria-label="Fragen"
      className={cn(
        large && "size-11",
        round &&
          "size-9 rounded-full disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
      )}
      disabled={disabled}
      size="icon-sm"
      type="submit"
    >
      {round ? <ArrowUpIcon /> : <SendIcon />}
    </Button>
  );

/** A key's model by its name in the catalogue, else by its id. */
const modelLabel = (key: AskKey): string =>
  askModel(key.provider, key.model)?.label ?? key.model;

/** The note every answer stands under. */
const AI_NOTE =
  "Antworten sind von einer KI generiert und können irren; die Zeile über jeder Antwort zeigt, was sie nachgeschlagen hat.";

/** A phone's status line while nothing is to be said of the view. */
function statusText(
  loading: boolean,
  waiting: string,
  failed: boolean,
  said: string
): string {
  if (loading) {
    return waiting;
  }
  if (failed) {
    return "Das hat nicht geklappt. Tippe für mehr.";
  }
  return said || "Die Antwort zeigt dir den Ort.";
}

/** A phone's notice: the selection an answer replaced, the newer, before
 *  the view it changed. */
function sheetNotice(
  restore: (() => void) | null,
  operated: boolean,
  trial: boolean,
  bridge: Bridge,
  restored: () => void
): SheetNotice | null {
  if (restore) {
    return {
      id: SELECTED,
      text: "Die Antwort hat ihre Orte ausgewählt",
      actions: [
        {
          label: "Vorherige",
          run: () => {
            restore();
            restored();
          },
        },
      ],
    };
  }
  if (!operated) {
    return null;
  }
  const back = {
    label: "Zurück",
    run: async () => {
      await bridge.undo();
    },
  };
  return trial
    ? {
        id: OPERATED,
        text: "Die Antwort zeigt eine Probeansicht",
        actions: [{ label: "Übernehmen", run: () => bridge.keep() }, back],
      }
    : {
        id: OPERATED,
        text: "Die Antwort hat die Ansicht geändert",
        actions: [back],
      };
}

/** A tool argument as text: strings and numbers as written, else nothing. */
function argText(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

const MODE_WORDS: Readonly<Record<string, string>> = {
  walk: "Gehen",
  fly: "Fliegen",
  model: "Modell",
};

/** One step of `bediene` in the trace, in the card's words. */
function stepLine(step: Record<string, unknown>): string {
  const args: readonly unknown[] = Array.isArray(step.args) ? step.args : [];
  const [a, b] = args;
  if (!namesCityView(argText(step.ref))) {
    return `Bedient „${argText(step.ref)}“`;
  }
  switch (step.action) {
    case "setTime": {
      return `Stellt die Zeit auf ${argText(a)}`;
    }
    case "setStyle": {
      return `Wechselt den Bildstil (${argText(a)})`;
    }
    case "setLayer": {
      return `${b ? "Zeigt" : "Verbirgt"} eine Datenebene`;
    }
    case "setLayers": {
      return "Stellt die Datenebenen um";
    }
    case "setMode": {
      return `Wechselt zu ${MODE_WORDS[argText(modeOf(a))] ?? argText(a)}`;
    }
    case "show": {
      return `Fliegt zu ${argText(a)}`;
    }
    default: {
      return `Wählt ${argText(a)} aus`;
    }
  }
}

/** `bediene` in the trace: its first step, and how many follow; a trial
 *  says so. */
function operateLine(args: Record<string, unknown>): string {
  const steps = Array.isArray(args.schritte)
    ? (args.schritte as Record<string, unknown>[])
    : [];
  const [first] = steps;
  if (!first) {
    return "Stellt die Ansicht um";
  }
  const more = steps.length > 1 ? ` und ${steps.length - 1} mehr` : "";
  return `${args.vorschau ? "Zur Probe: " : ""}${stepLine(first)}${more}`;
}

/**
 * A refused call says why, in the card's words (the model's are longer):
 * `was_ist_da` says `gefunden: false` where the others say `ok: false`, and
 * a call its schema refused comes back with an `error`, and never ran.
 */
function refusalLine(output: unknown): string | null {
  const said = output as
    | {
        ausserhalb?: unknown;
        error?: unknown;
        gefunden?: unknown;
        hinweis?: unknown;
        ok?: unknown;
      }
    | undefined;
  if (
    said?.ok !== false &&
    said?.gefunden !== false &&
    said?.error === undefined
  ) {
    return null;
  }
  return said.ausserhalb === true
    ? "Findet den Ort nicht in der Stadt"
    : argText(said.hinweis) || "Abgelehnt";
}

/** What `zeige` showed, once the browser has run it: the places
 *  together, or the first alone when they lie too far apart. */
function showLine(args: Record<string, unknown>, output: unknown): string {
  if (args.aus_der_luft === false) {
    return "Geht hin";
  }
  const shown = (output as { gezeigt?: unknown } | undefined)?.gezeigt;
  const n = Array.isArray(shown) ? shown.length : 1;
  return n > 1 ? `Zeigt ${n} Orte` : "Fliegt hin";
}

/** What a tool call says it did, in the steps of an answer. */
function toolLine(name: string, input: unknown, output?: unknown): string {
  const args = (input ?? {}) as Record<string, unknown>;
  const refused = refusalLine(output);
  if (refused) {
    return refused;
  }
  switch (name) {
    case "suche_stadt": {
      return `Sucht „${argText(args.anfrage)}“`;
    }
    case "in_der_naehe": {
      return `Sieht sich im Umkreis von ${nearReach(typeof args.radius === "number" ? args.radius : NEAR_RADIUS).buildings} m um`;
    }
    case "fakten": {
      return `Liest die Fakten zu ${argText(args.id)}`;
    }
    case "quellen": {
      return "Liest die Quellen";
    }
    case "was_ist_da": {
      return "Fragt, was dort steht, wohin die Ansicht zeigt";
    }
    case "miss_entwurf": {
      return designLine(args);
    }
    case "zeige": {
      return showLine(args, output);
    }
    case "bediene": {
      return operateLine(args);
    }
    default: {
      return countLine(name, args) ?? name;
    }
  }
}

/** What `miss_entwurf` measures: "Misst den Entwurf: Maße und Abstände". */
function designLine(args: Record<string, unknown>): string {
  const what = Array.isArray(args.was)
    ? args.was.map((w) => labelOf(DESIGN_LABELS, w)).filter(Boolean)
    : [];
  const which = args.varianten === true ? "die Varianten" : "den Entwurf";
  return `Misst ${which}${what.length > 0 ? `: ${what.join(", ")}` : ""}`;
}

/** The card's word for a tool's argument, "" for one it does not know. */
const labelOf = (labels: Readonly<Record<string, string>>, v: unknown) =>
  labels[argText(v)] ?? "";

/** `verkehr` in the steps of an answer. */
function trafficLine(args: Record<string, unknown>): string {
  const what = labelOf(TRAFFIC_LABELS, args.was);
  return args.name
    ? `Sieht nach „${argText(args.name)}“ im Verkehr`
    : `Sieht sich ${what} an`;
}

/** `zaehle`, `rangfolge`, `miss` and `verkehr` in the steps of an answer. */
function countLine(name: string, args: Record<string, unknown>): string | null {
  const what = labelOf(COUNT_LABELS, args.was);
  const where = args.ganze_stadt
    ? " im ganzen Stadtmodell"
    : ` im Umkreis von ${typeof args.radius === "number" ? args.radius : COUNT_RADIUS} m`;
  if (name === "zaehle") {
    return `Zählt ${what}${where}`;
  }
  if (name === "rangfolge") {
    return `Ordnet ${what} nach ${labelOf(RANK_LABELS, args.nach)}${where}`;
  }
  if (name === "verkehr") {
    return trafficLine(args);
  }
  return name === "miss" ? "Misst nach" : null;
}

function toolIcon(name: string) {
  if (name === "zeige") {
    return <MapPinIcon />;
  }
  return name === "suche_stadt" || name === "in_der_naehe" ? (
    <SearchIcon />
  ) : (
    <WrenchIcon />
  );
}

/** Whether an answer's `bediene` set something up for a trial. */
function triedOut(answer: readonly UIMessage[]): boolean {
  return answer.some((m) =>
    m.parts.some(
      (p) =>
        p.type === "tool-call" &&
        p.name === "bediene" &&
        (p.input as { vorschau?: unknown } | undefined)?.vorschau === true &&
        (p.output as { ok?: unknown } | undefined)?.ok === true
    )
  );
}

/** How long a question waits for the scene to say what is selected (ms). */
const PICKED_WAIT_MS = 400;

/** Keeps what is selected now, for the answer to offer back; nothing
 *  where the scene cannot say (it is gone). */
async function rememberPicked(
  scene: AskScene,
  into: { set: (value: readonly AskTarget[]) => void }
): Promise<void> {
  try {
    into.set(await scene.picked());
  } catch {
    into.set([]);
  }
}

/** Whether an answer selected places: a `zeige` the server answered ok
 *  with a place in the site (`showPlaces` selects only those). */
function selectedPlaces(
  answer: readonly UIMessage[],
  scene: AskScene
): boolean {
  return shownCalls(answer).some(
    (c) =>
      c.name === "zeige" &&
      Array.isArray(c.input.ziele) &&
      placesShown(c.input.ziele as AskPlace[], scene.within).length > 0
  );
}

/** A question as it is asked: trimmed, within the limit. */
const capped = (question: string) =>
  question.trim().slice(0, ASK_LIMITS.questionChars);

/** A question and the messages of its answer (an answer that used the
 *  browser's tools comes as several). */
interface Turn {
  answer: UIMessage[];
  question?: UIMessage;
}

/** A question message's words. */
function questionWords(message: UIMessage): string {
  return message.parts
    .map((p) => (p.type === "text" ? p.content : ""))
    .join("");
}

/** What was asked or offered before turn `k`: no chip repeats it. */
function askedBefore(turns: readonly Turn[], k: number): string[] {
  return turns
    .slice(0, k)
    .flatMap((t) => [
      ...(t.question ? [questionWords(t.question)] : []),
      ...answerChips(t.answer).questions,
    ]);
}

/** The Stadtansicht as a question's controls held it, or null. */
function viewOf(surface: Surface | null | undefined): ViewBefore | null {
  const view = surface?.regler.find((r) => r.label === CITY_VIEW_LABEL)?.value;
  return typeof view === "object" && view !== null && !Array.isArray(view)
    ? view
    : null;
}

function turnsOf(messages: readonly UIMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const m of messages) {
    const open = turns.at(-1);
    if (m.role === "user" || !open) {
      turns.push(
        m.role === "user" ? { answer: [], question: m } : { answer: [m] }
      );
    } else {
      open.answer.push(m);
    }
  }
  return turns;
}

/** When an answer was asked for and when its first word came (ms, the
 *  page's clock). */
interface AnswerClock {
  start: number;
  firstText?: number;
}

/** Ends a running clock, if one runs, and hands it on. */
function stopClock(
  clock: { current: AnswerClock | null },
  ended: (clock: AnswerClock) => void
): void {
  const c = clock.current;
  if (c) {
    clock.current = null;
    ended(c);
  }
}

/**
 * The last answer in numbers (crash-trail.ts AnswerMeasure): its time, its
 * steps, and its sentences weighed as the card shows them — not a word of
 * the question or the answer.
 */
function answerMeasure(
  messages: readonly UIMessage[],
  briefings: { get: (i: number) => unknown },
  clock: AnswerClock,
  failed: boolean
): AnswerMeasure {
  const turns = turnsOf(messages);
  const last = turns.at(-1);
  const parts = last ? last.answer.flatMap((m) => m.parts) : [];
  const texts = parts
    .map((p) => (p.type === "text" ? p.content : ""))
    .filter((t) => t.trim() !== "");
  const briefing = last?.question
    ? briefings.get(turns.filter((t) => t.question).length - 1)
    : undefined;
  const weighed = weighAnswer(texts, evidenceSources(parts, briefing));
  const count = evidenceCount(weighed);
  return {
    ms: performance.now() - clock.start,
    firstTextMs:
      clock.firstText === undefined ? undefined : clock.firstText - clock.start,
    calls: parts.filter(
      (p) => p.type === "tool-call" && p.name !== "vorschlaege"
    ).length,
    belegt: count.belegt,
    unbelegt: count.unbelegt,
    frei: weighed.flat().length - count.belegt - count.unbelegt,
    failed,
  };
}

/** What the card says while the model has not answered yet: the steps
 *  an answer goes through, in their order (what it looked up then shows
 *  as its own lines). */
const WAITING = [
  "Liest deine Frage …",
  "Wählt, wo es im Stadtwissen nachschaut …",
  "Sucht Gebäude, Jahreszahlen und Namen …",
  "Gleicht mit den Quellen ab …",
  "Sucht den Blick auf den Ort …",
];
/** How long one waiting line stands (ms). */
const WAITING_MS = 1800;

/** A line that shows at once that the question was heard, and keeps
 *  changing while the model thinks. */
function useWaitingLine(on: boolean): string {
  const [n, setN] = useState(0);
  // from the first step each time, and the last one stays
  const [was, setWas] = useState(on);
  if (was !== on) {
    setWas(on);
    setN(0);
  }
  useEffect(() => {
    const id = on
      ? setInterval(
          () => setN((k) => Math.min(k + 1, WAITING.length - 1)),
          WAITING_MS
        )
      : undefined;
    return () => clearInterval(id);
  }, [on]);
  return WAITING[n];
}

const Waiting = () => {
  const line = useWaitingLine(true);
  return (
    <TraceLine data-testid="ask-waiting" status="running">
      <TraceIcon>
        <SparklesIcon />
      </TraceIcon>
      <TraceTitle>{line}</TraceTitle>
    </TraceLine>
  );
};

/** What the model looked things up with (the rest acts on the view). */
const LOOKUPS = new Set([
  "suche_stadt",
  "in_der_naehe",
  "fakten",
  "quellen",
  "was_ist_da",
  "zaehle",
  "rangfolge",
  "miss",
  "miss_entwurf",
  "verkehr",
]);

/** The steps of a finished answer in one line: "3× nachgeschlagen ·
 *  gezeigt". */
function stepsSummary(names: readonly string[]): string {
  const lookups = names.filter((n) => LOOKUPS.has(n)).length;
  const shown = names.includes("zeige");
  const set = names.filter((n) => !LOOKUPS.has(n) && n !== "zeige").length;
  return [
    lookups > 0 && `${lookups}× nachgeschlagen`,
    shown && "gezeigt",
    set > 0 && `${set}× die Szene gestellt`,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface CallPart {
  id: string;
  input?: unknown;
  name: string;
  output?: unknown;
  state: string;
}

/** Whether a call never got its result: still running while the answer
 *  is live, stopped otherwise. */
function unanswered(c: CallPart): boolean {
  return (
    c.output === undefined &&
    (c.state === "awaiting-input" ||
      c.state === "input-streaming" ||
      c.state === "input-complete")
  );
}

/** The answer's steps as one collapsed line (the chain of thought): while
 *  the model works, its latest step; once it writes, a summary; a click
 *  lists them all, a stopped one marked. */
const Steps = ({
  calls,
  live,
  working,
}: {
  calls: CallPart[];
  /** the answer is still on its way: an open call runs, not stopped */
  live: boolean;
  working: boolean;
}) => {
  const now = calls.at(-1);
  const running = working && now !== undefined;
  return (
    <Trace data-testid="ask-steps">
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status={running ? "running" : undefined}>
            <TraceIcon>
              {running ? toolIcon(now.name) : <SparklesIcon />}
            </TraceIcon>
            <TraceTitle>
              {running
                ? toolLine(now.name, now.input, now.output)
                : stepsSummary(calls.map((c) => c.name))}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted>
          <Trace>
            {calls.map((c) => (
              <TraceLine key={c.id}>
                <TraceIcon>{toolIcon(c.name)}</TraceIcon>
                <TraceTitle>
                  {toolLine(c.name, c.input, c.output)}
                  {!live && unanswered(c) && " (abgebrochen)"}
                </TraceTitle>
              </TraceLine>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
};

/** A paragraph's pieces: a web link, or text runs with place mentions. */
type Piece = { url: string } | { runs: MentionRun[] };

/** An answer's paragraphs as pieces, each place linked where the answer
 *  first names it; nothing else is interpreted. */
function piecesOf(
  text: string,
  places: readonly AskPlace[],
  city: string,
  linked: Set<number>
): Piece[] {
  // a sentence's closing punctuation after a link is not part of it
  return text
    .split(
      // and a bracketed part, as in Wikipedia's „Zwinger_(Dresden)“, is
      /(?<link>https:\/\/(?:[^\s()[\]]|\([^\s()]*\))*(?:[^\s()[\].,;:!?»“”"']|\([^\s()]*\)))/gu
    )
    .map((part) =>
      part.startsWith("https://")
        ? { url: part }
        : { runs: mentionRuns(part, places, city, linked) }
    );
}

/** A paragraph with its web links clickable and the places the answer
 *  showed as buttons that fly there. */
const Linked = ({
  onPlace,
  pieces,
  places,
}: {
  onPlace: ((place: AskPlace) => void) | null;
  pieces: readonly Piece[];
  places: readonly AskPlace[];
}) => (
  <>
    {pieces.map((piece, i) =>
      "url" in piece ? (
        <a
          className="break-all underline underline-offset-2"
          // the same link may stand twice in an answer: its place keys it
          // reason: pieces never reorder, the index is stable
          key={`${i}:${piece.url}`}
          href={piece.url}
          rel="noreferrer"
          target="_blank"
        >
          {piece.url}
        </a>
      ) : (
        piece.runs.map((run, j) =>
          "place" in run ? (
            <PlainButton
              className="rounded-sm font-medium text-primary underline decoration-primary/30 decoration-dotted underline-offset-[3px] hover:decoration-solid disabled:cursor-default disabled:text-inherit disabled:no-underline"
              data-place-link=""
              data-testid="ask-mention"
              disabled={onPlace === null}
              // reason: runs never reorder, the index is stable
              key={`${i}.${j}`}
              onClick={() => onPlace?.(places[run.place])}
              title={`Zu ${places[run.place].name}`}
              type="button"
            >
              {run.text}
            </PlainButton>
          ) : (
            // reason: runs never reorder, the index is stable
            <span key={`${i}.${j}`}>{run.text}</span>
          )
        )
      )
    )}
  </>
);

const Question = ({
  message,
  stage,
}: {
  message: UIMessage;
  /** a desktop's caption: the question a quiet line over its answer */
  stage: boolean;
}) => {
  const text = questionWords(message);
  return stage ? (
    <span className="block text-muted-foreground" data-question="">
      {text}
    </span>
  ) : (
    <Message align="end">
      <MessageContent>
        <p className="w-fit max-w-[85%] self-end rounded-lg bg-primary px-2.5 py-1.5 text-[13px] text-primary-foreground">
          {text}
        </p>
      </MessageContent>
    </Message>
  );
};

/** A value the conversation keeps between renders and reads outside them
 *  (a request's options, an effect). */
function keptValue<T>(first: T) {
  let value = first;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

/** The server's briefings of a conversation's questions, by their order
 *  among its questions. */
function questionBriefings() {
  const held: unknown[] = [];
  return {
    all: () => [...held],
    clear: () => {
      held.length = 0;
    },
    get: (question: number) => held[question],
    set: (question: number, briefing: unknown) => {
      held[question] = briefing;
    },
  };
}

/** A finished answer's weighing, by its last message: the conversation
 *  renders every answer for each chunk of the newest. */
const weighings = new WeakMap<
  UIMessage,
  { briefing: unknown; weighed: WeighedSentence[][] }
>();

function weighedOnce(
  messages: readonly UIMessage[],
  briefing: unknown,
  weigh: () => WeighedSentence[][]
): WeighedSentence[][] {
  const last = messages.at(-1);
  const kept = last ? weighings.get(last) : undefined;
  if (kept && kept.briefing === briefing) {
    return kept.weighed;
  }
  const weighed = weigh();
  if (last) {
    weighings.set(last, { briefing, weighed });
  }
  return weighed;
}

/** One answer: the label, its steps in one line, its text — once it is
 *  done, each sentence marked by what bears it out (ask-evidence.ts). */
const Answer = ({
  briefing,
  messages,
  onPlace,
  pending,
  places,
}: {
  /** what the server looked up for the question before the answer */
  briefing: unknown;
  messages: readonly UIMessage[];
  onPlace: ((place: AskPlace) => void) | null;
  pending: boolean;
  places: readonly AskPlace[];
}) => {
  const city = useSite().name;
  const parts = messages.flatMap((m) => m.parts);
  // the follow-ups are the chips under the answer, not a step of it
  const calls = parts
    .filter((p) => p.type === "tool-call")
    .filter((p) => p.name !== "vorschlaege");
  const texts = parts
    .map((p) => (p.type === "text" ? p.content : ""))
    .filter((t) => t.trim() !== "");
  // still looking things up: nothing written since the last step
  const tail = parts.at(-1);
  const working =
    pending && !(tail?.type === "text" && tail.content.trim() !== "");
  // while it streams, the text as it comes; done, weighed sentence by
  // sentence
  const weighed = pending
    ? texts.map((text) => [{ text, standing: "frei" as const, quellen: [] }])
    : weighedOnce(messages, briefing, () =>
        weighAnswer(texts, evidenceSources(parts, briefing))
      );
  const linked = new Set<number>();
  const count = evidenceCount(weighed);
  // the last ranking the answer looked up, drawn from its own result
  const ranking = rankView(
    calls.findLast((c) => c.name === "rangfolge")?.output
  );
  return (
    <Message>
      <MessageContent>
        <span className="text-[10px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
          KI
        </span>
        {calls.length > 0 && (
          <Steps calls={calls} live={pending} working={working} />
        )}
        {pending && texts.length === 0 && calls.length === 0 && <Waiting />}
        {weighed.map((sentences, i) => (
          <p
            className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90"
            data-said=""
            // reason: a message's parts never reorder
            key={`t${i}`}
          >
            {sentences.map((sentence, j) => (
              <Weighed
                // reason: an answer's sentences never reorder
                key={`${i}.${j}`}
                sentence={sentence}
              >
                <Linked
                  onPlace={onPlace}
                  pieces={piecesOf(
                    sentence.text.trimEnd(),
                    places,
                    city,
                    linked
                  )}
                  places={places}
                />
              </Weighed>
            ))}
          </p>
        ))}
        {ranking && <RankBars onPlace={onPlace} view={ranking} />}
        {!pending && count.belegt + count.unbelegt > 0 && (
          <EvidenceLine count={count} />
        )}
      </MessageContent>
    </Message>
  );
};
export default AskCity;
