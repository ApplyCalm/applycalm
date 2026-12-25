// The files that came with the person's answers, copied for a fork, which then keeps its own: either
// application can be deleted, and the other loses none (answer-files.ts).
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  rmdirSync,
} from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addAnswerFile, knownKind } from "./answer-files.ts";
import { folderThere, prepareFolder } from "./attachment-file.ts";
import { folderOf } from "./attachments.ts";
import { isMissing, removeFilesSync, writePrivateFileSync } from "./private-file.ts";

/** The files and folders a fork made so far, and nothing that was there before it. */
export interface Made {
  readonly files: string[];
  readonly folders: string[];
}

/** Writes `file` anew, and notes it in `made` once it is this fork's. */
export const writeMade = (made: Made, file: string, bytes: Uint8Array) =>
  writePrivateFileSync(file, bytes, "wx", () => made.files.push(file));

/** Takes back what a fork that failed `made`. A folder that holds something else stays. */
export function takeBack(made: Made): void {
  removeFilesSync(made.files.splice(0));
  for (const folder of made.folders.splice(0))
    if (readdirSync(folder).length === 0) rmdirSync(folder);
}

const Row = Schema.Struct({
  id: Schema.Int,
  question: Schema.Int,
  name: Schema.String,
  kind: Schema.String,
  bytes: Schema.Int,
  characters: Schema.Int,
});

const isLink = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ELOOP";

/**
 * Whether `file` is a plain file and the one open as `handle`. One with a second name is refused, as
 * where an answer is read (attachment-file.ts), since its copy would have one name and be read there.
 */
function isOpenAs(file: string, handle: number): boolean {
  const opened = fstatSync(handle);
  // Windows has no O_NOFOLLOW and opens what a link leads to, so the name is read after it.
  const named = lstatSync(file);
  if (!opened.isFile() || opened.nlink !== 1 || !named.isFile()) return false;
  return named.dev === opened.dev && named.ino === opened.ino;
}

/** The bytes of `file`, or undefined when it is gone or is no plain file. */
function bytesOf(file: string): Uint8Array | undefined {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  let handle: number | undefined;
  try {
    handle = openSync(file, flags);
    return isOpenAs(file, handle) ? readFileSync(handle) : undefined;
  } catch (error) {
    if (isMissing(error) || isLink(error)) return undefined;
    throw error;
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}

/**
 * Copies the files of the answers of `from` whose questions have a number in `numbers`, which is
 * the one of the same question in `to`, and notes them in `made`. A file that is gone keeps its
 * row, so a turn that needs it says so. It waits for nothing, so run it in the transaction that
 * makes `to`.
 */
export const copyAnswerFiles = (
  workspace: string,
  { from, to }: { readonly from: number; readonly to: number },
  numbers: ReadonlyMap<number, number>,
  made: Made,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT id, question, name, kind, bytes, characters FROM answer_files
        WHERE application_id = ${key} ORDER BY id
      `,
    });
    const source = folderOf(workspace, from);
    const there = yield* Effect.sync(() => folderThere(workspace, source));
    for (const { id, question, ...file } of yield* findAll(from)) {
      const number = numbers.get(question);
      if (number === undefined) continue;
      const added = yield* addAnswerFile(sql, { application_id: to, question: number }, file).pipe(
        Effect.flatMap(([row]) =>
          row === undefined
            ? Effect.die(new Error("No id for a copied file"))
            : Effect.succeed(row.id),
        ),
      );
      if (!there || !knownKind(file.kind)) continue;
      yield* Effect.sync(() => {
        const bytes = bytesOf(join(source, `${String(id)}.${file.kind}`));
        if (bytes === undefined) return;
        const target = folderOf(workspace, to);
        if (prepareFolder(workspace, target)) made.folders.push(target);
        writeMade(made, join(target, `${String(added)}.${file.kind}`), bytes);
      });
    }
  });
