// Puts a copy of a workspace in place of the present one (PRD §5). The copy is made and opened
// while the app runs, and takes the workspace's place as the app starts, before anything opens the
// database. The workspace of before moves aside and comes back when that start does not work out.
import { randomUUID } from "node:crypto";
import { constants, existsSync, readFileSync, statSync } from "node:fs";
import { chmod, copyFile, mkdir, open, readdir, realpath, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { listApplications } from "@applycalm/core/applications";
import { isApprovedFile, isOwnCv, MADE_DOCX, OWN_CV_FOLDER } from "@applycalm/core/approved-files";
import { forgetPhones } from "@applycalm/core/paired-devices";
import { removeFilesSync, writePrivateFile } from "@applycalm/core/private-file";
import { endWorkingRuns, waitForContinue } from "@applycalm/core/resume";
import { DATABASE_FILE, MIGRATION_NAMES, storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { BackupTrouble } from "../shared/backup.ts";
import { namesIn } from "./cv-approval.ts";
import { SAVED, SAVED_PDF } from "./cv-saved.ts";
import { holdsWhole } from "./downloads.ts";
import { isFileError, isMissing } from "./file-errors.ts";
import { HELD_JOURNAL, HELD_UNSURE } from "./held-journal.ts";
import { isSameOrInside } from "./workspace-export.ts";

export const WORKSPACE = "workspace";
const STAGED = /^workspace-restoring-(\d{8}-\d{6})$/;
const HALF_COPIED = /^workspace-restoring-\d{8}-\d{6}\.part$/;
// A name nobody gives a folder by hand, since a start deletes what the app left under it.
const LOOK = /^backup-look-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DATABASE_FILES = [DATABASE_FILE, `${DATABASE_FILE}-wal`];

// An application's folder, and a file attached to a message, as the app names them.
const OWN_FOLDER = /^applications[\\/](?!\.\.?$)[^\\/]+$/;
const OWN_FILE = /^attachments\/\d+\/\d+\.\w+$/;
const OWN_CV = /^cvs\/\d+\/[^\\/]+\.(?:pdf|docx)$/;

const BEFORE = "workspace-before-restore-";
const ASIDE = /^workspace-before-restore-(\d{8}-\d{6}(?:-\d+)?)$/;
// Names the folder set aside, from the restore until a start has worked with the restored one.
const TRIED = "workspace-restore-tried";

/** Where the workspace in `data` moves to when the copy staged at `time` takes its place. */
export const asideOf = (data: string, time: string) => join(data, `${BEFORE}${time}`);

/** A folder that cannot be used as a workspace. */
export class BackupRefused extends Error {
  readonly reason: BackupTrouble;
  /** For a damaged one: the file itself can't be read, and not only what this build finds in it. */
  readonly unreadable: boolean;
  constructor(reason: BackupTrouble, unreadable = false) {
    super(`The folder cannot be used as a workspace: ${reason}`);
    this.reason = reason;
    this.unreadable = unreadable;
  }
}

const Migrations = Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String }));
const readMigrations = Schema.decodeUnknownSync(Migrations);
const readCount = Schema.decodeUnknownSync(Schema.Struct({ count: Schema.Int }));
const readPaths = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ path: Schema.String })));
const readSent = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ dir: Schema.String, file: Schema.String })),
);
const readSound = Schema.decodeUnknownSync(Schema.Struct({ quick_check: Schema.String }));
// SQLite's own numbers for what the computer refuses, such as a full disk. The low byte of a longer
// one is its kind.
const COMPUTER_TROUBLE: ReadonlySet<number> = new Set([3, 5, 6, 7, 8, 9, 10, 13, 14]);
// SQLite's "corrupt" and "not a database". Its other numbers are of a file it reads.
const UNREADABLE: ReadonlySet<number> = new Set([11, 26]);

/** The refusal of a copy whose database gave `error`, or `error` when the copy is not at fault. */
function asRefusal(error: unknown): unknown {
  for (let each = error; each instanceof Error; each = each.cause) {
    if ("errcode" in each && typeof each.errcode === "number") {
      const kind = each.errcode % 256;
      if (COMPUTER_TROUBLE.has(kind)) return error;
      return new BackupRefused("damaged", UNREADABLE.has(kind));
    }
    if (Schema.isSchemaError(each)) return new BackupRefused("damaged");
  }
  return error;
}

const named = (id: number, name: string) => `${String(id).padStart(4, "0")}_${name}`;

/** Whether a build of ApplyCalm ever opened the database. */
function hasMigrations(database: DatabaseSync): boolean {
  const table = "SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'effect_sql_migrations'";
  return readCount(database.prepare(table).get()).count > 0;
}

/** Whether the database has nothing at all in it, as a new one. */
const isBlank = (database: DatabaseSync): boolean =>
  readCount(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master").get()).count === 0;

/** The migrations the database has had, oldest first, by the names this build gives its own. */
function migrationsIn(database: DatabaseSync): string[] {
  const all = "SELECT migration_id AS id, name FROM effect_sql_migrations ORDER BY migration_id";
  return readMigrations(database.prepare(all).all()).map(({ id, name }) => named(id, name));
}

/** Whether the database has exactly the first migrations this build knows, so the rest can run. */
function madeByKnownBuild(database: DatabaseSync): boolean {
  if (!hasMigrations(database)) throw new BackupRefused("notWorkspace");
  const ran = migrationsIn(database);
  return ran.length > 0 && ran.every((name, at) => name === MIGRATION_NAMES[at]);
}

const FOLDERS = "SELECT workspace_dir AS path FROM applications WHERE workspace_dir IS NOT NULL";
const ATTACHED = `
  SELECT 'attachments/' || m.application_id || '/' || a.id || '.' || a.kind AS path
  FROM attachments a JOIN messages m ON m.id = a.message_id
`;
const ORIGINALS = "SELECT 'cvs/' || cv_id || '/' || file AS path FROM cv_originals";
// Text inside an event has its quotes escaped, so only the event itself matches.
const APPROVED = `
  SELECT DISTINCT a.workspace_dir AS path FROM applications a
  JOIN agent_runs r ON r.application_id = a.id
  WHERE a.workspace_dir IS NOT NULL AND r.events_json LIKE '%"kind":"tailorApproved"%'
`;

// The Word file ApplyCalm makes stands in some folders only, so it counts where a form got it.
const WORD_HELD = `
  SELECT DISTINCT a.workspace_dir AS path FROM applications a
  JOIN agent_runs r ON r.application_id = a.id JOIN json_each(r.events_json) e
  WHERE a.workspace_dir IS NOT NULL AND json_extract(e.value, '$.kind') = 'attached'
    AND json_extract(e.value, '$.file') = 'resume.docx'
`;

// The person's own file, when their last approval of an application sent it. Later rows come last.
const SENT = `
  SELECT a.workspace_dir AS dir, json_extract(e.value, '$.file') AS file FROM applications a
  JOIN agent_runs r ON r.application_id = a.id JOIN json_each(r.events_json) e
  WHERE a.workspace_dir IS NOT NULL AND json_extract(e.value, '$.kind') = 'tailorApproved'
  ORDER BY r.id, e.key
`;

/** Each file the person sent as their own, with the Word file the approval made beside it. */
function ownSentIn(database: DatabaseSync): string[] {
  const approved = readSent(database.prepare(SENT).all());
  if (!approved.every(({ file }) => isApprovedFile(file))) throw new BackupRefused("damaged");
  const last = new Map(approved.map(({ dir, file }) => [dir, file]));
  return [...last].flatMap(([dir, file]) =>
    isOwnCv(file) ? [join(dir, file), join(dir, MADE_DOCX)] : [],
  );
}

/** One name for all that a Mac or Windows takes for the same folder. */
const asOneFolder = (path: string) => path.normalize("NFC").toLowerCase();

/** Every file in the workspace that the database names, with the job.md of each application's folder. */
function pathsIn(database: DatabaseSync): string[] {
  const read = (query: string) => readPaths(database.prepare(query).all()).map(({ path }) => path);
  const [folders, attached, originals] = [read(FOLDERS), read(ATTACHED), read(ORIGINALS)];
  // The agent may upload what is in an application's folder, so it holds that alone.
  if (
    !folders.every((path) => OWN_FOLDER.test(path)) ||
    !attached.every((path) => OWN_FILE.test(path)) ||
    !originals.every((path) => OWN_CV.test(path)) ||
    new Set(folders.map(asOneFolder)).size !== folders.length
  )
    throw new BackupRefused("damaged");
  const saved = read(APPROVED).flatMap((folder) => [join(folder, SAVED), join(folder, SAVED_PDF)]);
  const word = read(WORD_HELD).map((folder) => join(folder, MADE_DOCX));
  const jobs = folders.map((folder) => join(folder, "job.md"));
  const all = [...jobs, ...attached, ...originals, ...saved, ...ownSentIn(database), ...word];
  return [...new Set(all)];
}

/** Whether `folder` has `path`. A copy on another disk may write é in a name as two characters. */
function isThere(folder: string, path: string): boolean {
  if (existsSync(join(folder, path))) return true;
  const name = basename(path).normalize("NFC");
  return namesIn(join(folder, dirname(path))).some((other) => other.normalize("NFC") === name);
}

/** Runs `read` on the database in `folder`. */
function onDatabase<T>(folder: string, read: (database: DatabaseSync) => T): T {
  const database = new DatabaseSync(join(folder, DATABASE_FILE));
  try {
    return read(database);
  } finally {
    database.close();
  }
}

/** Refuses a database that is not whole, or that another build made. */
function isOurs(database: DatabaseSync): void {
  if (readSound(database.prepare("PRAGMA quick_check(1)").get()).quick_check !== "ok")
    throw new BackupRefused("damaged", true);
  if (!madeByKnownBuild(database)) throw new BackupRefused("otherVersion");
}

/** Copies one file for the person alone, and waits until the disk holds it. */
async function copyOne(from: string, to: string): Promise<void> {
  await copyFile(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  await chmod(to, 0o600);
  // Windows flushes a file only through a handle that may write it.
  const handle = await open(to, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

/**
 * Copies `from` into the new folder `to`. A workspace holds no links, so one is refused. A file the
 * person sent gets the letters of its name as the approval wrote them, by which a form gets it.
 */
async function copyFolder(from: string, to: string, leave: ReadonlySet<string>): Promise<void> {
  await mkdir(to, { mode: 0o700 });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (leave.has(entry.name)) continue;
    const name = basename(from) === OWN_CV_FOLDER ? entry.name.normalize("NFC") : entry.name;
    const [source, target] = [join(from, entry.name), join(to, name)];
    if (entry.isDirectory()) await copyFolder(source, target, new Set());
    else if (entry.isFile()) await copyOne(source, target);
    else throw new BackupRefused("notWorkspace");
  }
}

/** The database's files in `folder`, each a file of its own: a link could lead anywhere. */
async function databaseFilesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries.filter((entry) => DATABASE_FILES.includes(entry.name));
  if (!files.some(({ name }) => name === DATABASE_FILE) || !files.every((entry) => entry.isFile()))
    throw new BackupRefused("notWorkspace");
  return files.map(({ name }) => name);
}

/** Gives `work` an empty folder in `data`, which goes once it ends. */
async function inLook<T>(data: string, work: (look: string) => Promise<T>): Promise<T> {
  const look = join(data, `backup-look-${randomUUID()}`);
  await mkdir(look, { mode: 0o700 });
  try {
    return await work(look);
  } finally {
    await rm(look, { recursive: true, force: true });
  }
}

const inDatabaseOf = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder)), Effect.scoped));

/** Each table, index and column of the database. */
const partsOf = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ part: string }>`
    SELECT m.type || ' ' || m.name || ' ' || COALESCE(c.name, '') AS part
    FROM sqlite_master m LEFT JOIN pragma_table_info(m.name) c ON TRUE
  `;
  return new Set(rows.map(({ part }) => part));
});

/**
 * Opens the workspace in `folder`, a copy the app made in `data`, as a start does, with every
 * migration. It is refused when it lacks a part that a new workspace of this build has, or holds
 * what this build cannot read. Answers with the paths its database names.
 */
async function opens(data: string, folder: string): Promise<string[]> {
  try {
    onDatabase(folder, isOurs);
    const whole = await inLook(data, (fresh) => inDatabaseOf(fresh, partsOf));
    const has = await inDatabaseOf(folder, partsOf);
    if (!whole.isSubsetOf(has)) throw new BackupRefused("damaged");
    // A phone in the copy may be one the person removed since, so each pairs again.
    await inDatabaseOf(folder, Effect.all([endWorkingRuns, waitForContinue, forgetPhones]));
    await inDatabaseOf(folder, listApplications);
    // Windows writes its own separator into the paths, and every system reads the other one.
    onDatabase(folder, (database) =>
      database.exec(
        "UPDATE applications SET workspace_dir = replace(workspace_dir, char(92), '/')",
      ),
    );
    return onDatabase(folder, pathsIn);
  } catch (error) {
    throw asRefusal(error);
  }
}

export interface Backup {
  readonly folder: string;
  readonly applications: number;
  readonly missing: number;
}

/**
 * Reads the workspace copied in `chosen`, or refuses it. SQLite writes beside a database it
 * reads, so it is given a copy in `data` and the person's backup stays as it was.
 */
export async function readBackup(data: string, chosen: string): Promise<Backup> {
  const folder = await realpath(chosen);
  const files = await databaseFilesIn(folder);
  const present = await realpath(join(data, WORKSPACE));
  if (isSameOrInside(present, folder) || isSameOrInside(folder, present))
    throw new BackupRefused("inUse");
  return inLook(data, async (look) => {
    for (const name of files) await copyOne(join(folder, name), join(look, name));
    const paths = await opens(data, look);
    const applications = (await inDatabaseOf(look, listApplications)).length;
    const missing = paths.filter((path) => !isThere(folder, path)).length;
    return { folder, applications, missing };
  });
}

// What a workspace holds beside its database once the app worked with it.
const WORK = ["applications", "attachments", "cvs", HELD_JOURNAL, HELD_UNSURE];

/** Whether the workspace in `folder` has work that only its database names, or that a start clears. */
const holdsWork = (folder: string): boolean =>
  WORK.some((name) => existsSync(join(folder, name))) || holdsWhole(folder);

/**
 * Refuses the workspace in `folder` when a newer build changed its database, which this one would
 * open and misread, or when its database is as new beside work of the person. A crash can take the
 * side file that held all of it. It only reads, so nothing of the workspace changes.
 */
export function refuseNewer(folder: string): void {
  if (!existsSync(join(folder, DATABASE_FILE))) return;
  const database = new DatabaseSync(join(folder, DATABASE_FILE), { readOnly: true });
  try {
    if (!hasMigrations(database)) {
      if (holdsWork(folder)) throw new BackupRefused("damaged", isBlank(database));
      return;
    }
    // A number may be left out of the list, so neither its length nor the newest number tells.
    if (migrationsIn(database).some((name) => !MIGRATION_NAMES.includes(name)))
      throw new BackupRefused("otherVersion");
  } finally {
    database.close();
  }
}

/**
 * What became of the database of the workspace in `folder`, when it is gone or its file is empty and
 * other files of the workspace are there.
 */
function lostDatabase(folder: string): "missing" | "damaged" | undefined {
  const database = statSync(join(folder, DATABASE_FILE), { throwIfNoEntry: false });
  // SQLite takes an empty file for a new database.
  if (database !== undefined && database.size > 0) return undefined;
  if (!existsSync(join(folder, `${DATABASE_FILE}-wal`)) && !holdsWork(folder)) return undefined;
  return database === undefined ? "missing" : "damaged";
}

/**
 * Refuses the workspace in `folder` when its database is gone and its files are not. A start would
 * make a new one among them, and take out the CVs that it does not name.
 */
export function refuseLost(folder: string): void {
  if (lostDatabase(folder) !== undefined) throw new BackupRefused("damaged", true);
}

/**
 * How the workspace is at fault: its file can't be read, its file is gone, this build can't use what
 * is in a file that can be read, or a newer build wrote it.
 */
export type WorkspaceTrouble = "damaged" | "missing" | "misread" | "newer";

/**
 * What is wrong with the workspace in `data` that a start failed on with `cause`, or undefined when
 * it is not at fault. Only the box of a failed start asks, so what keeps it from reading the
 * workspace is no failure of its own here: the start's is logged. It reads a copy, as `readBackup`
 * does, unless the start refused the workspace for a reason that a second look would hide.
 */
export async function workspaceTrouble(
  data: string,
  cause?: unknown,
): Promise<WorkspaceTrouble | undefined> {
  if (cause instanceof BackupRefused && cause.reason === "otherVersion") return "newer";
  const folder = join(data, WORKSPACE);
  try {
    const lost = lostDatabase(folder);
    if (lost !== undefined) return lost;
    // The start found a database as new beside work, which opens well in a copy.
    if (cause instanceof BackupRefused && cause.unreadable) return "damaged";
    const files = await databaseFilesIn(folder);
    await inLook(data, async (look) => {
      for (const name of files) await copyOne(join(folder, name), join(look, name));
      await opens(data, look);
    });
  } catch (error) {
    if (!(error instanceof BackupRefused)) return undefined;
    if (error.reason === "damaged") return error.unreadable ? "damaged" : "misread";
    if (error.reason === "otherVersion") return "newer";
    // The start refused what has tables and no list of its migrations, which a copy can take from.
    return cause instanceof BackupRefused && cause.reason === "damaged" ? "misread" : undefined;
  }
  return undefined;
}

/**
 * Copies the workspace in `folder` into `data`, ready for the next start to use, once this build
 * has opened the copy. Until then nothing of the present workspace changes.
 */
export async function stageBackup(data: string, folder: string, time: string): Promise<void> {
  const staged = join(data, `workspace-restoring-${time}`);
  const half = `${staged}.part`;
  try {
    await databaseFilesIn(folder);
    // A download still coming when the copy was made is no part of the workspace.
    await copyFolder(folder, half, new Set(["downloading", `${DATABASE_FILE}-shm`]));
    await opens(data, half);
    await rename(half, staged);
  } catch (error) {
    await rm(half, { recursive: true, force: true });
    throw error;
  }
}

/** A name like `folder` that nothing has yet. */
export function free(folder: string, count = 2): string {
  if (!existsSync(folder)) return folder;
  const next = `${folder}-${String(count)}`;
  return existsSync(next) ? free(folder, count + 1) : next;
}

/** The name of the folder set aside for a restored workspace no start has worked with yet. */
function triedAside(data: string): string | undefined {
  try {
    const name = readFileSync(join(data, TRIED), "utf8");
    return ASIDE.test(name) ? name : undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/**
 * Whether the workspace in `data` is one just restored, which no start has worked with yet. The box
 * of a failed start asks, and the start that worked. A folder it cannot read may be why a start
 * failed, and the box says that, so it is no failure of its own here.
 */
export function isRestoreTried(data: string): boolean {
  try {
    return triedAside(data) !== undefined;
  } catch (error) {
    if (isFileError(error)) return false;
    throw error;
  }
}

/** Keeps the restored workspace in `data`, once a start has worked with it. */
export const keepRestored = (data: string): void => removeFilesSync([join(data, TRIED)]);

/**
 * Ends a restore that did not work out. The workspace to be set aside as `name` gets its place
 * back, or keeps it where it never moved. The restored one is in that place, or still `staged`,
 * and `undone` hears where it is kept.
 */
async function putBack(
  data: string,
  name: string,
  staged: string | undefined,
  undone: (kept: string) => void,
): Promise<void> {
  const [folder, aside] = [join(data, WORKSPACE), join(data, name)];
  if (existsSync(aside) || staged !== undefined) {
    const restored = join(data, staged ?? WORKSPACE);
    const failed = join(data, `workspace-restore-failed-${ASIDE.exec(name)?.[1] ?? ""}`);
    const kept = existsSync(restored) ? free(failed) : failed;
    if (existsSync(restored)) await rename(restored, kept);
    if (existsSync(aside)) await rename(aside, folder);
    undone(kept);
  }
  keepRestored(data);
}

/**
 * The workspace's folder in `data`. When the person chose a copy to restore, the present workspace
 * moves aside first and the copy takes its place. When a start could not make both moves, or never
 * got to `keepRestored`, the next one opens the workspace of before, and `undone` hears where the
 * restored one is. `swaps` is called right before another workspace takes the place of the one there.
 */
export async function workspaceFolder(
  data: string,
  undone: (kept: string) => void = () => undefined,
  swaps: () => void = () => undefined,
): Promise<string> {
  const folder = join(data, WORKSPACE);
  const names = await readdir(data);
  for (const name of names.filter((each) => HALF_COPIED.test(each) || LOOK.test(each)))
    await rm(join(data, name), { recursive: true, force: true });
  const [staged, ...older] = names
    .filter((name) => STAGED.test(name))
    .toSorted()
    .toReversed();
  // Only the copy chosen last is used, so the workspace set aside is always the one that was open.
  for (const name of older) await rm(join(data, name), { recursive: true, force: true });
  const tried = triedAside(data);
  const moved = tried !== undefined && existsSync(folder) && existsSync(join(data, tried));
  if (tried !== undefined && (staged === undefined || !moved)) {
    if (existsSync(join(data, tried))) swaps();
    await putBack(data, tried, staged, undone);
    return folder;
  }
  if (staged === undefined) return folder;
  swaps();
  if (existsSync(folder)) {
    const aside = free(asideOf(data, STAGED.exec(staged)?.[1] ?? ""));
    await writePrivateFile(join(data, TRIED), basename(aside), { flush: true });
    await rename(folder, aside);
  }
  await rename(join(data, staged), folder);
  return folder;
}
