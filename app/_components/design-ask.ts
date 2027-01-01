/**
 * *Frag die Stadt*'s `miss_entwurf` on the browser's side (ADR 0054, 0056):
 * the loaded design, or each of its variants in turn, measured in the scene
 * (design-study.ts) and worded for the model (lib/city/design-answer.ts).
 * What leaves the device is this answer, as the tool's result; the file,
 * its name and its geometry stay. Loaded with the first such question.
 */
import {
  askedMoment,
  designAnswer,
  VARIANTS_MOST,
} from "@/lib/city/design-answer";
import type { MeasuredDesign } from "@/lib/city/design-answer";
import type { AskTarget } from "@/lib/city/ask-view";
import type { DesignAsk } from "@/lib/city/design-figures";
import type { DesignToolInput } from "@/lib/city/ask-tools";
import type { SightLine, SightPlace } from "@/lib/city/design-sight";
import { variantMark } from "@/lib/city/design-variants";
import type { DesignStatus } from "./design-layer";
import {
  eachVariant,
  holdVariants,
  sayFailed,
  variantAt,
  variantsState,
} from "./design-variants-store";
import type { CityWalkHandle } from "./scene-client";

/** What the measuring needs of the page. */
export interface DesignAskHost {
  /** the scene's design calls */
  scene: Pick<CityWalkHandle, "design">;
  /** the scene's date, for the year a day is asked in ("2027") */
  year: number;
  /** the landmarks the sight lines go to */
  places: () => Promise<SightPlace[]>;
  /** brings the camera to the design where it is too far off for the
   *  buildings round it to be loaded, and waits for it to stand */
  goTo: (place: AskTarget) => Promise<void>;
  signal?: AbortSignal;
}

/** What a failed measuring says to the model. Not the scene's own words:
 *  a file reader's name files of the visitor's, and those stay here; the
 *  panel shows them. */
const FAILED =
  "Die Messung ist nicht gelungen: Der Entwurf wurde dabei verändert, oder eine Variante ließ sich nicht laden; dann nennt das Bedienfeld unter „Eigener Entwurf“ den Grund. Sag das so.";
const BUSY =
  "Im Bedienfeld wird gerade eine Variante geladen oder verglichen. Gleich noch einmal fragen.";

const refusal = (hinweis: string) => ({ ok: false, hinweis });

/** Where a design stands, as a flight frames it. */
function placeOf({ placement, size }: DesignStatus): AskTarget {
  const [w, d, h] = size;
  return {
    x: placement.east,
    y: placement.north,
    z: placement.base,
    h,
    r: Math.hypot(w, d) / 2,
  };
}

/** One design as it stands, or each variant in turn. */
type Each = <T>(
  visit: (mark: string | null, shown: boolean) => Promise<T>
) => Promise<T[]>;

function eachDesign(
  { design }: DesignAskHost["scene"],
  several: boolean,
  name: string
): Each {
  return async (visit) => {
    if (several) {
      return await eachVariant(
        design,
        async (k, shown) => await visit(variantMark(k), shown),
        VARIANTS_MOST
      );
    }
    const at = variantAt(variantsState().list, name);
    return [await visit(at === -1 ? null : variantMark(at), true)];
  };
}

/** What was asked of each design, in the order the figures need: the
 *  sight lines from where the visitor stands, while the city round them is
 *  the one that is loaded; only then to the design. */
async function measured(
  ask: DesignToolInput,
  sun: DesignAsk["sun"],
  host: DesignAskHost,
  place: AskTarget,
  each: Each
): Promise<MeasuredDesign[]> {
  const { design } = host.scene;
  const wants = new Set(ask.was);
  let sights: SightLine[][] | null = null;
  if (wants.has("sichtachsen")) {
    const places = await host.places();
    const eye = await design.standpoint();
    sights = await each(async () => {
      host.signal?.throwIfAborted();
      return await design.sightLines(places, eye);
    });
  }
  if (wants.has("masse") || wants.has("schatten")) {
    await host.goTo(place);
  }
  const designs = await each(async (mark, shown) => {
    host.signal?.throwIfAborted();
    const figures = await design.measure({ sun, to: ask.abstand_zu ?? null });
    if (!figures) {
      throw new Error("Es ist kein Entwurf geladen.");
    }
    return { mark, shown, figures };
  });
  return designs.map((d, i) => ({ ...d, sight: sights?.[i] ?? null }));
}

async function answered(
  ask: DesignToolInput,
  host: DesignAskHost
): Promise<Record<string, unknown>> {
  host.signal?.throwIfAborted();
  const { design } = host.scene;
  const moment = askedMoment(ask, host.year);
  if (!moment) {
    return refusal("Diesen Tag oder diese Uhrzeit gibt es nicht.");
  }
  const status = await design.status();
  if (!status) {
    return refusal("Es ist kein Entwurf geladen.");
  }
  const count = variantsState().list.length;
  const several = ask.varianten === true && count > 1;
  const shaded = ask.was.includes("schatten");
  const work = async () =>
    await measured(
      ask,
      shaded ? moment : null,
      host,
      placeOf(status),
      eachDesign(host.scene, several, status.name)
    );
  // (with variants about, no switch comes between)
  const designs = count > 1 ? await holdVariants(work) : await work();
  return designs
    ? designAnswer(designs, {
        sizes: ask.was.includes("masse"),
        shadow: shaded ? moment : null,
        to: ask.abstand_zu?.name ?? null,
        left: several ? Math.max(0, count - VARIANTS_MOST) : 0,
      })
    : refusal(BUSY);
}

/** the questions so far: one is measured at a time */
let before: Promise<unknown> = Promise.resolve();

/** `miss_entwurf`'s result. A turn may ask twice at once: the second waits
 *  for the first, since the variants share one place in the city. */
export async function askDesign(
  ask: DesignToolInput,
  host: DesignAskHost
): Promise<Record<string, unknown>> {
  const { signal } = host;
  // a stopped question leaves the scene no work, and the next one no wait
  const stop = () => {
    void host.scene.design.stopMeasuring().catch(() => null);
  };
  const turn = before.then(async () => {
    signal?.addEventListener("abort", stop, { once: true });
    try {
      return await answered(ask, host);
    } catch (error) {
      signal?.throwIfAborted();
      sayFailed(error);
      return refusal(FAILED);
    } finally {
      signal?.removeEventListener("abort", stop);
    }
  });
  before = turn.catch(() => null);
  return await turn;
}
