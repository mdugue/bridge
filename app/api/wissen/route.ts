/**
 * GET /api/wissen?site=…&was=wahrzeichen|suche|fakten — the Stadtwissen
 * without a model or a key (ADR 0064, lib/city/wissen-read.ts): the
 * palette's places and a browser agent's lookups. Nothing of the request
 * is kept or logged.
 */
import { wissenRead } from "@/lib/city/wissen-read";
import { siteById } from "@/sites";
import { siteKnowledge } from "../frag/knowledge";

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const site = siteById(params.get("site") ?? "");
  const knowledge = site ? await siteKnowledge(site.id) : null;
  if (!knowledge) {
    return Response.json({ fehler: "unbekannte Stadt" }, { status: 404 });
  }
  const { status, body } = wissenRead(knowledge, params);
  return Response.json(body, {
    status,
    // the Stadtwissen changes with a deployment only
    headers:
      status === 200
        ? { "cache-control": "public, max-age=3600, s-maxage=86400" }
        : {},
  });
}
