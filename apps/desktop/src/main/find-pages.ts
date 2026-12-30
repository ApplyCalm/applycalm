// The web search for pages with jobs (ARCHITECTURE §3.3, §6.6): what its turn is told and what its
// answer becomes. A page counts only when a search of that turn listed its exact address, so the
// person never opens one the agent made up.
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { keptOff } from "@applycalm/browser-engine/guard/managed";
import { isPrivatePage } from "@applycalm/browser-engine/private-page";
import { type FoundPage, PAGES_MAX } from "@applycalm/core/look-pages";
import { CliFailure } from "@applycalm/harness-bridge/cli/provider";
import type { Harness } from "@applycalm/harness-bridge/harness";
import { AcpFailure } from "@applycalm/harness-bridge/opencode/harness";
import { PiFailure } from "@applycalm/harness-bridge/pi/harness";
import { pagesTurn } from "@applycalm/harness-bridge/tools/find-pages-task";
import { Effect, Option, Schema } from "effect";
import type { LookProblem } from "../shared/find-jobs.ts";
import { SENT_MAX } from "../shared/sent-job.ts";
import { type AgentTurnOptions, agentTurn } from "./cv-import-flow.ts";
import { turnEnd, type Unfound } from "./cv-import-run.ts";
import type { TurnHow } from "./find-turns.ts";
import { searchAddress } from "./job-search.ts";

/** The most of a title or a line the page shows. */
const LINE_MAX = 200;

/** The most of an answer that is read. Six pages take far less. */
const ANSWER_MAX = 20_000;

const Entry = Schema.fromJsonString(
  Schema.Struct({
    address: Schema.String,
    title: Schema.optionalKey(Schema.Unknown),
    why: Schema.optionalKey(Schema.Unknown),
  }),
);
const parsed = Schema.decodeUnknownOption(Entry);

/** Where the object that opens at `start` closes, by its brackets outside of its texts. */
function endOf(text: string, start: number): number | undefined {
  let [depth, quoted] = [0, false];
  for (let at = start; at < text.length; at += 1) {
    const sign = text[at];
    if (sign === "\\" && quoted) at += 1;
    else if (sign === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (sign === "{") depth += 1;
    else if (sign === "}") {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return undefined;
}

/**
 * The entries of the list in `answer`, each read alone. An agent may put words, links or a fence
 * around its list, or slip in one entry, and the others stand all the same.
 */
function entriesIn(answer: string) {
  const text = answer.slice(0, ANSWER_MAX);
  const entries: (typeof Entry.Type)[] = [];
  let at = text.indexOf("{");
  while (at >= 0) {
    const end = endOf(text, at);
    const entry = end === undefined ? Option.none() : parsed(text.slice(at, end));
    if (Option.isSome(entry)) entries.push(entry.value);
    at = text.indexOf("{", Option.isSome(entry) && end !== undefined ? end : at + 1);
  }
  return entries;
}

const oneLine = (words: unknown): string =>
  typeof words === "string" ? words.replaceAll(/\s+/gu, " ").trim().slice(0, LINE_MAX) : "";

/** What a search came to: its pages, or why it has none. */
export type Searched =
  | { readonly pages: readonly FoundPage[] }
  | { readonly none: Extract<LookProblem, "noPages" | "noResults" | "noSearch" | "searchKey"> };

/**
 * The pages a turn named with its last words `answer`. Each is one that a search of the turn
 * `listed` exactly, that the tab may open and whose list may be read, also by the organisation's file.
 */
export function answeredPages(answer: string | undefined, listed: readonly string[]): Searched {
  if (listed.length === 0) return { none: "noResults" };
  const pages = new Map<string, FoundPage>();
  for (const { address, title, why } of entriesIn(answer ?? "")) {
    const opens = address.length <= SENT_MAX ? searchAddress(address) : undefined;
    if (opens === undefined || !listed.includes(address)) continue;
    if (isPrivatePage(opens.href) || keptOff(opens.href)) continue;
    if (pages.has(opens.href)) continue;
    pages.set(opens.href, {
      address: opens.href,
      title: oneLine(title) || opens.host,
      why: oneLine(why),
    });
  }
  return pages.size === 0
    ? { none: "noPages" }
    : { pages: [...pages.values()].slice(0, PAGES_MAX) };
}

/** Why an agent can't search at all, if that is what `failure` says. */
function cannotSearch(failure: unknown): Searched | undefined {
  if (failure instanceof AcpFailure && failure.step === "tinyfish") return { none: "searchKey" };
  const linkOnly = failure instanceof PiFailure || failure instanceof CliFailure;
  return linkOnly && failure.step === "link" ? { none: "noSearch" } : undefined;
}

type Found = { readonly kind: "found"; readonly found: Searched };

async function searched(
  harness: Harness<unknown>,
  words: ReturnType<typeof pagesTurn>,
  runs: string,
  stop: AbortSignal,
): Promise<Found | Unfound> {
  if (stop.aborted) return { kind: "cancelled" };
  const cwd = await mkdtemp(join(runs, "pages-"));
  const listed: string[] = [];
  const heard: { answer?: string; failure?: unknown } = {};
  try {
    const turn = harness.runSearch({
      ...words,
      cwd,
      said: (said) => {
        heard.answer = said;
        return Promise.resolve();
      },
      found: (addresses) => {
        listed.push(...addresses);
        return Promise.resolve();
      },
    });
    const kept = Effect.tapError(turn, (failure) =>
      Effect.sync(() => {
        heard.failure = failure;
      }),
    );
    const ended = await turnEnd(kept, stop, () => {
      const none = cannotSearch(heard.failure);
      return none && { found: none };
    });
    // Only a turn that ran to its end gave its last words.
    if (ended.kind !== "nothing") return ended;
    return { kind: "found", found: answeredPages(heard.answer, listed) };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/** Searches the web for pages with what the person looks for. */
export function searchingTurn(
  options: AgentTurnOptions,
  wishes: readonly string[],
  { stop, ...agreed }: TurnHow,
) {
  const words = pagesTurn({ wishes, language: options.settings().language });
  return agentTurn(
    options,
    options.agentOf(undefined),
    (harness) => searched(harness, words, options.runs, stop),
    agreed,
  );
}
