// Puts a copy of a workspace in place of the present one (PRD §5). The copy is made and opened
// while the app runs, and takes the workspace's place as the app starts, before anything opens the
// database. The workspace of before moves aside under a dated name, and nothing here deletes it.
import { constants, existsSync } from "node:fs";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readdir,
  realpath,
  rename,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_FILE, MIGRATION_NAMES, storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import type { BackupTrouble } from "../shared/backup.ts";
import { isSameOrInside } from "./workspace-export.ts";

const WORKSPACE = "workspace";
const STAGED = /^workspace-restoring-(\d{8}-\d{6})$/;
const HALF_COPIED = /^workspace-restoring-\d{8}-\d{6}\.part$/;
const DATABASE_FILES = [DATABASE_FILE, `${DATABASE_FILE}-wal`];

/** Where the workspace in `data` moves to when the copy staged at `time` takes its place. */
export const asideOf = (data: string, time: string) =>
  join(data, `workspace-before-restore-${time}`);

/** A folder that cannot be used as a workspace. */
export class BackupRefused extends Error {
  readonly reason: BackupTrouble;
  constructor(reason: BackupTrouble) {
    super(`The folder cannot be used as a workspace: ${reason}`);
    this.reason = reason;
  }
}

const Migrations = Schema.Array(Schema.Struct({ id: Schema.Int, name: Schema.String }));
const readMigrations = Schema.decodeUnknownSync(Migrations);
const readCount = Schema.decodeUnknownSync(Schema.Struct({ count: Schema.Int }));
const readPaths = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ path: Schema.String })));
const readSound = Schema.decodeUnknownSync(Schema.Struct({ quick_check: Schema.String }));
// SQLite's own numbers for a file it finds broken, and for one that is no database.
const isBroken = (error: unknown) =>
  error instanceof Error && "errcode" in error && (error.errcode === 11 || error.errcode === 26);

const named = (id: number, name: string) => `${String(id).padStart(4, "0")}_${name}`;

/** Whether the database has exactly the first migrations this build knows, so the rest can run. */
function madeByKnownBuild(database: DatabaseSync): boolean {
  const table = "SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'effect_sql_migrations'";
  if (readCount(database.prepare(table).get()).count === 0) throw new BackupRefused("notWorkspace");
  const all = "SELECT migration_id AS id, name FROM effect_sql_migrations ORDER BY migration_id";
  const ran = readMigrations(database.prepare(all).all());
  return ran.length > 0 && ran.every(({ id, name }, at) => named(id, name) === MIGRATION_NAMES[at]);
}

const tableIn = (database: DatabaseSync, name: string) =>
  database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
  undefined;

/** Every path in the workspace that the database names: each application's folder and each file. */
function pathsIn(database: DatabaseSync): string[] {
  const folders = "SELECT workspace_dir AS path FROM applications WHERE workspace_dir IS NOT NULL";
  const files = `
    SELECT 'attachments/' || m.application_id || '/' || a.id || '.' || a.kind AS path
    FROM attachments a JOIN messages m ON m.id = a.message_id
  `;
  return [
    ...(tableIn(database, "applications") ? readPaths(database.prepare(folders).all()) : []),
    ...(tableIn(database, "attachments") ? readPaths(database.prepare(files).all()) : []),
  ].map(({ path }) => path);
}

function readDatabase(file: string) {
  const database = new DatabaseSync(file);
  try {
    if (readSound(database.prepare("PRAGMA quick_check(1)").get()).quick_check !== "ok")
      throw new BackupRefused("damaged");
    if (!madeByKnownBuild(database)) throw new BackupRefused("otherVersion");
    const applications = tableIn(database, "applications")
      ? readCount(database.prepare("SELECT COUNT(*) AS count FROM applications").get()).count
      : 0;
    return { applications, paths: pathsIn(database) };
  } catch (error) {
    throw isBroken(error) ? new BackupRefused("damaged") : error;
  } finally {
    database.close();
  }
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

/** Copies `from` into the new folder `to`. A workspace holds no links, so one is refused. */
async function copyFolder(from: string, to: string, leave: ReadonlySet<string>): Promise<void> {
  await mkdir(to, { mode: 0o700 });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    if (leave.has(entry.name)) continue;
    const [source, target] = [join(from, entry.name), join(to, entry.name)];
    if (entry.isDirectory()) await copyFolder(source, target, new Set());
    else if (entry.isFile()) await copyOne(source, target);
    else throw new BackupRefused("notWorkspace");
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
  const entries = await readdir(folder, { withFileTypes: true });
  const files = entries.filter((entry) => DATABASE_FILES.includes(entry.name));
  if (!files.some((entry) => entry.name === DATABASE_FILE && entry.isFile()))
    throw new BackupRefused("notWorkspace");
  const present = await realpath(join(data, WORKSPACE));
  if (isSameOrInside(present, folder) || isSameOrInside(folder, present))
    throw new BackupRefused("inUse");
  const look = await mkdtemp(join(data, "backup-look-"));
  try {
    for (const { name } of files) await copyOne(join(folder, name), join(look, name));
    const { applications, paths } = readDatabase(join(look, DATABASE_FILE));
    // The upload tool reads an application's folder, so none may lie outside the workspace.
    if (paths.some((path) => !isSameOrInside(folder, join(folder, path))))
      throw new BackupRefused("damaged");
    const missing = paths.filter((path) => !existsSync(join(folder, path))).length;
    return { folder, applications, missing };
  } finally {
    await rm(look, { recursive: true, force: true });
  }
}

/** Opens the workspace in `folder` as a start does, with every migration, and closes it again. */
const opens = (folder: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`SELECT COUNT(*) FROM applications`;
    }).pipe(Effect.provide(storageLayer(folder)), Effect.scoped),
  );

/**
 * Copies the workspace in `folder` into `data`, ready for the next start to use, once this build
 * has opened the copy. Until then nothing of the present workspace changes.
 */
export async function stageBackup(data: string, folder: string, time: string): Promise<void> {
  const staged = join(data, `workspace-restoring-${time}`);
  const half = `${staged}.part`;
  try {
    // A download still coming when the copy was made is no part of the workspace.
    await copyFolder(folder, half, new Set(["downloading", `${DATABASE_FILE}-shm`]));
    readDatabase(join(half, DATABASE_FILE));
    await opens(half);
    await rename(half, staged);
  } catch (error) {
    await rm(half, { recursive: true, force: true });
    throw error;
  }
}

/** A name like `folder` that nothing has yet. */
function free(folder: string, count = 2): string {
  if (!existsSync(folder)) return folder;
  const next = `${folder}-${String(count)}`;
  return existsSync(next) ? free(folder, count + 1) : next;
}

/**
 * The workspace's folder in `data`. When the person chose a copy to restore, the present workspace
 * moves aside first and the copy takes its place. A start cut off between the two finds no
 * workspace and ends the work.
 */
export async function workspaceFolder(data: string): Promise<string> {
  const folder = join(data, WORKSPACE);
  const names = await readdir(data);
  for (const name of names.filter(
    (each) => HALF_COPIED.test(each) || each.startsWith("backup-look-"),
  ))
    await rm(join(data, name), { recursive: true, force: true });
  const staged = names.filter((name) => STAGED.test(name)).toSorted();
  for (const name of staged) {
    const time = STAGED.exec(name)?.[1] ?? "";
    if (existsSync(folder)) await rename(folder, free(asideOf(data, time)));
    await rename(join(data, name), folder);
  }
  return folder;
}
