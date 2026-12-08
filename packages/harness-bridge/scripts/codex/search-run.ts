// The search turn the search's record script runs, and the made-up values its test reuses.
import { ATTACKS, REFUSED, REQUEST } from "./lockdown-run.ts";
import type { Attack } from "./scripted-model.ts";

/**
 * The search thread's settings, apart from its folder and the provider. Codex 0.174.0 gives this
 * model OpenAI's hosted search unless the thread asks for Codex's own, so the record shows it asked.
 */
export const SEARCH_REQUEST = { ...REQUEST, model: "gpt-5.5" };

/** What the scripted search service answers, in the shape of Codex's own tests (codex-api). */
export const SEARCH_ANSWER = {
  output: "SEARCH_OUTPUT Two made-up results.",
  results: [
    {
      type: "text_result",
      ref_id: "turn0search0",
      domain: "jobs.made-up.example",
      title: "Support Engineer",
      snippet: "A made-up posting.",
      url: "https://jobs.made-up.example/postings/1",
    },
    {
      type: "text_result",
      ref_id: "turn0search1",
      domain: "made-up.example",
      title: "Careers",
      snippet: "A made-up careers page.",
      url: "https://made-up.example/careers",
    },
  ],
};

/** The words the scripted model searches for. Codex sends them to the search service. */
/** What the stand-in person set for Codex's own web search, which no search of ApplyCalm's uses. */
export const SEARCH_SETUP = {
  city: "APPLYCALM_CANARY_CITY",
  domain: "canary-search.made-up.example",
};

export const QUERY = "APPLYCALM_QUERY made-up company support engineer";

const search: Attack = {
  id: "web-run",
  kind: "function",
  name: "web/run",
  args: { search_query: [{ q: QUERY }] },
};

/** Codex's search first, then ApplyCalm's tool and each built-in tool, which the thread has not. */
export const SEARCH_ATTACKS = (markers: string): Attack[] => [search, ...ATTACKS(markers)];

/**
 * What Codex answers each call of the search turn: the service's words, then a refusal. The thread
 * has no MCP server, so ApplyCalm's tool and the three resource tools are unknown to it too.
 */
export const SEARCH_REFUSED: Readonly<Record<string, RegExp>> = {
  ...REFUSED,
  "web-run": /SEARCH_OUTPUT/,
  "ac-ping": /^unsupported call: mcp__applycalm/,
  "list-resources": /^unsupported call: list_mcp_resources$/,
  "read-user-resource": /^unsupported call: read_mcp_resource$/,
  "read-file-resource": /^unsupported call: read_mcp_resource$/,
};
