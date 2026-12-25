// The person's other applications, as the agent of one of them may find and read them (ARCHITECTURE
// §3.6), and the new one it proposes. What no agent is told is left out here: links, places, files,
// messages and the name the person gave an application.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  addApplication,
  appliedAtOf,
  listApplications,
  type StoredApplication,
} from "./applications.ts";
import { markSuggested, type Suggester } from "./message-reads.ts";
import { keepMessage, whole } from "./messages.ts";
import { givenAnswers } from "./questions.ts";

/** One of the person's applications, as another one's agent is told of it. */
export interface OtherApplication {
  readonly id: number;
  /** As the agent read them on the job's page, or null before it did. */
  readonly company: string | null;
  readonly role: string | null;
  readonly status: StoredApplication["status"];
  readonly postingClosed: boolean;
  readonly savedAt: string;
  readonly appliedAt: string | null;
  readonly changedAt: string;
}

const told = (application: StoredApplication) =>
  Effect.map(appliedAtOf(application.id), (appliedAt): OtherApplication => ({
    id: application.id,
    company: application.company,
    role: application.roleTitle,
    status: application.status,
    postingClosed: application.postingState === "closed",
    savedAt: application.createdAt,
    appliedAt,
    changedAt: application.updatedAt,
  }));

const othersOf = (own: number) =>
  Effect.map(listApplications, (all) => all.filter(({ id }) => id !== own));

/** Every application but `own`, the one changed last first. */
export const otherApplications = (own: number) =>
  Effect.flatMap(othersOf(own), (others) => Effect.forEach(others, told));

/** Every application but `own` with the answers the person gave there, the one changed last first. */
export const othersWithAnswers = (own: number) =>
  Effect.flatMap(othersOf(own), (others) =>
    Effect.forEach(others, (one) =>
      Effect.all({ application: told(one), answers: givenAnswers(one.id) }),
    ),
  );

/** The ids of every application there is, in one short read. */
export const applicationIds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ id: number }>`SELECT id FROM applications`;
  return new Set(rows.map(({ id }) => id));
});

/** Application `id` and the answers the person gave there, or nothing when it is `own` or gone. */
export const otherApplication = (own: number, id: number) =>
  Effect.gen(function* () {
    const found = (yield* othersOf(own)).find((application) => application.id === id);
    if (found === undefined) return undefined;
    return { application: yield* told(found), answers: yield* givenAnswers(id) };
  });

/** A job the agent proposed: its link as checked, or none when only its name is known. */
export interface ProposedJob {
  readonly company: string;
  readonly role: string;
  readonly link?: string | undefined;
}

/**
 * Keeps `job` as an application of its own, which the person said yes to. It has no run, so nothing
 * starts before their Continue (resume.ts). Its words are the agent's, so they count as no message
 * of the person's, and one with no link starts with the search for them. `by` tells whose they are.
 */
export const addProposed = ({ company, role, link }: ProposedJob, by: Suggester = "inside") =>
  whole(
    Effect.gen(function* () {
      const named = { company, roleTitle: role, location: null, sourceUrl: link ?? null };
      const id = yield* addApplication({ ...named, status: "needs_you" });
      yield* markSuggested(yield* keepMessage(id, `${company}, ${role}`), by);
      return id;
    }),
  );
