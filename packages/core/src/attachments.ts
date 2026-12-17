// The AI provider receives attachments. Keep and share them only once the job, route and site
// are ready (Question 68). For documents only the extracted text leaves the desktop reader.
import { constants, mkdirSync } from "node:fs";
import { type FileHandle, lstat, open, readFile, realpath } from "node:fs/promises";
import { join, relative } from "node:path";
import { Data, Effect, Option, Scheduler, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { statusOf } from "./applications.ts";
import { readyForCv } from "./fit.ts";
import { keepMessage, toldMessages } from "./messages.ts";
import {
  DOCUMENT_TEXT_MAX,
  documentKind,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PictureKind,
  pictureKind,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "./picture-kind.ts";
import { isMissing, removeFilesSync, writePrivateFileSync } from "./private-file.ts";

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
const StoredKind = Schema.Union([PictureKind, Schema.Literal("txt")]);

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
    const { bytes } = file;
    const kind = pictureKind(bytes);
    if (kind === null) return yield* new PictureRefused({ reason: "kind", picture: name });
    return { name, size, bytes, kind, characters: 0 };
  });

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
        SELECT COUNT(*) AS count, COALESCE(SUM(a.bytes), 0) AS bytes,
               COALESCE(SUM(a.characters), 0) AS characters
        FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE m.application_id = ${key}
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
export const beforeDocuments = (application: number, files: readonly SentPicture[]) =>
  Effect.gen(function* () {
    yield* statusOf(application);
    if (!(yield* takesPictures(application))) return yield* new PictureRefused({ reason: "early" });
    const batch = [];
    for (const { name, bytes } of files) {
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

/**
 * Keeps the message the person sent about `application` with its attachments, all or none, and
 * gives the message's id. Pictures and extracted text go to a file only the person reads, named by the
 * attachment's id so the name the person supplied never becomes a path.
 */
export const keepPictures = (
  workspace: string,
  application: number,
  text: string,
  pictures: readonly SentAttachment[],
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (pictures.length === 0) return yield* keepMessage(application, text);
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
      const message = yield* keepMessage(application, text);
      // The files are written without a turn of the event loop, as another connection of the app's
      // process that writes meanwhile would hold the process for 5 s, then fail.
      yield* Effect.sync(() => mkdirSync(dir, { recursive: true }));
      for (const { name, kind, bytes, size, characters } of sent) {
        const row = { message_id: message, name, kind, bytes: size, characters };
        const [added] = yield* sql<{ id: number }>`
          INSERT INTO attachments ${sql.insert(row)} RETURNING id
        `;
        if (added === undefined) return yield* Effect.die(new Error("No id for a picture"));
        const file = fileOf(dir, added.id, kind);
        written.push(file);
        yield* Effect.sync(() => writePrivateFileSync(file, bytes));
      }
      return message;
    });
    // A message that is not kept leaves no file of its pictures. They go while the transaction
    // still holds the store, so the next message, which takes the same ids, writes after them.
    const undo = Effect.sync(() => removeFilesSync(written));
    // No other fiber runs from its start to its end, as one let in once this fiber's budget of
    // steps ran out could write on another connection.
    return yield* sql
      .withTransaction(keeping.pipe(Effect.onError(() => undo)))
      .pipe(Effect.provideService(Scheduler.PreventSchedulerYield, true));
  });

// A newer version may have saved a kind this one can name but cannot open.
const Row = Schema.Struct({ id: Schema.Int, name: Schema.String, kind: Schema.String });
const knownKind = Schema.is(StoredKind);
const isPicture = Schema.is(PictureKind);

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
 * The attachments the next turn of `application` reads: every one the person sent, the first first,
 * or none while the job, its route or its site is not ready, as after the person took their yes
 * to the site back. An attachment whose file the person took out of the folder is left out.
 */
const toldAttachments = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const dir = yield* picturesFolder(workspace, application);
    const pictures: ToldPicture[] = [];
    const documents: ToldDocument[] = [];
    if (dir === null) return { pictures, documents };
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT a.id, a.name, a.kind FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE m.application_id = ${key} ORDER BY a.id
      `,
    });
    const rows = yield* findAll(application);
    for (const { id, name, kind } of rows) {
      if (!knownKind(kind)) continue;
      const path = fileOf(dir, id, kind);
      if (kind === "txt") {
        const text = yield* Effect.promise(() => documentText(workspace, path));
        if (text !== null) documents.push({ name, text });
      } else {
        const bytes = yield* Effect.promise(() => fileBytes(path));
        if (bytes !== null) pictures.push({ name, kind, bytes });
      }
    }
    return { pictures, documents };
  });

export const toldPictures = (workspace: string, application: number) =>
  Effect.map(toldAttachments(workspace, application), ({ pictures }) => pictures);

const Sent = Schema.Struct({ id: Schema.Int, text: Schema.String, sentAt: Schema.String });
const Named = Schema.Struct({ message: Schema.Int, ...Row.fields, size: Schema.Int });

/**
 * The messages the person sent about `application` as its feed shows them, the first first, each
 * with file names and sizes. The feed needs no document text.
 */
export const shownMessages = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* statusOf(application);
    const sent = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Sent,
      execute: (key) => sql`
        SELECT id, text, sent_at AS sentAt FROM messages WHERE application_id = ${key} ORDER BY id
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
    return (yield* sent(application)).map(({ id: message, text, sentAt }) => {
      const attached = files.filter((file) => file.message === message);
      const pictures = attached
        .filter(({ kind }) => isPicture(kind))
        .map(({ id, name }) => ({ id, name }));
      const documents = attached
        .filter(({ kind }) => kind === "txt")
        .map(({ id, name, size }) => ({ id, name, size }));
      const otherFiles = attached
        .filter(({ kind }) => !knownKind(kind))
        .map(({ id, name }) => ({ id, name }));
      return {
        text,
        sentAt,
        pictures,
        ...(documents.length ? { documents } : {}),
        ...(otherFiles.length ? { otherFiles } : {}),
      };
    });
  });

async function readText(file: FileHandle) {
  // A UTF-16 unit needs at most three UTF-8 bytes. Allow a BOM and one byte to detect overflow.
  const bytes = new Uint8Array(DOCUMENT_TEXT_MAX * 3 + 4);
  let used = 0;
  while (used < bytes.length) {
    const { bytesRead } = await file.read(bytes, used, bytes.length - used, null);
    if (bytesRead === 0) break;
    used += bytesRead;
  }
  if (used === bytes.length) throw new Error("Invalid document length");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, used));
  if (!text.trim() || text.length > DOCUMENT_TEXT_MAX) throw new Error("Invalid document length");
  return text;
}

async function documentText(workspace: string, path: string) {
  try {
    const expected = join(await realpath(workspace), relative(workspace, path));
    const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
    const file = await open(expected, flags);
    try {
      // Check the handle we will read against the name in the workspace after opening it.
      const current = await file.stat();
      if (!current.isFile() || current.nlink !== 1 || (await realpath(expected)) !== expected)
        throw new Error("Document is a link or special file");
      const seen = await lstat(expected);
      if (!seen.isFile() || current.dev !== seen.dev || current.ino !== seen.ino)
        throw new Error("Document changed while opening");
      return await readText(file);
    } finally {
      await file.close();
    }
  } catch (error) {
    if (isMissing(error)) return null;
    if (error instanceof Error && "code" in error && error.code === "ELOOP")
      throw new Error("Document is a link", { cause: error });
    throw error;
  }
}

/** The extracted text of one sent file. A picture or another application's file has no preview here. */
export const shownDocument = (workspace: string, application: number, id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (key) => sql`
        SELECT a.id FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE a.id = ${key} AND m.application_id = ${application} AND a.kind = 'txt'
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
        SELECT a.kind FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE a.id = ${key} AND m.application_id = ${application} AND a.kind <> 'txt'
      `,
    });
    const found = yield* find(id);
    if (Option.isNone(found)) return null;
    const { kind } = found.value;
    if (!isPicture(kind)) return null;
    const bytes = yield* Effect.promise(() =>
      fileBytes(fileOf(folderOf(workspace, application), id, kind)),
    );
    return bytes === null ? null : { kind, bytes };
  });

/**
 * What a turn of `application` after the site is confirmed reads of the person's: their messages,
 * and their attachments. A turn before it reads `toldMessages` alone.
 */
export const toldAfterSite = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const told = yield* toldMessages(application);
    const { pictures, documents } = yield* toldAttachments(workspace, application);
    return { ...told, pictures, ...(documents.length ? { documents } : {}) };
  });
