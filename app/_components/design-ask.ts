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
import type { DesignToolInput } from "@/lib/city/ask-tools";
import type { SightPlace } from "@/lib/city/design-sight";
import { variantMark } from "@/lib/city/design-variants";
import type { DesignStatus } from "./design-layer";
import {
  variantAt,
  variantsState,
  visitVariants,
} from "./design-variants-store";
import type { CityWalkHandle } from "./scene-client";
import { errorMessage } from "./scene-protocol";

/** What the measuring needs of the page. */
export interface DesignAskHost {
  /** the scene's design calls, and where it is on the globe */
  scene: Pick<CityWalkHandle, "design" | "latLng">;
  /** the scene's date, for the year a day is asked in ("2027") */
  year: number;
  /** the landmarks the sight lines go to */
  places: () => Promise<SightPlace[]>;
  /** brings the camera to the design where it is too far off for the
   *  buildings round it to be loaded, and waits for it to stand */
  goTo: (place: AskTarget) => Promise<void>;
  signal?: AbortSignal;
}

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

/** The variants there are beyond those one call measures. */
const beyond = (all: boolean) =>
  all ? Math.max(0, variantsState().list.length - VARIANTS_MOST) : 0;

export async function askDesign(
  ask: DesignToolInput,
  host: DesignAskHost
): Promise<Record<string, unknown>> {
  const { design } = host.scene;
  const moment = askedMoment(ask, host.year);
  if (!moment) {
    return refusal("Diesen Tag oder diese Uhrzeit gibt es nicht.");
  }
  const status = await design.status();
  if (!status) {
    return refusal("Es ist kein Entwurf geladen.");
  }
  const several = ask.varianten === true && variantsState().list.length > 1;
  if (variantsState().busy) {
    return refusal(
      "Im Bedienfeld wird gerade eine Variante geladen oder verglichen. Gleich noch einmal fragen."
    );
  }
  const wants = new Set(ask.was);
  const measure = async (
    mark: string | null,
    shown: boolean,
    sights: { places: SightPlace[]; eye: Awaited<Eye> } | null
  ): Promise<MeasuredDesign> => {
    host.signal?.throwIfAborted();
    const figures = await design.measure({
      day: wants.has("schatten") ? moment.day : null,
      to: ask.abstand_zu ?? null,
    });
    if (!figures) {
      throw new Error("Es ist kein Entwurf geladen.");
    }
    return {
      mark,
      shown,
      figures,
      sight: sights ? await design.sightLines(sights.places, sights.eye) : null,
    };
  };
  try {
    // from where the visitor stands, before the camera goes anywhere
    const sights = wants.has("sichtachsen")
      ? { places: await host.places(), eye: await design.standpoint() }
      : null;
    if (wants.has("masse") || wants.has("schatten")) {
      await host.goTo(placeOf(status));
    }
    const { list } = variantsState();
    const at = variantAt(list, status.name);
    const designs = several
      ? await visitVariants(
          design,
          async (k, shown) => await measure(variantMark(k), shown, sights),
          VARIANTS_MOST
        )
      : [await measure(at === -1 ? null : variantMark(at), true, sights)];
    return designAnswer(designs, {
      sizes: wants.has("masse"),
      shadow: wants.has("schatten") ? moment : null,
      to: ask.abstand_zu?.name ?? null,
      latLng: host.scene.latLng,
      left: beyond(several),
    });
  } catch (error) {
    host.signal?.throwIfAborted();
    return refusal(errorMessage(error).message);
  }
}

type Eye = ReturnType<CityWalkHandle["design"]["standpoint"]>;
