/**
 * The *Entwurf*'s sight lines (lib/city/design-sight.ts) cast in the
 * scene: from an eye to the site's landmarks, past the loaded building
 * tiles that have a BVH (the ones near the camera; none is built for
 * this: `nearestCityHit` without `build`), the ground, and the loaded
 * designs' meshes — the one in the city, and the kept ones where they
 * would stand. Asked once (`lines`) or worked off in portions as the
 * visitor moves (`study`, design-sight-watch.ts); nothing is kept between
 * asks (ADR 0047, 0054).
 */
import type { Mesh } from "three/webgpu";
import { Raycaster, Vector3 } from "three/webgpu";
import {
  sightLines,
  sightStudies,
  sightTargets,
} from "@/lib/city/design-sight";
import type {
  SightBlocker,
  SightLine,
  SightPlace,
} from "@/lib/city/design-sight";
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
  /** the loaded designs: the one in the city first */
  designs: () => { name: string; mesh: Mesh }[];
}

export interface DesignSight {
  /** from `eye` to `places` (the page's, each with the ground the twin
   *  knows under it), past the design in the city, in one go */
  lines: (places: readonly SightPlace[], eye: SitePoint) => SightLine[];
  /** the same past every loaded design, as work that can rest; null
   *  without a design */
  study: (
    places: readonly SightPlace[],
    eye: SitePoint
  ) => { names: string[]; run: ReturnType<typeof sightStudies> } | null;
}

/** The scene's rays for the sight lines. */
export function createDesignSight(deps: DesignSightDeps): DesignSight {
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
  const past =
    (meshes: Mesh[]): SightBlocker =>
    (a, b) => {
      aim(a, b);
      return raycaster.intersectObjects(meshes, false).length > 0;
    };
  /** past the tiles loaded now */
  const city = (): SightBlocker => {
    const cities = [...deps.cities()];
    return (a, b) => {
      aim(a, b);
      return nearestCityHit(raycaster, cities, false) !== null;
    };
  };
  const ground: SightBlocker = (a, b) => {
    const length = aim(a, b);
    const hit = deps.groundAlong(
      raycaster.ray.origin,
      raycaster.ray.direction,
      length
    );
    // (a ray that grazes the ground at its end has reached its foot)
    return hit !== null && hit < length - 1;
  };
  return {
    lines: (places, eye) =>
      sightLines(eye, sightTargets(places, deps.heightAt), {
        city: city(),
        ground,
        design: past(
          deps
            .designs()
            .slice(0, 1)
            .map((d) => d.mesh)
        ),
      }),
    study: (places, eye) => {
      const designs = deps.designs();
      return designs.length === 0
        ? null
        : {
            names: designs.map((d) => d.name),
            run: sightStudies(eye, sightTargets(places, deps.heightAt), {
              city: city(),
              ground,
              designs: designs.map((d) => past([d.mesh])),
            }),
          };
    },
  };
}
