/**
 * The city's landmarks as the key-free read route answers them
 * (`GET /api/wissen?was=wahrzeichen`, ADR 0064): each with its height,
 * its ground and its footprint's reach where the twin knows them. Asked
 * once a page and site, shared by the palette and the stand-ins; a
 * failed read is asked again next time.
 */
import type { SightPlace } from "@/lib/city/design-sight";
import type { WissenPlace } from "@/lib/city/wissen-read";

const placesOf = new Map<string, Promise<WissenPlace[]>>();
/** The answers that came, for a reader that cannot wait. */
const cameOf = new Map<string, WissenPlace[]>();

/** When a read last failed, by site: a reader that cannot wait asks
 *  again only after `RETRY_MS`. */
const failedAt = new Map<string, number>();
const RETRY_MS = 60_000;

/** The site's landmarks if they came already, else none (and asked,
 *  unless a read failed a moment ago). */
export function wissenLandmarksNow(site: string): WissenPlace[] {
  const failed = failedAt.get(site);
  if (failed === undefined || Date.now() - failed > RETRY_MS) {
    void wissenLandmarks(site);
  }
  return cameOf.get(site) ?? [];
}

export async function wissenLandmarks(site: string): Promise<WissenPlace[]> {
  let pending = placesOf.get(site);
  if (!pending) {
    pending = fetch(
      `/api/wissen?site=${encodeURIComponent(site)}&was=wahrzeichen`
    )
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(`/api/wissen: ${r.status}`);
        }
        const places = (await r.json()) as WissenPlace[];
        cameOf.set(site, places);
        return places;
      })
      .catch(() => {
        placesOf.delete(site);
        failedAt.set(site, Date.now());
        return [];
      });
    placesOf.set(site, pending);
  }
  return await pending;
}

/**
 * A site's landmarks as the sight lines take them, each with the ground
 * and the footprint's reach the twin knows for it: a landmark on a tile not
 * loaded yet still stands on its ground.
 */
export async function sightPlaces(
  site: string,
  landmarks: readonly {
    id: string;
    name: string;
    x: number;
    y: number;
    h: number;
  }[]
): Promise<SightPlace[]> {
  const places = await wissenLandmarks(site);
  const known = new Map(places.map((p) => [p.id, p]));
  return landmarks.map((l) => {
    const k = known.get(l.id);
    return { name: l.name, x: l.x, y: l.y, h: l.h, z: k?.z, r: k?.r };
  });
}
