// The file a person added a CV from, kept byte for byte in the workspace (ARCHITECTURE §6.1, §7).
// It goes to employers until the person changes the CV or chooses ApplyCalm's own PDF.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Effect, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { prepareFolder, storedBytes } from "./attachment-file.ts";
import { cvFileName } from "./cv-file-name.ts";
import { cvMark } from "./cv-fingerprint.ts";
import { CvNotFound } from "./cvs.ts";
import { writePrivateFileSync } from "./private-file.ts";

const Kind = Schema.Literals(["pdf", "docx"]);

/** A file as the person gave it, and whether any text could be read from it. */
export interface GivenCvFile {
  readonly name: string;
  readonly kind: typeof Kind.Type;
  readonly bytes: Uint8Array;
  readonly hasText: boolean;
}

const Row = Schema.Struct({
  cv: Schema.Int,
  /** The name the person gave it. */
  name: Schema.String,
  /** The name it has in the workspace and in an employer's form. */
  file: Schema.String,
  kind: Kind,
  size: Schema.Int,
  digest: Schema.String,
  hasText: Schema.BooleanFromBit,
  sentFor: Schema.NullOr(Schema.String),
});

/** The file kept for a CV, with whether it goes to employers as the CV stands now. */
export interface CvOriginal extends Omit<typeof Row.Type, "sentFor"> {
  readonly goes: boolean;
}

const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const folderOf = (workspace: string, cv: number) => join(workspace, "cvs", String(cv));

/**
 * Runs `work` as one step no other work of the app comes into, since it writes to the workspace's
 * file and beside it. A step that fails leaves no file of its own.
 */
export const withOriginals = <A, E, R>(workspace: string, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(work).pipe(
      Effect.onError(() => Effect.orDie(sweepOriginals(workspace))),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

/** Keeps `given` as CV `cv`'s own file, which goes to employers. Run it in `withOriginals`. */
export const keepOriginal = (workspace: string, cv: number, given: GivenCvFile) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const file = cvFileName(given.name, given.kind);
    const row = {
      cv_id: cv,
      name: given.name,
      file,
      kind: given.kind,
      bytes: given.bytes.length,
      digest: digestOf(given.bytes),
      has_text: given.hasText ? 1 : 0,
      sent_for: yield* cvMark(cv),
    };
    yield* sql`INSERT OR REPLACE INTO cv_originals ${sql.insert(row)}`;
    yield* Effect.sync(() => {
      const dir = folderOf(workspace, cv);
      // The folder holds this one file, so what stood here before goes, under any name.
      rmSync(dir, { recursive: true, force: true });
      prepareFolder(workspace, dir);
      writePrivateFileSync(join(dir, file), given.bytes, "wx");
    });
  });

const readRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`
      SELECT cv_id AS cv, name, file, kind, bytes AS size, digest, has_text AS hasText, sent_for AS sentFor
      FROM cv_originals ORDER BY cv_id
    `,
  });
  return yield* findAll(undefined);
});

/** Where `original` is in `workspace`. */
export const originalPath = (workspace: string, { cv, file }: Pick<CvOriginal, "cv" | "file">) =>
  join(folderOf(workspace, cv), file);

type Kept = Pick<CvOriginal, "cv" | "file" | "size" | "digest">;

/** The bytes of `original`, or null once its file is gone or is another than the person gave. */
export const originalBytes = (workspace: string, original: Kept) =>
  Effect.promise(async () => {
    const path = originalPath(workspace, original);
    const seen = lstatSync(path, { throwIfNoEntry: false });
    if (!seen?.isFile() || seen.nlink !== 1 || seen.size !== original.size) return null;
    const bytes = await storedBytes(workspace, path, original.size);
    return bytes !== null && digestOf(bytes) === original.digest ? bytes : null;
  });

const standing = ({ sentFor, ...original }: typeof Row.Type) =>
  Effect.map(cvMark(original.cv), (mark): CvOriginal => ({ ...original, goes: sentFor === mark }));

/** The file kept for CV `cv`, by its record alone, so it takes no time in a transaction. */
export const originalOf = (cv: number) =>
  Effect.gen(function* () {
    const row = (yield* readRows).find((one) => one.cv === cv);
    return row === undefined ? undefined : yield* standing(row);
  });

/** The file kept for each CV, by the CV's id, without those whose file is gone. */
export const listOriginals = (workspace: string) =>
  Effect.gen(function* () {
    const kept = new Map<number, CvOriginal>();
    for (const row of yield* readRows)
      if ((yield* originalBytes(workspace, row)) !== null) kept.set(row.cv, yield* standing(row));
    return kept;
  });

/** Lets CV `cv`'s own file go to employers as the CV stands now, or ApplyCalm's PDF instead. */
export const sendOriginal = (cv: number, goes: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const choosing = Effect.gen(function* () {
      const mark = goes ? yield* cvMark(cv) : null;
      const changed = yield* sql<{ cv: number }>`
        UPDATE cv_originals SET sent_for = ${mark} WHERE cv_id = ${cv} RETURNING cv_id AS cv
      `;
      if (changed.length === 0) yield* new CvNotFound({ id: cv });
    });
    yield* sql.withTransaction(choosing);
  });

/** Removes the folder of each CV that has no file kept, as after the person removes the CV. */
export const sweepOriginals = (
  workspace: string,
): Effect.Effect<void, never, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sweeping = Effect.gen(function* () {
      const kept = new Set((yield* readRows).map(({ cv }) => String(cv)));
      yield* Effect.sync(() => {
        const cvs = join(workspace, "cvs");
        // A link there leads outside the workspace.
        if (!lstatSync(cvs, { throwIfNoEntry: false })?.isDirectory()) return;
        for (const name of readdirSync(cvs))
          if (/^\d+$/u.test(name) && !kept.has(name))
            rmSync(join(cvs, name), { recursive: true, force: true });
      });
    });
    yield* sql.withTransaction(sweeping);
  }).pipe(Effect.orDie, Effect.provideService(Scheduler.PreventSchedulerYield, true));
