// What the agent may be given of what the person mentioned in a message, read as its turn starts
// (docs/T3_FEATURES.md §3). The message box shows the same facts, so the person sees what goes.
import { isDeepStrictEqual } from "node:util";
import { takesPictures } from "@applycalm/core/attachments";
import { mentionable, type MentionFacts, mentionFacts } from "@applycalm/core/mention-facts";
import type { Mention } from "@applycalm/core/mentions";
import type { MentioningMessage } from "@applycalm/core/messages";
import type { ToldMention, ToldMentioned } from "@applycalm/harness-bridge/tools/job-mentioned";
import { stillSaved } from "@applycalm/harness-bridge/tools/person-reader";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { shareable, shareableAnswers } from "./mention-private.ts";
import type { Workspace } from "./workspace.ts";

/** What a message to `application` may mention, as the message box's menu offers it. */
export async function offeredMentions(workspace: Workspace, application: number) {
  const { entries, applications } = await workspace(mentionable(application));
  return { entries: await shareable(entries), applications };
}

/** A mention with those of its facts that hold nothing only the person may give, if any do not. */
interface Checked {
  readonly mention: Mention;
  readonly handed: MentionFacts | undefined;
}

async function shared(facts: MentionFacts, signal?: AbortSignal) {
  if (facts.kind === "application")
    return { ...facts, savedAnswers: await shareableAnswers(facts.savedAnswers, signal) };
  return (await shareable([facts.entry], signal)).length === 0 ? undefined : facts;
}

async function checked(
  workspace: Workspace,
  application: number,
  mention: Mention,
  signal?: AbortSignal,
): Promise<Checked> {
  const facts = await workspace(mentionFacts(application, mention));
  return { mention, handed: facts && (await shared(facts, signal)) };
}

/** What the store holds now of a checked mention. What changed since the check is left out. */
const toldNow = (application: number, { mention, handed }: Checked) =>
  Effect.gen(function* () {
    const now = handed && (yield* mentionFacts(application, mention));
    if (now?.kind === "application" && handed?.kind === "application") {
      const { company, roleTitle: role, status } = now.application;
      const savedAnswers = stillSaved(handed.savedAnswers, now.savedAnswers);
      return { source: "application", company, role, status, savedAnswers } satisfies ToldMention;
    }
    if (now?.kind === "entry" && isDeepStrictEqual(now, handed))
      return { source: "profile", entry: now.entry } satisfies ToldMention;
    const source = mention.kind === "entry" ? "profile" : "application";
    return { source, gone: true } satisfies ToldMention;
  });

/** What the agent may be given of `mention` in a message to `application` now. */
export async function toldMention(
  workspace: Workspace,
  application: number,
  mention: Mention,
): Promise<ToldMention> {
  return workspace(toldNow(application, await checked(workspace, application, mention)));
}

const keyOf = ({ kind, id, title, org }: Mention) => JSON.stringify([kind, id, title, org]);

/**
 * Checks each thing the messages mention, once. The check takes a moment, and so may the rest of
 * the turn, so the answer is the read that tells them, for the turn to run last: it leaves out what
 * was removed or changed meanwhile, and every mention once the site is confirmed no more.
 */
export async function checkedMentions(
  workspace: Workspace,
  application: number,
  mentioned: readonly MentioningMessage[],
  signal?: AbortSignal,
) {
  const each = new Map(
    mentioned.flatMap(({ mentions }) => mentions).map((one) => [keyOf(one), one]),
  );
  const keys = [...each.keys()];
  const all = await Promise.all(
    [...each.values()].map(async (one) => checked(workspace, application, one, signal)),
  );
  const messages = mentioned.map(({ mentions, ...message }) => ({
    ...message,
    mentions: mentions.map((one) => keys.indexOf(keyOf(one)) + 1),
  }));
  return Effect.gen(function* () {
    if (!(yield* takesPictures(application))) return undefined;
    const facts = yield* Effect.forEach(all, (one) => toldNow(application, one));
    return { messages, facts } satisfies ToldMentioned;
  });
}

/** Runs `reads` on one state of the store. A plain BEGIN keeps no other connection from writing. */
export const atOnce = <A, E, R>(reads: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql
      .withTransaction(reads)
      .pipe(Effect.provideService(SqlClient.BeginTransaction, "BEGIN"));
  });
