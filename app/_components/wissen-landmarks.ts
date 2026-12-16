/**
 * The city's landmarks as the key-free read route answers them
 * (`GET /api/wissen?was=wahrzeichen`, ADR 0064): each with its height,
 * its ground and its footprint's reach where the twin knows them. Asked
 * once a page and site, shared by the palette and the stand-ins; a
 * failed read is asked again next time.
 */
import type { WissenPlace } from "@/lib/city/wissen-read";

const placesOf = new Map<string, Promise<WissenPlace[]>>();
/** The answers that came, for a reader that cannot wait. */
const cameOf = new Map<string, WissenPlace[]>();

/** The site's landmarks if they came already, else none (and asked). */
export function wissenLandmarksNow(site: string): WissenPlace[] {
  void wissenLandmarks(site);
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
        return [];
      });
    placesOf.set(site, pending);
  }
  return await pending;
}
