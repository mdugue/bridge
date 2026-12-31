/**
 * What a hover may outline (hover-mark.ts): the building a click at that
 * point would ask about. Nothing where the ground, or a lamp or monument
 * the click would mean, stands before it; nor a building that fills the
 * view, whose outline would run round the screen.
 */
import { Raycaster, Vector3 } from "three/webgpu";
import type {
  Camera,
  OrthographicCamera,
  PerspectiveCamera,
} from "three/webgpu";
import type { Inquiry } from "@/lib/city/inquiry";
import { isPorous } from "@/lib/city/inquiry";
import { nearestCityHit } from "./city-layer";
import type { CityLayer } from "./city-layer";
import type { CrosshairFocus } from "./crosshair-focus";
import type { HoverHit } from "./hover-mark";
import type { InquiryProbe, OutlineSubject } from "./inquiry-probe";
import type { OutlineSelection } from "./selection-outline";
import { setPickRay } from "./view-ray";

/** The most of the view's height a hovered building may take. */
const FILLS_AT = 0.9;

export interface HoverPickDeps {
  /** the camera the frame is drawn with */
  camera: () => Camera;
  cities: () => readonly CityLayer[];
  groundAlong: (ray: Raycaster, far: number) => number | null;
  /** the building an object belongs to (inquiry-probe.ts) */
  buildingOf: InquiryProbe["buildingOf"];
  /** the nearest other thing on a ray (crosshair-focus.ts) */
  thingBefore: CrosshairFocus["thingBefore"];
  /** a subject's triangles */
  shapeOf: (subject: OutlineSubject) => OutlineSelection | null;
  outline: (shape: OutlineSelection) => void;
}

/** How much of the view's height the triangles' height or breadth takes. */
function shareOfView(positions: Float32Array, camera: Camera): number {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const p = new Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    p.fromArray(positions, i);
    min.min(p);
    max.max(p);
  }
  const size = min.distanceTo(max);
  const view = camera as OrthographicCamera | PerspectiveCamera;
  if ("isOrthographicCamera" in view) {
    return size / ((view.top - view.bottom) / view.zoom);
  }
  // the distance to the box, not to its middle: 0 inside it
  const near = p.copy(view.position).clamp(min, max).distanceTo(view.position);
  const half = Math.tan((view.getEffectiveFOV() * Math.PI) / 360);
  return near > 0 ? size / (2 * half * (near + size / 2)) : Infinity;
}

export function createHoverPick(
  deps: HoverPickDeps
): (at: { x: number; y: number }) => HoverHit | null {
  const ray = new Raycaster();
  ray.firstHitOnly = true;
  return (at) => {
    const camera = deps.camera();
    const reach = setPickRay(ray, at, camera);
    ray.far = deps.groundAlong(ray, reach) ?? reach;
    const found = nearestCityHit(ray, deps.cities(), false);
    const ids = found?.layer.mesh.geometry.getAttribute("featureId");
    if (!(found?.hit.face && ids)) {
      return null;
    }
    const thing = deps.thingBefore(ray, found.hit.distance);
    // (a crown is a stand-in: the click means the house behind it)
    // reason: the focus's sets carry the probe's inquiries under a wider type
    if (thing && !isPorous(thing.target as Inquiry)) {
      return null;
    }
    const { key, subject } = deps.buildingOf(
      found.layer,
      ids.getX(found.hit.face.a)
    );
    return {
      key,
      outline: () => {
        const shape = deps.shapeOf(subject());
        if (
          shape &&
          "positions" in shape &&
          shareOfView(shape.positions, camera) < FILLS_AT
        ) {
          deps.outline(shape);
        }
      },
    };
  };
}
