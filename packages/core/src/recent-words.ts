// The latest messages between the person and the agent, as a handover brief holds them.
import { Effect } from "effect";
import { applicationFolder } from "./applications.ts";
import { agentWords } from "./message-clear.ts";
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

/** Whether a run is one that read the job or found its page, each of which keeps a step of it. */
const looked = ({ events }: Pick<StoredRun, "events">): boolean =>
  events.some(({ kind }) => kind === "step");

/**
 * The latest words about `application`, the first first. While it is not `ready` for a CV, the
 * agent's are those of the turns that read the job or found its page. Until the job is kept there
 * are no other turns.
 */
export const recentWords = (application: number, ready: boolean) =>
  Effect.gen(function* () {
    const all = ready || (yield* applicationFolder(application)) === null;
    const user = (yield* tellable(application)).map(({ sentAt, text }) => ({
      at: sentAt,
      who: "user" as const,
      text: clip(text),
    }));
    const agent = (yield* agentWords(application, all ? undefined : looked)).map(
      ({ at, text }) => ({ at, who: "agent" as const, text: clip(text) }),
    );
    return [...user, ...agent]
      .toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
      .slice(-MAX_RECENT_MESSAGES)
      .map(({ who, text }) => ({ who, text }));
  });
