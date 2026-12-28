// The file a person added a CV from, kept byte for byte in the workspace (ARCHITECTURE §6.1, §7).
// It goes to employers until the person changes the CV or chooses ApplyCalm's own PDF.
import { createHash } from "node:crypto";
import {
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { Effect, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { prepareFolder, storedBytes } from "./attachment-file.ts";
import { cvFileName } from "./cv-file-name.ts";
import { cvMark, factsOf } from "./cv-fingerprint.ts";
import { CvNotFound } from "./cvs.ts";
import { syncFolder, writePrivateFileSync } from "./private-file.ts";
import { loadProfile, type Profile, saveProfile, type StoredProfile } from "./profile.ts";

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
  /** The profile entries an import found in it. */
  entryIds: Schema.fromJsonString(Schema.Array(Schema.Int)),
  sentFor: Schema.NullOr(Schema.String),
});

/** The file kept for a CV, with whether it goes to employers as the CV stands now. */
export interface CvOriginal extends Omit<typeof Row.Type, "sentFor" | "entryIds"> {
  readonly goes: boolean;
}

const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const folderOf = (workspace: string, cv: number) => join(workspace, "cvs", String(cv));
// Beside a CV's folder while another file takes the place of the one there: the folder still being
// written, and the one of before, which stays until the database holds the new file's row.
const newOf = (dir: string) => `${dir}.new`;
const beforeOf = (dir: string) => `${dir}.before`;
const BESIDE = /^(\d+)(\.(?:new|before))$/u;
const ANY = /^(\d+)(\.(?:new|before))?$/u;

/**
 * Runs `work` as one step no other work of the app comes into, since it writes to the workspace's
 * file and beside it. A step that fails leaves no file of its own, and a CV the file it had.
 */
export const withOriginals = <A, E, R>(workspace: string, work: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(work).pipe(
      Effect.onError(() => sweep(workspace, ANY)),
      Effect.tap(() => sweep(workspace, BESIDE)),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

/** Writes `bytes` as `file` in the new folder `dir`, and keeps both over a lost power. */
function writeNew(dir: string, file: string, bytes: Uint8Array) {
  writePrivateFileSync(join(dir, file), bytes, "wx");
  // Windows syncs only a file it opened to write.
  const fd = openSync(join(dir, file), "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  syncFolder(dir);
}

/** Puts `bytes` in the place of the file CV `cv` had, which stays beside it until the sweep. */
function replaceFile(workspace: string, cv: number, file: string, bytes: Uint8Array) {
  const dir = folderOf(workspace, cv);
  const cvs = dirname(dir);
  // A link in the place of `cvs` is refused here, before anything it leads to changes.
  prepareFolder(workspace, cvs);
  rmSync(newOf(dir), { recursive: true, force: true });
  prepareFolder(workspace, newOf(dir));
  writeNew(newOf(dir), file, bytes);
  if (lstatSync(dir, { throwIfNoEntry: false })) renameSync(dir, beforeOf(dir));
  renameSync(newOf(dir), dir);
  // The database keeps its row on the disk itself, so the names must be there before it.
  for (const folder of [cvs, workspace]) syncFolder(folder);
}

/**
 * Keeps `given` as CV `cv`'s own file, which goes to employers. `entryIds` are the profile entries
 * found in it, none when nothing read it. Run it in `withOriginals`.
 */
export const keepOriginal = (
  workspace: string,
  cv: number,
  given: GivenCvFile,
  entryIds: readonly number[] = [],
) =>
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
      entry_ids_json: JSON.stringify(entryIds),
      sent_for: yield* cvMark(cv, entryIds),
    };
    yield* sql`INSERT OR REPLACE INTO cv_originals ${sql.insert(row)}`;
    yield* Effect.sync(() => replaceFile(workspace, cv, file, given.bytes));
  });

const readRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const findAll = SqlSchema.findAll({
    Request: Schema.Void,
    Result: Row,
    execute: () => sql`
      SELECT cv_id AS cv, name, file, kind, bytes AS size, digest, has_text AS hasText,
        entry_ids_json AS entryIds, sent_for AS sentFor
      FROM cv_originals ORDER BY cv_id
    `,
  });
  return yield* findAll(undefined);
});

type Kept = Pick<CvOriginal, "cv" | "file" | "size" | "digest">;

/** Where the file of `original` is. A copy on another disk may write é as two characters. */
export function heldPath(workspace: string, { cv, file }: Pick<CvOriginal, "cv" | "file">) {
  const dir = folderOf(workspace, cv);
  for (const folder of [dirname(dir), dir])
    if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return undefined;
  const held = readdirSync(dir).find((name) => name.normalize("NFC") === file);
  return held === undefined ? undefined : join(dir, held);
}

/** Where the file of `original` is, while it is a plain file of the size the person gave. */
function wholePath(workspace: string, original: Kept) {
  const path = heldPath(workspace, original);
  const seen = path === undefined ? undefined : lstatSync(path, { throwIfNoEntry: false });
  return seen?.isFile() && seen.nlink === 1 && seen.size === original.size ? path : undefined;
}

async function readOriginal(workspace: string, original: Kept) {
  const path = wholePath(workspace, original);
  if (path === undefined) return null;
  const bytes = await storedBytes(workspace, path, original.size);
  return bytes !== null && digestOf(bytes) === original.digest ? bytes : null;
}

/** Whether the system keeps the app from a file, as while another program holds it. */
const isWithheld = (error: unknown) =>
  error instanceof Error &&
  "code" in error &&
  (error.code === "EACCES" || error.code === "EPERM" || error.code === "EBUSY");

/**
 * The bytes of `original`, or null while its file is gone, is another than the person gave or may
 * not be opened. ApplyCalm's PDF goes then, and no other CV is kept from its page.
 */
export const originalBytes = (workspace: string, original: Kept) =>
  Effect.promise(() =>
    readOriginal(workspace, original).catch((error: unknown) => {
      if (isWithheld(error)) return null;
      throw error;
    }),
  );

const standing = ({ sentFor, entryIds, ...original }: typeof Row.Type) =>
  Effect.map(cvMark(original.cv, entryIds), (mark): CvOriginal => ({
    ...original,
    goes: sentFor === mark,
  }));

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

/** The CVs whose own file goes to employers as they stand now. */
export const cvsSendingOwn = Effect.gen(function* () {
  const all = yield* Effect.forEach(yield* readRows, standing);
  return all.filter(({ goes }) => goes).map(({ cv }) => cv);
});

/** Whether `next` leaves each contact fact and link My profile had as it was. */
function onlyFills(before: StoredProfile | undefined, next: Profile) {
  const after = factsOf(next);
  return (
    factsOf(before).every((fact, at) => !fact?.trim() || fact === after[at]) &&
    (before?.links ?? []).every((link) => next.links.includes(link))
  );
}

/**
 * Saves `next` from a step that asks for what My profile lacks. Filling a gap is no change to the
 * CVs, so the files that went to employers still go. Run it in a transaction.
 */
export const saveFilledProfile = (next: Profile) =>
  Effect.gen(function* () {
    const sending = onlyFills(yield* loadProfile, next) ? yield* cvsSendingOwn : [];
    yield* saveProfile(next);
    yield* Effect.forEach(sending, (cv) => sendOriginal(cv, true));
  });

/** Lets CV `cv`'s own file go to employers as the CV stands now, or ApplyCalm's PDF instead. */
export const sendOriginal = (cv: number, goes: boolean) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const choosing = Effect.gen(function* () {
      const row = (yield* readRows).find((one) => one.cv === cv);
      if (row === undefined) return yield* new CvNotFound({ id: cv });
      const mark = goes ? yield* cvMark(cv, row.entryIds) : null;
      return yield* Effect.asVoid(
        sql`UPDATE cv_originals SET sent_for = ${mark} WHERE cv_id = ${cv}`,
      );
    });
    yield* sql.withTransaction(choosing);
  });

/**
 * Settles the folder `dir` of the CV of `row` when the one of before still stands beside it. The
 * database says which of the two has the CV's file, whether the change was kept or not.
 */
function settleBefore(workspace: string, dir: string, row: Kept) {
  const path = wholePath(workspace, row);
  if (path === undefined || digestOf(readFileSync(path)) !== row.digest) {
    rmSync(dir, { recursive: true, force: true });
    renameSync(beforeOf(dir), dir);
  }
  rmSync(beforeOf(dir), { recursive: true, force: true });
}

/** Settles the folders in `cvs` whose names match `named`, by the rows the database has now. */
const sweep = (workspace: string, named: RegExp): Effect.Effect<void, never, SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sweeping = Effect.gen(function* () {
      const kept = new Map((yield* readRows).map((row) => [String(row.cv), row]));
      yield* Effect.sync(() => {
        const cvs = join(workspace, "cvs");
        // A link there leads outside the workspace.
        if (!lstatSync(cvs, { throwIfNoEntry: false })?.isDirectory()) return;
        for (const name of readdirSync(cvs)) {
          const [, cv, beside] = named.exec(name) ?? [];
          if (cv === undefined) continue;
          const row = kept.get(cv);
          if (row === undefined || beside === ".new")
            rmSync(join(cvs, name), { recursive: true, force: true });
          else if (beside === ".before") settleBefore(workspace, join(cvs, cv), row);
        }
      });
    });
    yield* sql.withTransaction(sweeping);
  }).pipe(Effect.orDie, Effect.provideService(Scheduler.PreventSchedulerYield, true));

/**
 * Removes the folder of each CV that has no file kept, as after the person removes the CV, and
 * what a change of a CV's file left beside its folder, also when a lost power cut it off.
 */
export const sweepOriginals = (workspace: string) => sweep(workspace, ANY);
