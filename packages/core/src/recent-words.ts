// The latest messages between the person and the agent, as a handover brief holds them.
import { Effect } from "effect";
import { agentWords, type RunWords } from "./message-clear.ts";
import { tellable } from "./messages.ts";
import type { StoredRun } from "./runs.ts";

const MAX_RECENT_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 500;

const clip = (text: string): string => {
  const chars = Array.from(text);
  return chars.length > MAX_MESSAGE_CHARS
    ? `${chars.slice(0, MAX_MESSAGE_CHARS - 1).join("")}…`
    : text;
};

const isYes = (event: StoredRun["events"][number]): boolean =>
  event.kind === "siteAnswer" && event.confirmed;

/**
 * The runs up to the person's first yes to a site. From there on an agent may have the CV and the
 * saved answers, and no run keeps whether it did.
 */
function beforeAnySite(runs: RunWords): RunWords {
  const at = runs.findIndex(({ events }) => events.some(isYes));
  const asked = runs[at];
  if (asked === undefined) return runs;
  const events = asked.events.slice(0, asked.events.findIndex(isYes));
  return [...runs.slice(0, at), { id: asked.id, events }];
}

/**
 * The latest words about `application`, the first first. While it is not `ready` for a CV, the
 * agent's are those from before any site was confirmed.
 */
export const recentWords = (application: number, ready: boolean) =>
  Effect.gen(function* () {
    const user = (yield* tellable(application)).map(({ sentAt, text, by }) => ({
      at: sentAt,
      who: by === undefined ? ("user" as const) : ("otherAgent" as const),
      text: clip(text),
    }));
    const agent = (yield* agentWords(application, ready ? undefined : beforeAnySite)).map(
      ({ at, text }) => ({ at, who: "agent" as const, text: clip(text) }),
    );
    return [...user, ...agent]
      .toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(-MAX_RECENT_MESSAGES)
      .map(({ who, text }) => ({ who, text }));
  });
