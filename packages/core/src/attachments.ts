// The pictures the person attaches to a message in an application's message box, as T3 Code's
// composer takes them (docs/T3_FEATURES.md §3). A picture goes to the AI provider, so one is kept,
// and a turn is told of one, only once the job, its route and its site are ready: no turn before
// the person confirmed the site reads one (PROGRESS, Questions 68).
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Data, Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";
import { statusOf } from "./applications.ts";
import { readyForCv } from "./fit.ts";
import { keepMessage, toldMessages } from "./messages.ts";
import { isMissing, writePrivateFile } from "./private-file.ts";

export const PictureKind = Schema.Literals(["gif", "jpeg", "png", "webp"]);
export type PictureKind = typeof PictureKind.Type;

/** The most bytes of one picture, which is T3 Code's limit for an image. */
export const PICTURE_BYTES_MAX = 10 * 1024 * 1024;
/** The most characters of a picture's name, as of a file's the CV import takes. */
export const PICTURE_NAME_MAX = 255;
// Each turn is a new thread, so it is sent every picture of its application again. These two keep
// that small, and are ApplyCalm's own.
export const PICTURES_BYTES_MAX = 20 * 1024 * 1024;
export const PICTURES_MAX = 20;

/** A picture as the person sent it. Its name says nothing of what it is. */
export interface SentPicture {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** A picture as a turn is told it. */
export interface ToldPicture extends SentPicture {
  readonly kind: PictureKind;
}

/**
 * Why a message's pictures were not kept: one is no picture by its bytes, too large or named too
 * long, the application would hold too many or too much, or it is too early for one.
 */
export class PictureRefused extends Data.TaggedError("PictureRefused")<{
  readonly reason: "kind" | "size" | "name" | "count" | "total" | "early";
  readonly name?: string;
}> {}

const starts = (bytes: Uint8Array, head: readonly number[], at = 0) =>
  head.every((byte, index) => bytes[at + index] === byte);
const GIF = [0x47, 0x49, 0x46, 0x38];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/** The kind of picture `bytes` start as, or null for anything else. Only its first bytes are read. */
export function pictureKind(bytes: Uint8Array): PictureKind | null {
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (starts(bytes, GIF) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61)
    return "gif";
  if (starts(bytes, RIFF) && starts(bytes, WEBP, 8)) return "webp";
  return null;
}

const checked = ({ name, bytes }: SentPicture) =>
  Effect.gen(function* () {
    if (name.length > PICTURE_NAME_MAX) return yield* new PictureRefused({ reason: "name" });
    if (bytes.length > PICTURE_BYTES_MAX)
      return yield* new PictureRefused({ reason: "size", name });
    const kind = pictureKind(bytes);
    if (kind === null) return yield* new PictureRefused({ reason: "kind", name });
    return { name, bytes, kind };
  });

const Held = Schema.Struct({ count: Schema.Int, bytes: Schema.Int });

/** Fails when `application` would hold too many pictures, or too much, with `more`. */
const room = (application: number, more: readonly SentPicture[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOne({
      Request: Schema.Int,
      Result: Held,
      execute: (key) => sql`
        SELECT COUNT(*) AS count, COALESCE(SUM(a.bytes), 0) AS bytes
        FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE m.application_id = ${key}
      `,
    });
    const held = yield* find(application);
    if (held.count + more.length > PICTURES_MAX) yield* new PictureRefused({ reason: "count" });
    const size = more.reduce((sum, { bytes }) => sum + bytes.length, held.bytes);
    if (size > PICTURES_BYTES_MAX) yield* new PictureRefused({ reason: "total" });
  });

const fileOf = (dir: string, id: number, kind: PictureKind) => join(dir, `${id}.${kind}`);

/**
 * The folder of the pictures of `application` in `workspace`, or null before it is ready for one.
 * It is outside the application's own folder, any file of which the upload tool may put in a form
 * of a confirmed site (ARCHITECTURE §4): whether a picture may go there is the owner's to say.
 */
const picturesFolder = (workspace: string, application: number) =>
  Effect.gen(function* () {
    if (!(yield* readyForCv(application))) return null;
    return join(workspace, "attachments", String(application));
  });

/**
 * Keeps the message the person sent about `application` with its `pictures`, all or none, and
 * gives the message's id. Each picture's bytes go to a file only the person reads, named by the
 * picture's id, never by the name the person's file had. With no picture it is any message.
 */
export const keepPictures = (
  workspace: string,
  application: number,
  text: string,
  pictures: readonly SentPicture[],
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
      yield* Effect.promise(() => mkdir(dir, { recursive: true }));
      for (const { name, kind, bytes } of sent) {
        const row = { message_id: message, name, kind, bytes: bytes.length };
        const [added] = yield* sql<{ id: number }>`
          INSERT INTO attachments ${sql.insert(row)} RETURNING id
        `;
        if (added === undefined) return yield* Effect.die(new Error("No id for a picture"));
        const file = fileOf(dir, added.id, kind);
        written.push(file);
        yield* Effect.promise(() => writePrivateFile(file, bytes));
      }
      return message;
    });
    // A message that is not kept leaves no file of its pictures. They go while the transaction
    // still holds the store, so the next message, which takes the same ids, writes after them.
    const undo = Effect.promise(() =>
      Promise.all(written.map((file) => rm(file, { force: true }))),
    );
    return yield* sql.withTransaction(keeping.pipe(Effect.onError(() => undo)));
  });

const Row = Schema.Struct({ id: Schema.Int, name: Schema.String, kind: PictureKind });

/** The bytes of `file`, or null when it is gone. Any other failure to read it rises. */
async function fileBytes(file: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(file));
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/**
 * The pictures the next turn of `application` reads: every one the person sent, the first first,
 * or none while the job, its route or its site is not ready, as after the person took their yes
 * to the site back. A picture whose file the person took out of the folder is left out.
 */
export const toldPictures = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const dir = yield* picturesFolder(workspace, application);
    if (dir === null) return [];
    const findAll = SqlSchema.findAll({
      Request: Schema.Int,
      Result: Row,
      execute: (key) => sql`
        SELECT a.id, a.name, a.kind FROM attachments a JOIN messages m ON m.id = a.message_id
        WHERE m.application_id = ${key} ORDER BY a.id
      `,
    });
    const rows = yield* findAll(application);
    const read = yield* Effect.forEach(rows, ({ id, name, kind }) =>
      Effect.promise(async (): Promise<ToldPicture | null> => {
        const bytes = await fileBytes(fileOf(dir, id, kind));
        return bytes === null ? null : { name, kind, bytes };
      }),
    );
    return read.filter((picture) => picture !== null);
  });

/**
 * What a turn of `application` after the site is confirmed reads of the person's: their messages,
 * and the pictures they attached. A turn before it reads `toldMessages` alone.
 */
export const toldAfterSite = (workspace: string, application: number) =>
  Effect.gen(function* () {
    const told = yield* toldMessages(application);
    return { ...told, pictures: yield* toldPictures(workspace, application) };
  });
