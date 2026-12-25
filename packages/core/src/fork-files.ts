// The files that came with the person's answers, copied for a fork, which then keeps its own: either
// application can be deleted, and the other loses none (answer-files.ts).
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { addAnswerFile, knownKind } from "./answer-files.ts";
import { folderThere, prepareFolder } from "./attachment-file.ts";
import { folderOf } from "./attachments.ts";
import { isMissing, writePrivateFileSync } from "./private-file.ts";

const Row = Schema.Struct({
  id: Schema.Int,
  question: Schema.Int,
  name: Schema.String,
  kind: Schema.String,
  bytes: Schema.Int,
  characters: Schema.Int,
});

/** The bytes of `file`, or undefined when it is gone or is no plain file. */
function bytesOf(file: string): Uint8Array | undefined {
  try {
    return lstatSync(file).isFile() ? readFileSync(file) : undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/**
 * Copies the files of the answers of `from` whose questions have a number in `numbers`, which is
 * the one of the same question in `to`. A file that is gone keeps its row, so a turn that needs it
 * says so. It waits for nothing, so run it in the transaction that makes `to`.
 */
export const copyAnswerFiles = (
  workspace: string,
  from: number,
  to: number,
  numbers: ReadonlyMap<number, number>,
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
        prepareFolder(workspace, target);
        writePrivateFileSync(join(target, `${String(added)}.${file.kind}`), bytes, "wx");
      });
    }
  });
