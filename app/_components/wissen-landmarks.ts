/**
 * The city's landmarks as the key-free read route answers them
 * (`GET /api/wissen?was=wahrzeichen`, ADR 0064): each with its height,
 * its ground and its footprint's reach where the twin knows them. Asked
 * once a page and site, shared by the palette and the stand-ins; a
 * failed read is asked again next time.
 */
import type { WissenPlace } from "@/lib/city/wissen-read";

const placesOf = new Map<string, Promise<WissenPlace[]>>();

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
        return (await r.json()) as WissenPlace[];
      })
      .catch(() => {
        placesOf.delete(site);
        return [];
      });
    placesOf.set(site, pending);
  }
  return await pending;
}
