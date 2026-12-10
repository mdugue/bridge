/**
 * The stand-ins as a UI SDK primitive (ADR 0064): a listbox over the
 * canvas named „Im Bild“ whose options are the places the settled view
 * shows, each at its point (stand-ins.tsx renders it, stand-in-watch.ts
 * places the points). One tab stop; the arrows go to the nearest place
 * on screen that way (`spatialMove`), typing finds a place by its name
 * (`createTypeahead`), Enter or Space picks it as a click on it would,
 * and a screen reader hears how many places the view holds when it
 * settles on new ones while focus is among them (`announce`). The agent
 * bridge reads the places as the list's items and may `select` one.
 * DOM-free: the behaviours bind through the slots.
 */
import {
  announce,
  createRovingFocus,
  createTypeahead,
  definePrimitive,
  isTypeaheadKey,
  labelOf,
  spatialMove,
} from "@ui-sdk/core";
import { standInsSaid } from "@/lib/city/stand-ins";
import type { StandInPoint } from "@/lib/city/stand-ins";

/** What the list is called: the bridge and a screen reader name it so. */
export const IN_VIEW_LABEL = "Im Bild";

export interface StandInsOptions {
  /** the places the view shows */
  points?: StandInPoint[];
  /** the camera moves: the points hide where they stood */
  moving?: boolean;
  /** the keys of what is picked now (selected options) */
  picked?: string[];
  /** a place was chosen (a key press, a click, the agent) */
  onSelect?: (point: StandInPoint) => void;
}

interface StandInsState {
  items: { value: string; label: string }[];
  points: StandInPoint[];
  moving: boolean;
  picked: string[];
  focused: string | null;
}

/** The keys the list moves with. */
const LIST_KEYS = [
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "typeahead",
] as const;

const fromPoints = (points: StandInPoint[] = []) => ({
  points,
  items: points.map((p) => ({ value: p.key, label: p.label })),
});

export const standIns = definePrimitive({
  name: "stand-ins",
  options: {
    points: "value",
    moving: "boolean",
    picked: "list",
    onSelect: "callback",
  },
  state: (options: StandInsOptions): StandInsState => ({
    ...fromPoints(options.points),
    moving: options.moving ?? false,
    picked: options.picked ?? [],
    focused: null,
  }),
  sync: (options) => ({
    ...fromPoints(options.points),
    moving: options.moving ?? false,
    picked: options.picked ?? [],
  }),
  api: (context) => {
    const roving = createRovingFocus(context, {
      slot: "place",
      key: "focused",
      move: spatialMove(),
    });
    const typeahead = createTypeahead();
    let count = context.store.get().points.length;
    // a view that settles on other places while the visitor is among them
    context.onOptions((options) => {
      const next = options.points?.length ?? 0;
      const root = context.element("root");
      const inside = root?.contains(root.ownerDocument.activeElement) === true;
      if (!options.moving && next !== count && inside) {
        announce(standInsSaid(next));
      }
      count = next;
    });
    /** A place by its key or its name (the bridge passes either). */
    const find = (which: string): StandInPoint | undefined => {
      const { points } = context.store.get();
      const name = which.toLocaleLowerCase("de");
      return (
        points.find((p) => p.key === which) ??
        points.find((p) => p.label.toLocaleLowerCase("de") === name)
      );
    };
    return {
      roving,
      /** Picks a place, as a click on it does; false where none is so. */
      select(which: string): boolean {
        const point = find(which);
        if (point) {
          context.options().onSelect?.(point);
        }
        return point !== undefined;
      },
      keydown(event: KeyboardEvent, el: HTMLElement) {
        const key = el.dataset.value ?? "";
        if (
          event.key === "Enter" ||
          (event.key === " " && !typeahead.active())
        ) {
          event.preventDefault();
          this.select(key);
          return;
        }
        if (isTypeaheadKey(event)) {
          const items = roving.items();
          const current = items.findIndex((item) => item.el === el);
          const found = typeahead(
            event.key,
            items.map((item) => labelOf(item.el)),
            current
          );
          event.preventDefault();
          items[found]?.el.focus();
          return;
        }
        roving.keydown(event, el);
      },
    };
  },
  slots: (slot) => ({
    root: slot({
      role: "listbox",
      keys: [...LIST_KEYS],
      attrs: (state) => ({
        "aria-multiselectable": "true",
        "data-moving": state.moving ? "" : undefined,
      }),
      on: {
        keydown: (event, { api }) => {
          const target = event.target as HTMLElement | null;
          if (target?.dataset.slot === "stand-ins-place") {
            api.keydown(event, target);
          }
        },
      },
    }),
    place: slot<{ value: string }>({
      props: { value: "string" },
      role: "option",
      focus: "roving",
      attrs: (state, part) => ({
        "aria-selected": String(state.picked.includes(part.key)),
        "data-value": part.key,
        tabindex: part.api.roving.tabIndex(state, part),
      }),
      press: ({ api, key }) => {
        api.select(key);
      },
      bind: (el, part) => part.api.roving.bind(el, part),
    }),
  }),
  agent: { actions: ["select"] },
});
