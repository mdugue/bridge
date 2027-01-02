/**
 * The look as the scene draws it: the look store's values, its picture
 * style held back until that style is built.
 *
 * A style's programs are made when it is first chosen (post-stack.ts
 * `prepareStyle`); made inside the first frame that drew with them, they
 * held the scene and the page for seconds. So the frames go on in the style
 * that shows, the camera free, while the chosen one is built beside them,
 * and the scene switches in one frame once it is there. Everything else of
 * the look applies at once. The latest choice wins: an older one's build is
 * broken off. A style that could not be built shows all the same, and
 * builds in its frames as before.
 *
 * The scene reads its look here, never from the store: the store names the
 * style that was chosen, this the one that shows.
 */
import type { LookValues } from "@/lib/city/look-controls";
import type { LookState } from "@/lib/city/look-state";
import type { RenderStyle } from "@/lib/city/render-style";
import { createHook } from "./feature-seam";
import type { StyleRun } from "./post-stack";

/** A style being built, for the HUD. */
export interface StyleComing {
  style: RenderStyle;
  /** how much of it is built, 0…1 */
  share: number;
}

export type PrepareStyle = (style: RenderStyle, run: StyleRun) => Promise<void>;

export interface StyleSwitch extends Pick<LookState, "get" | "subscribe"> {
  /** a style was chosen that does not show yet */
  pending: () => boolean;
  /** from now on a chosen style is built before it shows; until then (the
   *  load, under its screen) it shows at once */
  start: (prepare: PrepareStyle) => void;
  dispose: () => void;
}

export function createStyleSwitch(
  asked: Pick<LookState, "get" | "subscribe">,
  onComing: (coming: StyleComing | null) => void
): StyleSwitch {
  const changed = createHook<[LookValues]>();
  let prepare: PrepareStyle | null = null;
  let shown = asked.get().style;
  let coming: { style: RenderStyle; run: AbortController } | null = null;
  const get = (): LookValues => {
    const look = asked.get();
    return look.style === shown ? look : { ...look, style: shown };
  };
  const breakOff = () => {
    if (coming) {
      coming.run.abort();
      coming = null;
      onComing(null);
    }
  };
  const build = async (style: RenderStyle, by: PrepareStyle) => {
    const run = new AbortController();
    const { signal } = run;
    coming = { style, run };
    onComing({ style, share: 0 });
    try {
      await by(style, {
        signal,
        onProgress: (share) => {
          if (!signal.aborted) {
            onComing({ style, share });
          }
        },
      });
    } catch {
      // what is missing builds in the frames that draw it
    }
    if (!signal.aborted) {
      coming = null;
      shown = style;
      onComing(null);
      changed.emit(get());
    }
  };
  const unsubscribe = asked.subscribe(({ style }) => {
    if (style !== coming?.style) {
      breakOff();
      if (prepare && style !== shown) {
        void build(style, prepare);
      } else {
        shown = style;
      }
    }
    // (the store's other values, whatever becomes of the style)
    changed.emit(get());
  });
  return {
    get,
    subscribe: changed.on,
    pending: () => coming !== null,
    start: (by) => {
      prepare = by;
    },
    dispose: () => {
      unsubscribe();
      breakOff();
    },
  };
}
