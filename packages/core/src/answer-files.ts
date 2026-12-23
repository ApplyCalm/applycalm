// The files that came with the person's answers on question cards, by name and size. They stand
// apart from attachments.ts, which reads questions.ts, as questions.ts names them here.
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { PictureKind } from "./picture-kind.ts";

/** The kinds a file is kept as: a picture's own, or the text ApplyCalm read from a document. */
export const StoredKind = Schema.Union([PictureKind, Schema.Literal("txt")]);
export const knownKind = Schema.is(StoredKind);
export const isPicture = Schema.is(PictureKind);

/** A kept file. A newer version may have saved a kind this one can name but cannot open. */
export const AttachedRow = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  kind: Schema.String,
  size: Schema.Int,
});

/** The files of one message or answer as the page shows them: by number, name and size. */
export const shownFiles = (attached: readonly (typeof AttachedRow.Type)[]) => {
  const documents = attached
    .filter(({ kind }) => kind === "txt")
    .map(({ id, name, size }) => ({ id, name, size }));
  const otherFiles = attached
    .filter(({ kind }) => !knownKind(kind))
    .map(({ id, name }) => ({ id, name }));
  return {
    pictures: attached.filter(({ kind }) => isPicture(kind)).map(({ id, name }) => ({ id, name })),
    ...(documents.length ? { documents } : {}),
    ...(otherFiles.length ? { otherFiles } : {}),
  };
};

/** The question of an application that a file came with the answer to. */
export interface AnswerOf {
  readonly application_id: number;
  readonly question: number;
}

/** The number the table's own start after (migration 0025). */
const BEFORE_FIRST = 1_000_000_000;

/** Adds the row of a file that came with an answer, and gives its number. */
export const addAnswerFile = (
  sql: SqlClient.SqlClient,
  { application_id, question }: AnswerOf,
  file: { name: string; kind: string; bytes: number; characters: number },
) => sql<{ id: number }>`
  INSERT INTO answer_files (id, application_id, question, name, kind, bytes, characters)
  SELECT COALESCE(MAX(id), ${BEFORE_FIRST}) + 1, ${application_id}, ${question},
         ${file.name}, ${file.kind}, ${file.bytes}, ${file.characters}
  FROM answer_files
  RETURNING id
`;

const AnswerRow = Schema.Struct({ question: Schema.Int, ...AttachedRow.fields });

/** The files kept with the answers of `application`, each with its question's number. */
export const answerFiles = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: AnswerRow,
      execute: (key) => sql`
        SELECT question, id, name, kind, bytes AS size FROM answer_files
        WHERE application_id = ${key} ORDER BY id
      `,
    });
    return yield* findAll(application);
  });

/** Each question of `application` answered with files, and those files as its card shows them. */
export const shownAnswerFiles = (application: number) =>
  Effect.map(answerFiles(application), (rows) =>
    [...Map.groupBy(rows, ({ question }) => question)].map(([question, attached]) => ({
      question,
      ...shownFiles(attached),
    })),
  );
