// What a mention stands for, read as a turn starts, so the agent hears what the store holds then
// and nothing the person changed or removed since they wrote the message.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { listApplications, type StoredApplication } from "./applications.ts";
import type { Mention } from "./mentions.ts";
import { listEntries, type StoredEntry } from "./profile.ts";
import { askedBy, plainOf } from "./questions.ts";
import { type ListedAnswer, listSavedAnswers } from "./saved-answers.ts";

/** An application with a job the person can tell it by. */
export type NamedApplication = StoredApplication & {
  readonly company: string;
  readonly roleTitle: string;
  /** What the person tells it by: its role, or its own name where others are for the same job. */
  readonly title: string;
};

export type MentionFacts =
  | { readonly kind: "entry"; readonly entry: StoredEntry }
  | {
      readonly kind: "application";
      readonly application: NamedApplication;
      /** The answers saved for any application to questions this one asked, as they stand now. */
      readonly savedAnswers: readonly Pick<ListedAnswer, "question" | "answer" | "language">[];
    };

/** The names of the applications that have a fork or are one, as their roles are the same. */
const familyNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: number; name: string }>`
    SELECT application_id AS id, name FROM forks JOIN thread_state USING (application_id)
    WHERE name IS NOT NULL
  `;
  return new Map(rows.map(({ id, name }) => [id, name]));
});

const namedOf = (application: StoredApplication, name: string | undefined): NamedApplication[] => {
  const { company, roleTitle } = application;
  if (!company || !roleTitle) return [];
  return [{ ...application, company, roleTitle, title: (name ?? roleTitle).slice(0, 200) }];
};

/** What a message to `application` may mention: the entries, and the other applications. */
export const mentionable = (application: number) =>
  Effect.gen(function* () {
    const others = (yield* listApplications).filter(({ id }) => id !== application);
    const names = yield* familyNames;
    const applications = others.flatMap((other) => namedOf(other, names.get(other.id)));
    return { entries: yield* listEntries, applications };
  });

const savedOf = (application: number) =>
  Effect.gen(function* () {
    const asked = new Set((yield* askedBy(application)).map(plainOf));
    return (yield* listSavedAnswers)
      .filter(({ question }) => asked.has(plainOf(question)))
      .map(({ question, answer, language }) => ({ question, answer, language }));
  });

/**
 * The facts of `mention` in a message to `application`, or undefined when what the person saw is
 * gone or has another name.
 */
export const mentionFacts = (application: number, { kind, id, title, org, deleted }: Mention) =>
  Effect.gen(function* () {
    if (deleted) return undefined;
    const { entries, applications } = yield* mentionable(application);
    if (kind === "entry") {
      const entry = entries.find((one) => one.id === id);
      const same = entry?.title === title && entry.org === org;
      return same ? ({ kind, entry } satisfies MentionFacts) : undefined;
    }
    const other = applications.find((one) => one.id === id);
    // One mentioned before it had a fork went by its role.
    if (other === undefined || other.company !== org) return undefined;
    if (title !== other.title && title !== other.roleTitle) return undefined;
    const savedAnswers = yield* savedOf(id);
    return { kind, application: other, savedAnswers } satisfies MentionFacts;
  });
