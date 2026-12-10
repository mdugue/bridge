/**
 * The stand-ins as a UI SDK primitive (ADR 0065): a listbox over the
 * canvas named „Im Bild“ whose options are the places the settled view
 * shows, each at its point (stand-ins.tsx renders it, stand-in-watch.ts
 * places the points). One tab stop; the arrows go to the nearest place
 * on screen that way (`spatialMove`), typing finds a place by its name
 * (`createTypeahead`), Enter or Space picks it as a click on it would,
 * and a screen reader hears how many places the view holds when it
 * settles on new ones while focus is among them (`announce`); a Shift
 * drag with the mouse over the canvas draws a rectangle that picks every
 * place it touches (`createLasso`); a loaded design's stand-in is its
 * handle: dragged, or nudged with Alt and the arrows (a metre; with
 * Shift ten), it moves the design over the ground (`createMove`); in
 * Modell, + and − zoom about the place in focus, which stays put. The agent
 * bridge reads the places as the list's items and may `select` one.
 * DOM-free: the behaviours bind through the slots.
 */
import {
  announce,
  createLasso,
  createMove,
  createRovingFocus,
  createTypeahead,
  definePrimitive,
  isTypeaheadKey,
  labelOf,
  live,
  spatialMove,
} from "@ui-sdk/core";
import type { LassoDraft, MoveDraft, MovePoint } from "@ui-sdk/core";
import { groundNudge, groundShift, standInsSaid } from "@/lib/city/stand-ins";
import { isLassoPress } from "./lasso-press";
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
  /** the places a rectangle drawn over the canvas holds, what was picked
   *  before among them: the selection they become */
  onPickMany?: (points: StandInPoint[]) => void;
  /** the design's handle moved: by so much easting and northing (m) */
  onMoveDesign?: (east: number, north: number) => void;
  /** Modell shows the view: + and − zoom it */
  modell?: boolean;
  /** a zoom key in Modell, about the place in focus */
  onZoom?: (point: StandInPoint, zoomIn: boolean) => void;
}

interface StandInsState {
  items: { value: string; label: string }[];
  points: StandInPoint[];
  moving: boolean;
  picked: string[];
  focused: string | null;
  /** the rectangle being drawn over the canvas */
  lasso: LassoDraft | null;
  /** every handle where it rests: the scene moves the design, not this */
  rest: Record<string, MovePoint>;
  /** the design's handle as a pointer drags it (CSS px) */
  move: MoveDraft | null;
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

/** What a lasso picks: a walk's stop is a view, a design no thing of
 *  the city, a pick picked already. */
const LASSOED: ReadonlySet<StandInPoint["kind"]> = new Set([
  "answer",
  "landmark",
]);

/** The keys that zoom Modell from the list: in (true) or out. */
const ZOOM_KEYS: Readonly<Record<string, boolean>> = {
  "+": true,
  "=": true,
  "-": false,
  "−": false,
};

/** A stand-in's place on the canvas and the drag's offset, as CSS. */
function placeStyle(state: StandInsState, key: string): string | undefined {
  const point = state.points.find((p) => p.key === key);
  if (!point) {
    return undefined;
  }
  const drag = state.move?.keys.includes(key) ? state.move : null;
  return `left:${point.u * 100}%;top:${point.v * 100}%;--move-x:${drag?.dx ?? 0}px;--move-y:${drag?.dy ?? 0}px`;
}

export const standIns = definePrimitive({
  name: "stand-ins",
  options: {
    points: "value",
    moving: "boolean",
    picked: "list",
    onSelect: "callback",
    onPickMany: "callback",
    onMoveDesign: "callback",
    modell: "boolean",
    onZoom: "callback",
  },
  state: (options: StandInsOptions): StandInsState => ({
    ...fromPoints(options.points),
    moving: options.moving ?? false,
    picked: options.picked ?? [],
    focused: null,
    lasso: null,
    rest: {},
    move: null,
  }),
  live: ["lasso", "move"],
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
    let before = context.store.get().points;
    // a view that settles on other places while the visitor is among them
    context.onOptions((options) => {
      const points = options.points ?? [];
      const root = context.element("root");
      const inside = root?.contains(root.ownerDocument.activeElement) === true;
      if (!options.moving && points.length !== before.length && inside) {
        announce(standInsSaid(points.length));
      }
      if (inside && !options.moving) {
        keepFocus(root, before, points);
      }
      before = points;
    });
    /** The place in focus went (a landmark picked stands in as its pick,
     *  a view settled elsewhere): focus the nearest one on the canvas
     *  instead of letting it fall to the page. */
    const keepFocus = (
      root: HTMLElement,
      was: readonly StandInPoint[],
      now: readonly StandInPoint[]
    ) => {
      const key = (root.ownerDocument.activeElement as HTMLElement | null)
        ?.dataset.value;
      const gone = was.find((p) => p.key === key);
      if (!gone || now.some((p) => p.key === key) || now.length === 0) {
        return;
      }
      const far = (p: StandInPoint) => Math.hypot(p.u - gone.u, p.v - gone.v);
      let nearest = now[0];
      for (const p of now) {
        if (far(p) < far(nearest)) {
          nearest = p;
        }
      }
      // once the page has drawn the new list
      root.ownerDocument.defaultView?.requestAnimationFrame(() => {
        const el = roving.items().find((i) => i.key === nearest.key)?.el;
        el?.focus();
      });
    };
    /** A place by its key or its name (the bridge passes either). */
    const find = (which: string): StandInPoint | undefined => {
      const { points } = context.store.get();
      const name = which.toLocaleLowerCase("de");
      return (
        points.find((p) => p.key === which) ??
        points.find((p) => p.label.toLocaleLowerCase("de") === name)
      );
    };
    const kindOf = (key: string) =>
      context.store.get().points.find((p) => p.key === key)?.kind;
    let added = 0;
    const lasso = createLasso(context, {
      slot: "place",
      draft: "lasso",
      selected: () => context.store.get().picked,
      // a walk's stop is a view, not a thing to pick
      selectable: (key) => LASSOED.has(kindOf(key) ?? "stop"),
      // what the rectangle adds: the picks in it are picked already
      set: (keys) => {
        const { points, picked } = context.store.get();
        const chosen = points.filter(
          (p) => keys.includes(p.key) && !picked.includes(p.key)
        );
        added = chosen.length;
        context.options().onPickMany?.(chosen);
        return added > 0;
      },
      message: () =>
        added === 1 ? "1 Ort dazu ausgewählt" : `${added} Orte dazu ausgewählt`,
    });
    let moved = 0;
    const move = createMove(context, {
      key: "rest",
      draft: "move",
      // a drag moves by CSS px, an arrow by metres (`step` both ways)
      set: (value, { reason }) => {
        const point = context.store
          .get()
          .points.find((p) => p.kind === "design");
        const at = value[point?.key ?? ""];
        const height = context.element("root")?.clientHeight ?? 0;
        const byKey = reason === "move-key";
        if (!(point?.ground && at && (byKey || height > 0))) {
          return false;
        }
        const [east, north] = byKey
          ? groundNudge(point.ground, at.x, at.y, Math.hypot(at.x, at.y))
          : groundShift(point.ground, at.x / height, at.y / height);
        moved = Math.hypot(east, north);
        context.options().onMoveDesign?.(east, north);
        return moved > 0;
      },
      disabled: (key) =>
        context.store.get().points.find((p) => p.key === key)?.kind !==
        "design",
      label: (key) =>
        context.store.get().points.find((p) => p.key === key)?.label,
      message: ({ label }) =>
        `${label} um ${moved.toLocaleString("de", { maximumFractionDigits: 1 })} m verschoben`,
    });
    return {
      roving,
      lasso,
      move,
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
        if (move.keydown(event, key)) {
          return;
        }
        const zoom = ZOOM_KEYS[event.key];
        const options = context.options();
        if (zoom !== undefined && options.modell) {
          const point = find(key);
          event.preventDefault();
          if (point) {
            options.onZoom?.(point, zoom);
          }
          return;
        }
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
      // the canvas under the list takes the press (the list takes no
      // pointer): a Shift drag on it draws the rectangle over the list —
      // never one that starts on a HUD part beside it
      bind: (el, part) => {
        const canvas = el.parentElement ?? el;
        const down = (event: PointerEvent) => {
          const target = event.target as Element | null;
          if (target?.localName === "canvas" && isLassoPress(event)) {
            part.api.lasso.pointerdown(event, el);
          }
        };
        canvas.addEventListener("pointerdown", down);
        return () => canvas.removeEventListener("pointerdown", down);
      },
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
        "data-kind": state.points.find((p) => p.key === part.key)?.kind,
        "data-value": part.key,
        tabindex: part.api.roving.tabIndex(state, part),
      }),
      press: ({ api, key }) => {
        api.select(key);
      },
      on: {
        // only the design's handle takes the pointer (stand-ins.tsx); its
        // press is no lasso's on the canvas below
        pointerdown: (event, { api, el, key }) => {
          if (el) {
            event.stopPropagation();
            api.move.pointerdown(event, key, el);
          }
        },
      },
      // where it stands, as the drag holds it: kept here, not by a render
      live: live((state, { key, api }) => ({
        "data-lassoed":
          api.lasso.touches(state, key) && !state.picked.includes(key)
            ? ""
            : undefined,
        "data-dragging": api.move.dragging(state, key) ? "" : undefined,
        style: placeStyle(state, key),
      })),
      bind: (el, part) => part.api.roving.bind(el, part),
    }),
    /** the rectangle a Shift drag draws over the canvas */
    lasso: slot({
      attrs: () => ({ "aria-hidden": "true" }),
      live: live((state, { api }) => ({ style: api.lasso.style(state) })),
    }),
  }),
  agent: { actions: ["select"] },
});
