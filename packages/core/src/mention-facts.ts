// What a mention stands for, read as a turn starts, so the agent hears what the store holds then
// and nothing the person changed or removed since they wrote the message.
import { Effect } from "effect";
import { listApplications, type StoredApplication } from "./applications.ts";
import type { Mention } from "./mentions.ts";
import { listEntries, type StoredEntry } from "./profile.ts";
import { givenAnswers, plainOf } from "./questions.ts";
import { type ListedAnswer, listSavedAnswers } from "./saved-answers.ts";

/** An application with a job the person can tell it by. */
export type NamedApplication = StoredApplication & {
  readonly company: string;
  readonly roleTitle: string;
};

export type MentionFacts =
  | { readonly kind: "entry"; readonly entry: StoredEntry }
  | {
      readonly kind: "application";
      readonly application: NamedApplication;
      /** The answers saved for any application to questions this one asked, as they stand now. */
      readonly savedAnswers: readonly Pick<ListedAnswer, "question" | "answer" | "language">[];
    };

const isNamed = (application: StoredApplication): application is NamedApplication =>
  Boolean(application.company) && Boolean(application.roleTitle);

/** What a message to `application` may mention: the entries, and the other applications. */
export const mentionable = (application: number) =>
  Effect.gen(function* () {
    const others = (yield* listApplications).filter(({ id }) => id !== application);
    return { entries: yield* listEntries, applications: others.filter(isNamed) };
  });

const savedOf = (application: number) =>
  Effect.gen(function* () {
    const asked = new Set(
      (yield* givenAnswers(application)).map(({ question }) => plainOf(question)),
    );
    return (yield* listSavedAnswers)
      .filter(({ question }) => asked.has(plainOf(question)))
      .map(({ question, answer, language }) => ({ question, answer, language }));
  });

/**
 * The facts of `mention` in a message to `application`, or undefined when what the person saw is
 * gone or has another name. SQLite gives a removed entry's number out again, so the name counts.
 */
export const mentionFacts = (application: number, { kind, id, title, org }: Mention) =>
  Effect.gen(function* () {
    const { entries, applications } = yield* mentionable(application);
    if (kind === "entry") {
      const entry = entries.find((one) => one.id === id);
      const same = entry?.title === title && entry.org === org;
      return same ? ({ kind, entry } satisfies MentionFacts) : undefined;
    }
    const other = applications.find((one) => one.id === id);
    if (other?.roleTitle !== title || other.company !== org) return undefined;
    const savedAnswers = yield* savedOf(id);
    return { kind, application: other, savedAnswers } satisfies MentionFacts;
  });
