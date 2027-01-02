/**
 * A view of a whole design (ADR 0054): from the air, across its longer
 * side, the way a bridge or a row of houses is looked at; in an upright
 * picture (a phone's) nearly along it, where it has room. No THREE, no DOM.
 */
import type { DesignPlacement } from "./design-placement";
import { clamp } from "./math";
import { headingDelta, wrapDeg } from "./model-view";
import { DEG2RAD } from "./pose";
import { overlook } from "./site";
import type { ViewpointGeometry } from "./site";

const PITCH = -26;
const FOV = 60;
/** Within which heights over the ground the view stands (m). */
const HEIGHTS: readonly [number, number] = [35, 260];
/** How far an upright picture turns from straight across to along the
 *  design, whose length its height then holds. */
const ALONG = 75;
/** What stays free around the design, times its extent. */
const ROOM = 1.15;

/** How far from its middle a design `extent` m long and `height` m high,
 *  seen turned by `turn` from straight across, is whole in a picture of
 *  `aspect`. */
function wholeFrom(
  extent: number,
  height: number,
  turn: number,
  aspect: number
): number {
  const tall = Math.tan((FOV / 2) * DEG2RAD);
  const down = Math.sin(-PITCH * DEG2RAD);
  const level = Math.cos(PITCH * DEG2RAD);
  const beside = (extent / 2) * Math.cos(turn * DEG2RAD);
  const ahead = (extent / 2) * Math.sin(turn * DEG2RAD);
  const up = height / 2;
  return (
    ahead * level +
    up * down +
    ROOM *
      Math.max(beside / (tall * aspect), (ahead * down + up * level) / tall)
  );
}

/** `size`: width, depth, height (m); `from`: the way one looks now, to
 *  come from the nearer side, and the picture's width by its height. */
export function designOverlook(
  placement: DesignPlacement,
  [width, depth, height]: readonly [number, number, number],
  from: { aspect: number; headingDeg: number }
): ViewpointGeometry {
  const turn = from.aspect < 1 ? ALONG : 0;
  const across = placement.rotation + (width >= depth ? 0 : 90);
  const facing = Math.abs(headingDelta(from.headingDeg, across)) <= 90;
  const heading = across + turn + (facing ? 0 : 180);
  const extent = Math.hypot(width, depth);
  const away = wholeFrom(extent, height, turn, from.aspect);
  const up = height / 2;
  // the crosshair on the middle of its height: on the ground, behind it
  const behind = up / Math.tan(-PITCH * DEG2RAD);
  return overlook(
    {
      x: placement.east + Math.sin(heading * DEG2RAD) * behind,
      y: placement.north + Math.cos(heading * DEG2RAD) * behind,
    },
    {
      altitude: clamp(up + away * Math.sin(-PITCH * DEG2RAD), ...HEIGHTS),
      description: "",
      fov: FOV,
      headingDeg: wrapDeg(heading),
      id: "design",
      label: "",
      pitchDeg: PITCH,
    }
  );
}
