// Thread organization (pin, snooze) and cross-application search (T3_FEATURES §2).
import { lstat, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationNotFound } from "./applications.ts";
import { leaveLine } from "./leave-line.ts";

const TATWEEL = /\u0640/g;
const ARABIC_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;

/** Normalizes text for case-, diacritic-, and Arabic-letter-form-insensitive search matching. */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replaceAll(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(TATWEEL, "")
    .replace(ARABIC_MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLocaleLowerCase();
}

/** The words of `query` a search looks for, as `normalize` gives them. */
export const searchedWords = (query: string): readonly string[] =>
  normalize(query)
    .split(/\s+/)
    .filter((word) => word !== "");

function isInside(base: string, candidate: string): boolean {
  const rel = relative(base, candidate);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

const StoredThreadRow = Schema.Struct({
  applicationId: Schema.Int,
  pinned: Schema.Int,
  snoozedUntil: Schema.NullOr(Schema.String),
  settledAt: Schema.NullOr(Schema.String),
  searchId: Schema.NullOr(Schema.Int),
  name: Schema.NullOr(Schema.String),
});

export interface ThreadState {
  readonly applicationId: number;
  readonly pinned: boolean;
  readonly snoozedUntil: string | null;
  /** When the person or days without activity settled it, or null while it is active. */
  readonly settledAt: string | null;
  /** The saved search it is in, or null while it is in none. */
  readonly searchId: number | null;
  /** The person's own name for it, or null while it goes by the job's role. */
  readonly name: string | null;
}

export const ensureApplication = (applicationId: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (id) => sql`SELECT id FROM applications WHERE id = ${id}`,
    });
    const found = yield* find(applicationId);
    if (Option.isNone(found)) return yield* new ApplicationNotFound({ id: applicationId });
    return found.value.id;
  });

/** Lists persisted thread state rows across applications. */
export const listThreadStates = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: StoredThreadRow,
    execute: () => sql`
      SELECT application_id AS applicationId, pinned, snoozed_until AS snoozedUntil,
        settled_at AS settledAt, search_id AS searchId, name
      FROM thread_state
      ORDER BY application_id
    `,
  });
  const rows = yield* list();
  return rows.map((row): ThreadState => ({
    applicationId: row.applicationId,
    pinned: row.pinned !== 0,
    snoozedUntil: row.snoozedUntil,
    settledAt: row.settledAt,
    searchId: row.searchId,
    name: row.name,
  }));
});

/** Pins or unpins an application in the Applications list. */
export const setPinned = (applicationId: number, pinned: boolean) =>
  Effect.gen(function* () {
    yield* ensureApplication(applicationId);
    const sql = yield* SqlClient.SqlClient;
    const value = pinned ? 1 : 0;
    yield* sql`
      INSERT INTO thread_state (application_id, pinned)
      VALUES (${applicationId}, ${value})
      ON CONFLICT(application_id) DO UPDATE SET pinned = excluded.pinned
    `;
  });

/** Snoozes an application until an ISO timestamp, or clears snooze when `until` is null. */
export const setSnoozed = (applicationId: number, until: string | null) =>
  Effect.gen(function* () {
    yield* ensureApplication(applicationId);
    const sql = yield* SqlClient.SqlClient;
    const setting = Effect.gen(function* () {
      yield* sql`
        INSERT INTO thread_state (application_id, snoozed_until)
        VALUES (${applicationId}, ${until})
        ON CONFLICT(application_id) DO UPDATE SET snoozed_until = excluded.snoozed_until
      `;
      if (until !== null) yield* leaveLine(applicationId);
    });
    yield* sql.withTransaction(setting);
  });

/**
 * Names an application in the sidebar, as the person asked. An empty name, or the job's own role,
 * takes the name away. The employer and the role, which the agent works by, never change here.
 */
export const renameApplication = (applicationId: number, name: string) =>
  Effect.gen(function* () {
    yield* ensureApplication(applicationId);
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      INSERT INTO thread_state (application_id, name)
      SELECT id, NULLIF(NULLIF(${name}, ''), role_title) FROM applications
      WHERE id = ${applicationId}
      ON CONFLICT(application_id) DO UPDATE SET name = excluded.name
    `;
  });

const SearchRow = Schema.Struct({
  id: Schema.Int,
  name: Schema.NullOr(Schema.String),
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  location: Schema.NullOr(Schema.String),
  sourceUrl: Schema.NullOr(Schema.String),
  workspaceDir: Schema.NullOr(Schema.String),
});

const MessageRow = Schema.Struct({
  applicationId: Schema.Int,
  text: Schema.String,
});

const AnswerEntry = Schema.Struct({
  question: Schema.String,
  answer: Schema.String,
});
const parseAnswersJson = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Array(AnswerEntry)),
);

/** Reads a regular file inside `workspaceRoot`, ignoring missing files, symlinks, and unreadable entries. */
async function readContainedFile(workspaceRoot: string, file: string): Promise<string> {
  try {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink()) return "";
    const resolved = await realpath(file);
    if (!isInside(workspaceRoot, resolved)) return "";
    return await readFile(resolved, "utf8");
  } catch {
    return "";
  }
}

async function applicationCorpus(
  workspaceRoot: string,
  row: typeof SearchRow.Type,
  messages: readonly string[],
): Promise<string> {
  const parts: string[] = [
    row.name ?? "",
    row.company ?? "",
    row.roleTitle ?? "",
    row.location ?? "",
    row.sourceUrl ?? "",
    ...messages,
  ];
  if (row.workspaceDir !== null) {
    const dir = join(workspaceRoot, row.workspaceDir);
    parts.push(await readContainedFile(workspaceRoot, join(dir, "job.md")));
    const rawAnswers = await readContainedFile(workspaceRoot, join(dir, "answers.json"));
    const parsed = parseAnswersJson(rawAnswers);
    if (Option.isSome(parsed)) {
      for (const entry of parsed.value) {
        parts.push(entry.question, entry.answer);
      }
    }
  }
  return normalize(parts.join("\n"));
}

/**
 * Searches applications across company, role, the name the person gave, location, URL, messages,
 * `job.md`, and `answers.json`.
 * Every whitespace-separated word in `query` must appear somewhere in the application's text.
 */
export const searchApplications = (workspaceFolder: string, query: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const listApps = SqlSchema.findAll({
      Request: Schema.Void,
      Result: SearchRow,
      execute: () => sql`
        SELECT id, name, company, role_title AS roleTitle, location,
               source_url AS sourceUrl, workspace_dir AS workspaceDir
        FROM applications LEFT JOIN thread_state ON application_id = id
        ORDER BY updated_at DESC, id DESC
      `,
    });
    const rows = yield* listApps();
    const words = searchedWords(query);
    if (words.length === 0) return rows.map((row) => row.id);

    const listMessages = SqlSchema.findAll({
      Request: Schema.Void,
      Result: MessageRow,
      execute: () => sql`SELECT application_id AS applicationId, text FROM messages ORDER BY id`,
    });
    const byApp = new Map<number, string[]>();
    for (const msg of yield* listMessages()) {
      const list = byApp.get(msg.applicationId);
      if (list === undefined) byApp.set(msg.applicationId, [msg.text]);
      else list.push(msg.text);
    }

    const workspaceRoot = yield* Effect.promise(() => realpath(workspaceFolder));
    const matched: number[] = [];
    for (const row of rows) {
      const corpus = yield* Effect.promise(() =>
        applicationCorpus(workspaceRoot, row, byApp.get(row.id) ?? []),
      );
      if (words.every((word) => corpus.includes(word))) matched.push(row.id);
    }
    return matched;
  });
