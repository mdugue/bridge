/**
 * A view of a whole design (ADR 0054): from the air, across its longer
 * side, the way a bridge or a row of houses is looked at; in an upright
 * picture (a phone's) nearly along it, where it has room. No THREE, no DOM.
 */
import type { DesignPlacement } from "./design-placement";
import { clamp } from "./math";
import { overlook } from "./site";
import type { Viewpoint } from "./site";

const PITCH = -26;
const FOV = 60;
/** Within which heights over the ground the view stands (m). */
const HEIGHTS: readonly [number, number] = [35, 260];
/** How far an upright picture turns from straight across to along the
 *  design, whose length its height then holds. */
const ALONG = 75;
/** What stays free around the design, times its extent. */
const ROOM = 1.15;

const RAD = Math.PI / 180;

/** How far from its middle a design `extent` m long, seen turned by `turn`
 *  from straight across, is whole in a picture of `aspect`. */
function wholeFrom(extent: number, turn: number, aspect: number): number {
  const tall = Math.tan((FOV / 2) * RAD);
  const beside = (extent / 2) * Math.cos(turn * RAD);
  const ahead = (extent / 2) * Math.sin(turn * RAD);
  return (
    ahead * Math.cos(PITCH * RAD) +
    ROOM *
      Math.max(
        beside / (tall * aspect),
        (ahead * Math.sin(-PITCH * RAD)) / tall
      )
  );
}

/** `size`: width, depth, height (m); `from`: the way one looks now, to
 *  come from the nearer side, and the picture's width by its height. */
export function designOverlook(
  placement: DesignPlacement,
  [width, depth]: readonly [number, number, number],
  from: { aspect: number; headingDeg: number },
  title: string
): Viewpoint {
  const turn = from.aspect < 1 ? ALONG : 0;
  const across = placement.rotation + (width >= depth ? 0 : 90);
  const off = (((across - from.headingDeg) % 360) + 360) % 360;
  const heading = across + turn + (off > 90 && off < 270 ? 180 : 0);
  const away = wholeFrom(Math.hypot(width, depth), turn, from.aspect);
  return overlook(
    { x: placement.east, y: placement.north },
    {
      altitude: clamp(away * Math.sin(-PITCH * RAD), ...HEIGHTS),
      description: title,
      fov: FOV,
      headingDeg: ((heading % 360) + 360) % 360,
      id: "design",
      label: title,
      pitchDeg: PITCH,
    }
  );
}
