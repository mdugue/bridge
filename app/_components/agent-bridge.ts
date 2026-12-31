/**
 * The page's agent bridge (UI SDK `createAgent`, ADR 0064), loaded with
 * the chat, the palette or a browser that offers WebMCP, never with the
 * first frame. One per page: the bridge has no `destroy`.
 *
 * - `surface()` is what a question sends of the controls (lib/city/
 *   ask-surface.ts): the Stadtansicht and the HUD's parts, outside the
 *   chat's own card, and what the visitor changed since the last one.
 * - `operate()` carries out a `bediene` call's steps as the agent; a step
 *   the bridge refuses is told back with the next question.
 * - `undo()` puts back what the agent changed since the last question,
 *   through the same setters (`createHistory`'s `undoSource`).
 * - A step on a part marked `data-agent-confirm` is refused: the card
 *   asks no one in the visitor's stead.
 * - Where the browser offers WebMCP (`document.modelContext`), its own
 *   agent gets the bridge's tools and two lookups in the Stadtwissen
 *   (`GET /api/wissen`); elsewhere nothing is registered.
 */
import { createAgent, registerTools } from "@ui-sdk/react/agent";
import type { AgentAction, AgentComponent } from "@ui-sdk/react/agent";
import { createHistory } from "@ui-sdk/react/history";
import { elementOf } from "@ui-sdk/react/observe";
import { CITY_VIEW_LABEL } from "@/lib/city/city-view-model";
import { SURFACE_LIMITS } from "@/lib/city/ask-surface";
import type {
  OperateStep,
  Surface,
  SurfaceChange,
  SurfaceControl,
} from "@/lib/city/ask-surface";

/** The chat's own card: its controls are the visitor's, not the model's. */
export const ASK_CARD_ATTR = "data-ask-card";

/** The Stadtansicht's state keys, which the history records and restores
 *  through its setters (`setTime`, …), besides the parts' own. */
const RECORDED = [
  "value",
  "checked",
  "pressed",
  "time",
  "style",
  "layers",
  "mode",
];

const CITY_VIEW_KEYS = ["time", "style", "layers", "mode"] as const;

/** Never a step a person must approve. */
const allow = (step: AgentAction) => !step.confirm;

const inCard = (ref: string) =>
  elementOf(ref)?.closest(`[${ASK_CARD_ATTR}]`) != null;

/** How long a question or a step waits for the Stadtansicht, and how
 *  often it looks. */
const READY_WAIT_MS = 2000;
const READY_STEP_MS = 50;

/**
 * Lets the bridge into the closed panel (components/ui/sidebar.tsx) until
 * the returned function is called. Closed it is out of a person's reach,
 * and so out of an agent's; but the chat names its steps in one go, with no
 * second look after a press on *Erkunden*. The panel stays unseen. (A
 * phone's closed drawer is not on the page at all.)
 */
function reachPanel(): () => void {
  const panel = document.querySelector<HTMLElement>("[data-panel=closed]");
  if (panel) {
    panel.inert = false;
    panel.dataset.reached = "";
  }
  return () => {
    if (panel) {
      delete panel.dataset.reached;
      // (it may have been opened meanwhile)
      panel.inert = panel.dataset.panel === "closed";
    }
  };
}

/** One snapshot entry as the summary names it. */
function control(entry: AgentComponent): SurfaceControl {
  const value =
    entry.label === CITY_VIEW_LABEL
      ? Object.fromEntries(CITY_VIEW_KEYS.map((k) => [k, entry[k]]))
      : entry.value;
  const pick = <T>(k: string, t: string) =>
    typeof entry[k] === t ? { [k]: entry[k] as T } : {};
  return {
    ref: entry.ref,
    component: entry.component,
    label: entry.label ?? "",
    actions: entry.actions.filter(
      (a) => a !== "press" || entry.component === "button"
    ),
    ...(value === undefined ? {} : { value }),
    ...pick<boolean>("checked", "boolean"),
    ...pick<boolean>("pressed", "boolean"),
    ...pick<number>("min", "number"),
    ...pick<number>("max", "number"),
    ...(entry.items
      ? { items: entry.items.slice(0, SURFACE_LIMITS.items) }
      : {}),
  };
}

/** WebMCP's registry, where the browser has one. */
interface ModelContext {
  registerTool: (
    tool: {
      name: string;
      description: string;
      inputSchema: Record<string, unknown>;
      annotations?: Record<string, boolean>;
      execute: (input: Record<string, unknown>) => Promise<unknown>;
    },
    options?: { signal?: AbortSignal }
  ) => Promise<unknown>;
}

const wissen = async (params: Record<string, string>) => {
  const r = await fetch(`/api/wissen?${new URLSearchParams(params)}`);
  return (await r.json()) as unknown;
};

/** The Stadtwissen's lookups as tools for a browser's agent, for the city
 *  the page shows when a tool runs. */
function registerKnowledge(siteNow: () => string): () => void {
  const context = (document as { modelContext?: ModelContext }).modelContext;
  const stop = new AbortController();
  const tools = [
    {
      name: "stadtwissen_suche",
      description:
        "Sucht im Stadtwissen dieses digitalen Zwillings Wahrzeichen, Denkmale und Gebäude nach Namen oder Adresse. Gibt Treffer mit Kennung und Lage zurück.",
      inputSchema: {
        type: "object",
        properties: { anfrage: { type: "string" } },
        required: ["anfrage"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input: Record<string, unknown>) =>
        await wissen({
          site: siteNow(),
          was: "suche",
          q: typeof input.anfrage === "string" ? input.anfrage : "",
        }),
    },
    {
      name: "stadtwissen_fakten",
      description:
        "Liest, was das Stadtwissen zu einer Kennung aus stadtwissen_suche weiß (Wikidata, Denkmalliste, Gebäude).",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
      },
      annotations: { readOnlyHint: true },
      execute: async (input: Record<string, unknown>) =>
        await wissen({
          site: siteNow(),
          was: "fakten",
          id: typeof input.id === "string" ? input.id : "",
        }),
    },
  ];
  for (const tool of tools) {
    // a registry that refuses a tool leaves the page as it was
    context?.registerTool(tool, { signal: stop.signal }).catch(() => null);
  }
  return () => stop.abort();
}

function makeBridge(first: string) {
  // the page outlives a city: a client-side move to another one keeps the
  // bridge (it has no `destroy`), so the city is read when a tool runs
  let site = first;
  const agent = createAgent({ allow });
  const history = createHistory(agent, { keys: RECORDED });
  // what the visitor changed since the last question, one line per
  // control and key: its first previous value, its last value
  const since = new Map<string, SurfaceChange>();
  const remember = (change: SurfaceChange) => {
    const key = `${change.label}\u0000${change.key}`;
    const before = since.get(key);
    since.delete(key);
    since.set(key, before ? { ...change, previous: before.previous } : change);
  };
  // the chat's own steps run while this counts; an agent's change outside
  // them is the browser's own agent (WebMCP), which the model hears of
  let chatActing = 0;
  // whether the chat's steps ran since the question: only then Zurück
  // (the history records a change once its owner took it, after `act`)
  let chatOperated = false;
  const listeners = new Set<() => void>();
  const operated = (on: boolean) => {
    chatOperated = on;
    for (const l of listeners) {
      l();
    }
  };
  agent.subscribe((c) => {
    // the chat's own steps and the page's syncs are no news to the model
    const chats = c.source === "agent" && chatActing > 0;
    if (chats || c.source === "programmatic" || inCard(c.ref)) {
      return;
    }
    remember({
      label: c.label ?? c.component,
      key: c.key,
      value: c.value,
      previous: c.previous,
      source: c.source === "agent" ? "browser-agent" : c.source,
    });
  });
  const unregisterUi = registerTools(agent, { allow });
  const unregisterKnowledge = registerKnowledge(() => site);
  const unregister = () => {
    unregisterUi();
    unregisterKnowledge();
  };
  /** Waits until the Stadtansicht is among the controls: its host loads
   *  apart from the chat, and a question or a step before it would miss
   *  it. Gives up after READY_WAIT_MS. */
  const ready = async (): Promise<void> => {
    const until = Date.now() + READY_WAIT_MS;
    while (
      Date.now() < until &&
      !agent.snapshot().some((e) => e.label === CITY_VIEW_LABEL)
    ) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, READY_STEP_MS);
      });
    }
  };
  return {
    agent,
    /** the city the page shows now: another one starts afresh */
    showing(next: string) {
      if (next !== site) {
        site = next;
        since.clear();
        history.clear();
        operated(false);
      }
    },
    /** the controls and the changes since the last question; asking
     *  empties the changes and starts a new round of what `undo` reverts */
    surface(): Surface {
      const leave = reachPanel();
      const seen = agent.snapshot();
      leave();
      const regler = seen
        .filter(
          (e) =>
            !e.offPage &&
            e.label &&
            e.actions.length > 0 &&
            !["more", "closed"].includes(e.component) &&
            !inCard(e.ref)
        )
        .map(control);
      const seither = [...since.values()].slice(-SURFACE_LIMITS.changes);
      return { regler, seither };
    },
    /** a new question: the changes told, the agent's last round kept */
    asked() {
      since.clear();
      history.clear();
      operated(false);
    },
    ready,
    /** runs a `bediene` call's steps; a refusal is told back next time */
    async operate(steps: readonly OperateStep[]): Promise<boolean> {
      await ready();
      const leave = reachPanel();
      chatActing += 1;
      const result = await agent
        .act({
          steps: steps.map((s) => ({
            ref: s.ref,
            action: s.action,
            args: [...(s.args ?? [])],
          })),
        })
        .finally(() => {
          chatActing -= 1;
          leave();
        });
      operated(true);
      if (!result.ok) {
        remember({
          label: "bediene",
          key: "abgelehnt",
          value: result.error?.message ?? "abgelehnt",
          source: "abgelehnt",
        });
      }
      return result.ok;
    },
    /** whether the chat's steps changed something since the question */
    changed: () =>
      chatOperated &&
      history.entries().some((e) => e.source === "agent" && !e.reverted),
    /** keeps what the agent changed: `undo` no longer reverts it */
    keep: () => {
      history.clear();
      operated(false);
    },
    /** puts back what agents changed since the last question (a browser
     *  agent's changes in the same while too: the history knows one
     *  agent) */
    undo: async () => {
      const leave = reachPanel();
      return await history.undoSource("agent").finally(leave);
    },
    /** history listeners, for the card's Zurück */
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      const off = history.subscribe(listener);
      return () => {
        listeners.delete(listener);
        off();
      };
    },
    unregister,
  };
}

export type Bridge = ReturnType<typeof makeBridge>;

let bridge: Bridge | null = null;

/** The page's one bridge, made on first use, for the city it shows. */
export function pageBridge(site: string): Bridge {
  bridge ??= makeBridge(site);
  bridge.showing(site);
  return bridge;
}
