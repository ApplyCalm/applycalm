// The AI provider receives attachments. Keep and share them only once the job, route and site
// are ready (Question 68). For documents only the extracted text leaves the desktop reader.
import {
  documentText,
  pictureBytes,
  prepareFolder,
  type SetAside,
  setAside,
} from "./attachment-file.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Clock, Data, Effect, Option, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import {
  addAnswerFile,
  type AnswerOf,
  AttachedRow,
  isPicture,
  knownKind,
  shownFiles,
  type StoredKind,
} from "./answer-files.ts";
import { statusOf } from "./applications.ts";
import { withoutCameraNotes } from "./camera-notes.ts";
import { readyForCv } from "./fit.ts";
import { fromColumn, type Written } from "./message-fields.ts";
import { isPersons, MessageRead, readColumns } from "./message-reads.ts";
import { keepMessage, type QueuedMessage, MessageRow, readerOf, takeMessages } from "./messages.ts";
import {
  DOCUMENT_TEXT_MAX,
  documentKind,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  type PictureKind,
  pictureKind,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "./picture-kind.ts";
import { isMissing, removeFilesSync, writePrivateFileSync } from "./private-file.ts";
import { answerQuestion, type WrittenAnswer } from "./questions.ts";
import { append, runsOf } from "./runs.ts";

/** A picture as the person sent it. Its name says nothing of what it is. */
export interface SentPicture {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** A picture as a turn is told it. */
export interface ToldPicture extends SentPicture {
  readonly kind: PictureKind;
}

export interface ToldDocument {
  readonly name: string;
  readonly text: string;
}

export type SentAttachment = SentPicture | (ToldDocument & { readonly size: number });

/**
 * The caller needs to distinguish a file the person can replace from a full application
 * or a site that still needs confirmation.
 */
export class PictureRefused extends Data.TaggedError("PictureRefused")<{
  readonly reason:
    | "kind"
    | "size"
    | "name"
    | "count"
    | "total"
    | "textTotal"
    | "early"
    | "noText"
    | "expanded"
    | "unreadable"
    | "longText";
  /** The name of the file that is the reason. An error's own `name` says what kind it is. */
  readonly picture?: string;
}> {}

const checked = (file: SentAttachment) =>
  Effect.gen(function* () {
    const { name } = file;
    const size = "text" in file ? file.size : file.bytes.length;
    if (name.length > PICTURE_NAME_MAX) return yield* new PictureRefused({ reason: "name" });
    if (size > PICTURE_BYTES_MAX)
      return yield* new PictureRefused({ reason: "size", picture: name });
    if ("text" in file) {
      if (file.text.trim() === "")
        return yield* new PictureRefused({ reason: "noText", picture: name });
      if (file.text.length > DOCUMENT_TEXT_MAX)
        return yield* new PictureRefused({ reason: "longText", picture: name });
      return {
        name,
        size,
        characters: file.text.length,
        kind: "txt" as const,
        bytes: new TextEncoder().encode(file.text),
      };
    }
    const kind = pictureKind(file.bytes);
    if (kind === null) return yield* new PictureRefused({ reason: "kind", picture: name });
    const bytes = withoutCameraNotes(file.bytes, kind);
    return { name, size: bytes.length, bytes, kind, characters: 0 };
  });

/** Every file of `application`: those of the person's messages, and those of their answers. */
const filesOf = (sql: SqlClient.SqlClient, application: number) => sql`
  SELECT a.id, a.name, a.kind, a.bytes, a.characters
  FROM attachments a JOIN messages m ON m.id = a.message_id
  WHERE m.application_id = ${application}
  UNION ALL
  SELECT id, name, kind, bytes, characters FROM answer_files WHERE application_id = ${application}
`;

const Held = Schema.Struct({ count: Schema.Int, bytes: Schema.Int, characters: Schema.Int });

/** Fails when `application` would hold too many files, or too much, with `more`. */
const room = (
  application: number,
  more: readonly { readonly size: number; readonly characters: number }[],
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Held,
      execute: (key) => sql`
        SELECT COUNT(*) AS count, COALESCE(SUM(bytes), 0) AS bytes,
               COALESCE(SUM(characters), 0) AS characters
        FROM (${filesOf(sql, key)})
      `,
    });
    const held = yield* find(application);
    if (held.count + more.length > PICTURES_MAX) yield* new PictureRefused({ reason: "count" });
    const size = more.reduce((sum, file) => sum + file.size, held.bytes);
    if (size > PICTURES_BYTES_MAX) yield* new PictureRefused({ reason: "total" });
    const characters = more.reduce((sum, file) => sum + file.characters, held.characters);
    if (characters > DOCUMENT_TEXT_MAX) yield* new PictureRefused({ reason: "textTotal" });
  });

const fileOf = (dir: string, id: number, kind: typeof StoredKind.Type) =>
  join(dir, `${id}.${kind}`);

/**
 * The folder of the attachments of `application` in `workspace`. It is outside the application's own
 * folder, any file of which the upload tool may put in a form of a confirmed site (ARCHITECTURE
 * §4): whether an attachment may go there is the owner's to say.
 */
export const folderOf = (workspace: string, application: number) =>
  join(workspace, "attachments", String(application));

/** Whether a message of `application` may hold a file, and a turn of it be told one. */
export const takesPictures = readyForCv;

// Reject a batch that cannot fit before opening a document. The transaction repeats
// these checks because a site or the space left may change during a read.
export const beforeDocuments = (application: number, files: readonly SentAttachment[]) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    if (!(yield* takesPictures(application))) return yield* new PictureRefused({ reason: "early" });
    const batch = [];
    for (const file of files) {
      if ("text" in file) {
        batch.push({ ...file, kind: "txt" as const, characters: file.text.length });
        continue;
      }
      const { name, bytes } = file;
      const kind = documentKind(bytes);
      if (kind === "locked")
        return yield* new PictureRefused({ reason: "unreadable", picture: name });
      if (kind === null && pictureKind(bytes) === null)
        return yield* new PictureRefused({ reason: "kind", picture: name });
      batch.push({ name, bytes, kind, size: bytes.length, characters: 0 });
    }
    yield* room(application, batch);
    return batch;
  });

/** The folder of the attachments of `application`, or null before it is ready for one. */
const picturesFolder = (workspace: string, application: number) =>
  Effect.gen(function* () {
    if (!(yield* takesPictures(application))) return null;
    return folderOf(workspace, application);
  });

/** The columns that name what a file came with: a message, or the answer to a question. */
type Owner = { readonly message_id: number } | AnswerOf;

interface Stored {
  readonly name: string;
  readonly kind: typeof StoredKind.Type;
  readonly bytes: number;
  readonly characters: number;
}

/** Adds the row of a file that came with `owner`, and gives its number. */
const addRow = (sql: SqlClient.SqlClient, owner: Owner, file: Stored) =>
  "question" in owner
    ? addAnswerFile(sql, owner, file)
    : sql<{ id: number }>`
        INSERT INTO attachments ${sql.insert({ ...owner, ...file })} RETURNING id
      `;

/**
 * Keeps `pictures` with what they came with, which `keepOwner` keeps, all or none. Each goes to a
 * file only the person reads, named by the attachment's id, so the name the person supplied never
 * becomes a path.
 */
const keepFiles = <O extends Owner, E, R>(
  workspace: string,
  application: number,
  pictures: readonly SentAttachment[],
  keepOwner: Effect.Effect<O, E, R>,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const written: string[] = [];
    // Whether it is ready is asked inside the transaction, so a yes to the site that the person
    // takes back meanwhile comes wholly before the message or wholly after it.
    const keeping = Effect.gen(function* () {
      yield* statusOf(application);
      const dir = yield* picturesFolder(workspace, application);
      if (dir === null) return yield* new PictureRefused({ reason: "early" });
      // More than an application may hold are refused before any of them is read.
      if (pictures.length > PICTURES_MAX) return yield* new PictureRefused({ reason: "count" });
      const sent = yield* Effect.forEach(pictures, checked);
      yield* room(application, sent);
      const owner = yield* keepOwner;
      // The files are written without a turn of the event loop, as another connection of the app's
      // process that writes meanwhile would hold the process for 5 s, then fail.
      yield* Effect.sync(() => prepareFolder(workspace, dir));
      for (const { name, kind, bytes, size, characters } of sent) {
        const [added] = yield* addRow(sql, owner, { name, kind, bytes: size, characters });
        if (added === undefined) return yield* Effect.die(new Error("No id for a picture"));
        const file = fileOf(dir, added.id, kind);
        yield* Effect.sync(() => writePrivateFileSync(file, bytes, "wx", () => written.push(file)));
      }
      return owner;
    });
    // Undo a failed write while the transaction still holds the store. SQLite can also
    // refuse COMMIT itself. Each path belongs to this send and is removed at most once.
    const undo = Effect.sync(() => removeFilesSync(written.splice(0)));
    // No other fiber runs from its start to its end, as one let in once this fiber's budget of
    // steps ran out could write on another connection.
    return yield* sql.withTransaction(keeping.pipe(Effect.onError(() => undo))).pipe(
      Effect.onError(() => undo),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
  });

/**
 * Keeps the message the person sent about `application` with its attachments, all or none, and
 * gives the message's id.
 */
export const keepPictures = (
  workspace: string,
  application: number,
  said: string | Written,
  pictures: readonly SentAttachment[],
) => {
  const message = keepMessage(application, said);
  if (pictures.length === 0) return message;
  const owner = Effect.map(message, (id) => ({ message_id: id }));
  return Effect.map(
    keepFiles(workspace, application, pictures, owner),
    ({ message_id }) => message_id,
  );
};

/** Keeps the person's words on a question card as `answerQuestion` does, with files, all or none. */
export const answerWithFiles = (
  workspace: string,
  application: number,
  given: WrittenAnswer,
  files: readonly SentAttachment[],
) => {
  const answer = answerQuestion(application, given);
  if (files.length === 0) return answer;
  const owner = { application_id: application, question: given.number };
  return Effect.asVoid(keepFiles(workspace, application, files, Effect.as(answer, owner)));
};

/** The bytes of `file`, or null when it is gone. Any other failure to read it rises. */
export async function fileBytes(file: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(file));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/**
 * The files the turn at work for `application` reads, those of messages before those of answers,
 * or none while the job, its route or its site is not ready, as after the person took their yes to
 * the site back. A queued message can still be taken back, so its files wait with it, and the files
 * of a message the person cleared stay out as it does, unless this turn took it. `missing`
 * names those whose file is gone, also when a later one has its name, as pasted pictures share
 * one. A file replaced by a link or another file stops the turn.
 */
const toldAttachments = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const dir = yield* picturesFolder(workspace, application);
    const pictures: ToldPicture[] = [];
    const documents: ToldDocument[] = [];
    const missing: string[] = [];
    if (dir === null) return { pictures, documents, missing };
    const reader = (yield* readerOf(application)) ?? null;
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: AttachedRow,
      execute: (key) => sql`
        SELECT id, name, kind, bytes AS size FROM (${filesOf(sql, key)}) WHERE id NOT IN (
          SELECT a.id FROM attachments a JOIN messages m ON m.id = a.message_id
          WHERE m.application_id = ${key} AND (
            m.read_run IS NULL OR (m.clear_id IS NOT NULL AND m.read_run IS NOT ${reader})
          )
        ) ORDER BY id
      `,
    });
    const rows = yield* findAll(application);
    for (const { id, name, kind } of rows) {
      if (!knownKind(kind)) continue;
      const path = fileOf(dir, id, kind);
      if (kind === "txt") {
        const text = yield* Effect.promise(() => documentText(workspace, path));
        if (text === null) missing.push(name);
        else documents.push({ name, text });
      } else {
        const bytes = yield* Effect.promise(() => pictureBytes(workspace, path));
        if (bytes === null) missing.push(name);
        // An earlier build kept a picture with what its camera wrote.
        else pictures.push({ name, kind, bytes: withoutCameraNotes(bytes, kind) });
      }
    }
    return { pictures, documents, missing };
  });

export const toldPictures = (workspace: string, application: number) =>
  Effect.map(toldAttachments(workspace, application), ({ pictures }) => pictures);

/**
 * Takes back a queued message with its files, both or neither, and says whether it still was one.
 * Once a run took the message, it stays.
 */
export const removeMessage = (workspace: string, application: number, of: QueuedMessage) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const aside: SetAside[] = [];
    const removing = Effect.gen(function* () {
      const queued = yield* sql`
        SELECT id FROM messages WHERE id = ${of.message} AND application_id = ${application}
          AND sent_at = ${of.sentAt} AND read_run IS NULL
      `;
      if (queued.length === 0) return false;
      const files = yield* sql<{ id: number; kind: string }>`
        DELETE FROM attachments WHERE message_id = ${of.message} RETURNING id, kind
      `;
      yield* sql`DELETE FROM messages WHERE id = ${of.message}`;
      const dir = folderOf(workspace, application);
      // A newer version's kind is in no file name this build writes, and goes with the application.
      const known = files.flatMap(({ id, kind }) =>
        knownKind(kind) ? [fileOf(dir, id, kind)] : [],
      );
      // The files leave their names before the rows are gone for good, so one that can't keeps its
      // message. SQLite gives a removed row's number out again, and a file under it would stop that.
      yield* Effect.sync(() => aside.push(setAside(workspace, dir, known)));
      return true;
    });
    // As in `keepFiles`, SQLite can also refuse COMMIT itself.
    const undo = Effect.sync(() => aside.splice(0).forEach(({ restore }) => restore()));
    const removed = yield* sql.withTransaction(removing.pipe(Effect.onError(() => undo))).pipe(
      Effect.onError(() => undo),
      Effect.uninterruptible,
      Effect.provideService(Scheduler.PreventSchedulerYield, true),
    );
    yield* Effect.sync(() => aside.forEach(({ remove }) => remove()));
    return removed;
  });

const Sent = Schema.Struct({ id: Schema.Int, ...MessageRow.fields, ...MessageRead.fields });
const Named = Schema.Struct({ message: Schema.Int, ...AttachedRow.fields });

/**
 * The messages the person sent about `application` as its feed shows them, the first first, each
 * with file names and sizes. The feed needs no document text. A queued one gives the number it is
 * changed or taken back by, and one read gives its run, with when, if it was sent into it.
 */
export const shownMessages = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const sent = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Sent,
      execute: (key) => sql`
        SELECT id, text, sent_at AS sentAt, fields, ${readColumns(sql)}
        FROM messages WHERE application_id = ${key} AND ${isPersons(sql)} ORDER BY id
      `,
    });
    const named = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Named,
      execute: (key) => sql`
        SELECT a.message_id AS message, a.id, a.name, a.kind, a.bytes AS size
        FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE m.application_id = ${key} ORDER BY a.id
      `,
    });
    const files = yield* named(application);
    return (yield* sent(application)).map(({ id: message, text, sentAt, run, ...read }) => ({
      text,
      sentAt,
      ...fromColumn(read.fields),
      ...shownFiles(files.filter((file) => file.message === message)),
      ...(run === null ? { queued: message } : {}),
      ...(run ? { run } : {}),
      ...(read.steeredAt === null ? {} : { steeredAt: read.steeredAt }),
      ...(read.clear === null ? {} : { clear: read.clear }),
    }));
  });

/** The extracted text of one sent file. A picture or another application's file has no preview here. */
export const shownDocument = (workspace: string, application: number, id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (key) => sql`
        SELECT id FROM (${filesOf(sql, application)}) WHERE id = ${key} AND kind = 'txt'
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return null;
    const file = fileOf(folderOf(workspace, application), found.value.id, "txt");
    return yield* Effect.promise(() => documentText(workspace, file));
  });

/**
 * Picture `id` for the person's own page, or null when it is no picture of `application` or its
 * file is gone. It is theirs to see whether or not a turn is told it.
 */
export const shownPicture = (workspace: string, application: number, id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ kind: Schema.String }),
      execute: (key) => sql`
        SELECT kind FROM (${filesOf(sql, application)}) WHERE id = ${key} AND kind <> 'txt'
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return null;
    const { kind } = found.value;
    if (!isPicture(kind)) return null;
    const bytes = yield* Effect.promise(() =>
      pictureBytes(workspace, fileOf(folderOf(workspace, application), id, kind)),
    );
    return bytes === null ? null : { kind, bytes };
  });

/**
 * What a turn of `application` after the site is confirmed reads of the person's: their messages,
 * and their attachments. Its run takes the queued messages. A turn before it takes them alone.
 */
export const toldAfterSite = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const told = yield* takeMessages(application);
    const { pictures, documents, missing } = yield* toldAttachments(workspace, application);
    return {
      ...told,
      pictures,
      ...(documents.length ? { documents } : {}),
      ...(missing.length ? { missingFiles: missing } : {}),
    };
  });

/**
 * Notes on the last run of `application` that its turn works without `files`, and answers whether
 * it did: the feed says so once, until other files are missing.
 */
export const noteMissingFiles = (application: number, files: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const runs = yield* runsOf(application);
      const said = runs
        .flatMap((run) => run.events)
        .findLast((event) => event.kind === "missingFiles");
      const last = runs.at(-1);
      const same =
        said?.kind === "missingFiles" && JSON.stringify(said.files) === JSON.stringify(files);
      if (last === undefined || same) return false;
      const at = new Date(yield* Clock.currentTimeMillis).toISOString();
      yield* append(last.id, [{ kind: "missingFiles", files, at }]);
      return true;
    });
    return yield* sql.withTransaction(noting);
  });
