/**
 * The *Entwurf*'s sight lines (lib/city/design-sight.ts) cast in the
 * scene: from an eye to the site's landmarks, past the loaded building
 * tiles that have a BVH (the ones near the camera; none is built for
 * this: `nearestCityHit` without `build`), the ground, and the loaded
 * design's mesh. Asked once
 * at the visitor's word, nothing kept between asks (ADR 0047, 0054).
 */
import type { Mesh } from "three/webgpu";
import { Raycaster, Vector3 } from "three/webgpu";
import { sightLines, sightTargets } from "@/lib/city/design-sight";
import type { SightLine, SightPlace } from "@/lib/city/design-sight";
import type { SitePoint } from "@/lib/city/ask-view";
import { epsgToWorld } from "@/lib/city/frames";
import type { RecenterOffset } from "@/lib/city/frames";
import { nearestCityHit } from "./city-layer";
import type { CityLayer } from "./city-layer";

export interface DesignSightDeps {
  offset: RecenterOffset;
  /** the ground's height at EPSG (x, y), null where none is loaded */
  heightAt: (x: number, y: number) => number | null;
  /** every loaded building tile, in view or not */
  cities: () => Iterable<CityLayer>;
  /** distance along a ray (scene frame) to the ground, or null */
  groundAlong: (
    origin: Vector3,
    direction: Vector3,
    far: number
  ) => number | null;
  designMeshes: () => Mesh[];
}

/** The scene's rays for `sightLines`, and the call that casts them: from
 *  `eye` to `places` (the page's, each with the ground the twin knows
 *  under it). */
export function createDesignSight(
  deps: DesignSightDeps
): (places: readonly SightPlace[], eye: SitePoint) => SightLine[] {
  const raycaster = new Raycaster();
  raycaster.firstHitOnly = true;
  const from = new Vector3();
  const to = new Vector3();
  /** aims the raycaster from `a` to `b`; their distance */
  const aim = (a: SitePoint, b: SitePoint): number => {
    const p = epsgToWorld(a.x, a.y, deps.offset);
    const q = epsgToWorld(b.x, b.y, deps.offset);
    from.set(p.x, a.z, p.z);
    to.set(q.x, b.z, q.z);
    const length = from.distanceTo(to);
    raycaster.set(from, to.sub(from).normalize());
    raycaster.far = length;
    return length;
  };
  return (places, eye) => {
    const targets = sightTargets(places, deps.heightAt);
    const cities = [...deps.cities()];
    const meshes = deps.designMeshes();
    return sightLines(eye, targets, {
      city: (a, b) => {
        aim(a, b);
        return nearestCityHit(raycaster, cities, false) !== null;
      },
      ground: (a, b) => {
        const length = aim(a, b);
        const ground = deps.groundAlong(
          raycaster.ray.origin,
          raycaster.ray.direction,
          length
        );
        // (a ray that grazes the ground at its end has reached its foot)
        return ground !== null && ground < length - 1;
      },
      design: (a, b) => {
        aim(a, b);
        return raycaster.intersectObjects(meshes, false).length > 0;
      },
    });
  };
}
