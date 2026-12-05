// Thread organization (pin, snooze, settle) and cross-application search (T3_FEATURES §2).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Clock, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { ApplicationNotFound } from "./applications.ts";

const ARABIC_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;

/** Normalizes text for case- and Arabic-diacritic-insensitive search matching. */
function normalize(text: string): string {
  return text.normalize("NFKC").replace(ARABIC_MARKS, "").toLocaleLowerCase();
}

const now = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms).toISOString()));

const StoredThreadRow = Schema.Struct({
  applicationId: Schema.Int,
  pinned: Schema.Int,
  snoozedUntil: Schema.NullOr(Schema.String),
  settledAt: Schema.NullOr(Schema.String),
  archivedAt: Schema.NullOr(Schema.String),
});

export interface ThreadState {
  readonly applicationId: number;
  readonly pinned: boolean;
  readonly snoozedUntil: string | null;
  readonly settledAt: string | null;
  readonly archivedAt: string | null;
}

const ensureApplication = (applicationId: number) =>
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
             settled_at AS settledAt, archived_at AS archivedAt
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
    archivedAt: row.archivedAt,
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
    yield* sql`
      INSERT INTO thread_state (application_id, snoozed_until)
      VALUES (${applicationId}, ${until})
      ON CONFLICT(application_id) DO UPDATE SET snoozed_until = excluded.snoozed_until
    `;
  });

/** Marks an application settled or clears its settled timestamp. */
export const setSettled = (applicationId: number, settled: boolean) =>
  Effect.gen(function* () {
    yield* ensureApplication(applicationId);
    const sql = yield* SqlClient.SqlClient;
    const value = settled ? yield* now : null;
    yield* sql`
      INSERT INTO thread_state (application_id, settled_at)
      VALUES (${applicationId}, ${value})
      ON CONFLICT(application_id) DO UPDATE SET settled_at = excluded.settled_at
    `;
  });

const SearchRow = Schema.Struct({
  id: Schema.Int,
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

async function readIfPresent(file: string): Promise<string> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")
      return "";
    throw error;
  }
}

async function applicationCorpus(
  workspaceFolder: string,
  row: typeof SearchRow.Type,
  messages: readonly string[],
): Promise<string> {
  const parts: string[] = [
    row.company ?? "",
    row.roleTitle ?? "",
    row.location ?? "",
    row.sourceUrl ?? "",
    ...messages,
  ];
  if (row.workspaceDir !== null) {
    const dir = join(workspaceFolder, row.workspaceDir);
    parts.push(await readIfPresent(join(dir, "job.md")));
    parts.push(await readIfPresent(join(dir, "answers.json")));
  }
  return normalize(parts.join("\n"));
}

/**
 * Searches applications across company, role, location, URL, messages, `job.md`, and `answers.json`.
 * Every whitespace-separated word in `query` must appear somewhere in the application's text.
 */
export const searchApplications = (workspaceFolder: string, query: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const listApps = SqlSchema.findAll({
      Request: Schema.Void,
      Result: SearchRow,
      execute: () => sql`
        SELECT id, company, role_title AS roleTitle, location,
               source_url AS sourceUrl, workspace_dir AS workspaceDir
        FROM applications
        ORDER BY updated_at DESC, id DESC
      `,
    });
    const rows = yield* listApps();
    const words = normalize(query)
      .split(/\s+/)
      .filter((word) => word !== "");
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

    const matched: number[] = [];
    for (const row of rows) {
      const corpus = yield* Effect.promise(() =>
        applicationCorpus(workspaceFolder, row, byApp.get(row.id) ?? []),
      );
      if (words.every((word) => corpus.includes(word))) matched.push(row.id);
    }
    return matched;
  });
