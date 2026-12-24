// What the agent may be given of what the person mentioned in a message, read as its turn starts
// (docs/T3_FEATURES.md §3). The message box shows the same facts, so the person sees what goes.
import { isDeepStrictEqual } from "node:util";
import { mentionable, type MentionFacts, mentionFacts } from "@applycalm/core/mention-facts";
import type { Mention } from "@applycalm/core/mentions";
import type { MentioningMessage } from "@applycalm/core/messages";
import type { StoredEntry } from "@applycalm/core/profile";
import type { ToldMention, ToldMentioned } from "@applycalm/harness-bridge/tools/job-mentioned";
import { savedForAgent, stillSaved } from "@applycalm/harness-bridge/tools/person-reader";
import type { Workspace } from "./workspace.ts";

// The reader is made for a form's questions, so it also refuses a line about work at a bank. Such a
// line counts here only when it could hold a number, a code or a value too.
const mayHoldValue = (line: string) => /[:=]|(?:\p{Nd}\P{Nd}*){4}/u.test(line);

const linesOf = ({ title, org, bullets, skills }: StoredEntry) =>
  [`${title}, ${org}`, ...bullets, ...skills].filter(mayHoldValue);

/** Those of `entries` that hold no fact only the person may give, such as an ID or a password. */
export async function shareable(
  entries: readonly StoredEntry[],
  signal?: AbortSignal,
): Promise<StoredEntry[]> {
  const lines = entries.flatMap((entry) => linesOf(entry).map((question) => ({ question })));
  const handed = new Set((await savedForAgent(lines, signal)).map(({ question }) => question));
  return entries.filter((entry) => linesOf(entry).every((line) => handed.has(line)));
}

/** What a message to `application` may mention, as the message box's menu offers it. */
export async function offeredMentions(workspace: Workspace, application: number) {
  const { entries, applications } = await workspace(mentionable(application));
  return { entries: await shareable(entries), applications };
}

async function checked(
  facts: MentionFacts,
  signal?: AbortSignal,
): Promise<MentionFacts | undefined> {
  if (facts.kind === "application")
    return { ...facts, savedAnswers: await savedForAgent(facts.savedAnswers, signal) };
  return (await shareable([facts.entry], signal)).length === 0 ? undefined : facts;
}

/**
 * What the agent may be given of `mention` in a message to `application` now. The check takes a
 * moment, so the store is read again after it, and what changed meanwhile is left out.
 */
export async function toldMention(
  workspace: Workspace,
  application: number,
  mention: Mention,
  signal?: AbortSignal,
): Promise<ToldMention> {
  const source = mention.kind === "entry" ? "profile" : "application";
  const read = () => workspace(mentionFacts(application, mention));
  const facts = await read();
  const handed = facts && (await checked(facts, signal));
  const now = handed && (await read());
  if (now?.kind === "application" && handed?.kind === "application") {
    const { company, roleTitle: role, status } = now.application;
    const savedAnswers = stillSaved(handed.savedAnswers, now.savedAnswers);
    return { source: "application", company, role, status, savedAnswers };
  }
  if (now?.kind === "entry" && isDeepStrictEqual(now, handed))
    return { source: "profile", entry: now.entry };
  return { source, gone: true };
}

const keyOf = ({ kind, id, title, org }: Mention) => JSON.stringify([kind, id, title, org]);

/** The messages that mention anything, with the facts of each thing they mention once. */
export async function toldMentions(
  workspace: Workspace,
  application: number,
  mentioned: readonly MentioningMessage[],
  signal?: AbortSignal,
): Promise<ToldMentioned> {
  const each = new Map(
    mentioned.flatMap(({ mentions }) => mentions).map((one) => [keyOf(one), one]),
  );
  const keys = [...each.keys()];
  const facts = await Promise.all(
    [...each.values()].map(async (one) => toldMention(workspace, application, one, signal)),
  );
  const messages = mentioned.map(({ words, mentions }) => ({
    words,
    mentions: mentions.map((one) => keys.indexOf(keyOf(one)) + 1),
  }));
  return { messages, facts };
}
