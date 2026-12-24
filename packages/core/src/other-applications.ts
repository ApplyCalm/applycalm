// The person's other applications, as the agent of one of them may find and read them (ARCHITECTURE
// §3.6), and the new one it proposes. What no agent is told is left out here: links, places, files,
// messages and the name the person gave an application.
import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import {
  addApplication,
  applicationFolder,
  appliedAtOf,
  listApplications,
  type StoredApplication,
} from "./applications.ts";
import { startFromWords } from "./messages.ts";
import { givenAnswers } from "./questions.ts";
import { normalize, readContainedFile, searchedWords } from "./threads.ts";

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

/** The text of `application` a search looks in: its job, and the questions the person answered. */
const searchedText = (root: string, { id, company, roleTitle }: StoredApplication) =>
  Effect.gen(function* () {
    const dir = yield* applicationFolder(id);
    const job =
      dir === null
        ? ""
        : yield* Effect.promise(() => readContainedFile(root, join(root, dir, "job.md")));
    const questions = (yield* givenAnswers(id)).map(({ question }) => question);
    return normalize([company ?? "", roleTitle ?? "", job, ...questions].join("\n"));
  });

/**
 * The applications but `own` that hold every word of `words`. The person's answers, messages and
 * links are not searched, as an agent could guess them there word by word.
 */
export const searchOthers = (workspaceFolder: string, own: number, words: string) =>
  Effect.gen(function* () {
    const looked = searchedWords(words);
    if (looked.length === 0) return [];
    const root = yield* Effect.promise(() => realpath(workspaceFolder));
    const found: StoredApplication[] = [];
    for (const application of yield* othersOf(own)) {
      const text = yield* searchedText(root, application);
      if (looked.every((word) => text.includes(word))) found.push(application);
    }
    return yield* Effect.forEach(found, told);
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
 * starts before their Continue (resume.ts). One with no link starts with the search for it.
 */
export const addProposed = ({ company, role, link }: ProposedJob) => {
  const named = { company, roleTitle: role, location: null, status: "needs_you" as const };
  return link === undefined
    ? startFromWords(`${company}, ${role}`, named)
    : addApplication({ ...named, sourceUrl: link });
};
