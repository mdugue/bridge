/**
 * One answer of Frag die Stadt with the scripted model, for a spec that
 * wants the server's own turn: the request on stdin (`{ body, visitor }`),
 * the event stream on stdout. Run by Bun in a process of its own, since
 * Playwright's loader requires the specs and TanStack AI is ESM only. The
 * city behind it is empty: what is asked is what the browser measures.
 */
import { json } from "node:stream/consumers";
import { fakeAskAdapter } from "@/app/api/frag/adapters";
import { parseAskVisitor } from "@/lib/city/ask-city";
import { knowledgeOf } from "@/lib/city/ask-knowledge";
import { askPromptSite } from "@/lib/city/ask-prompt";
import { answerTurn } from "@/lib/city/ask-run";
import { siteById } from "@/sites";

const { body, visitor } = (await json(process.stdin)) as {
  body: unknown;
  visitor: string | null;
};
const site = siteById("dresden");
if (!site) {
  throw new Error("no such site: dresden");
}
const answer = await answerTurn(
  {
    body,
    key: "sk-ant-api03-0123456789abcdefghij",
    signal: new AbortController().signal,
    visitor: parseAskVisitor(visitor),
  },
  {
    adapterFor: () => fakeAskAdapter(),
    knowledgeFor: async () =>
      await Promise.resolve({
        site: askPromptSite(site),
        knowledge: knowledgeOf(
          {
            epsg: 25_833,
            landmarks: [],
            site: "dresden",
            sources: {},
            tiles: [],
          },
          []
        ),
      }),
    secret: undefined,
    production: false,
    scripted: true,
    now: Date.now,
    deadlineMs: 60_000,
    log: (event) => {
      console.error(JSON.stringify(event));
    },
  }
);
process.stdout.write(await answer.text());
process.exitCode = answer.ok ? 0 : 1;
