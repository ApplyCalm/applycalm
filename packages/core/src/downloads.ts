// The files a page in the person's tab downloads, which go into the application's `downloads`
// folder and which the feed names (ARCHITECTURE §4.5). Uploads never read from that folder.
import { constants } from "node:fs";
import { type FileHandle, mkdir, open, rm } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { Clock, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { PRIVATE_FILE_MODE } from "./private-file.ts";
import { append, runsOf } from "./runs.ts";

/** The name a page gave a file, as a name in the downloads folder: its last part only. */
export function downloadName(name: string): string {
  const last = basename(name.replaceAll("\\", "/"));
  return last === "" || last === "." || last === ".." ? "download" : last;
}

const taken = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "EEXIST";

// A site that sends one file a hundred times is not given a hundred and first name.
const MOST_NAMES = 100;

const CHUNK_BYTES = 64 * 1024;

/** Writes all `length` bytes of `chunk` to `target`, retrying short writes. */
async function writeAll(target: FileHandle, chunk: Buffer, length: number): Promise<void> {
  let offset = 0;
  while (offset < length) {
    const { bytesWritten } = await target.write(chunk, offset, length - offset);
    if (bytesWritten === 0) throw new Error("Write to download file made no progress.");
    offset += bytesWritten;
  }
}

/** Copies `staged` into a brand-new 0600 file at `destination`, removing it on any copy error. */
async function copyPrivate(staged: string, destination: string): Promise<void> {
  const source = await open(staged, "r");
  let copied = false;
  try {
    // O_EXCL fails on a file already there, so no check can race the creation.
    const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
    const target = await open(destination, flags, PRIVATE_FILE_MODE);
    try {
      const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
      for (
        let read = await source.read(chunk, 0, CHUNK_BYTES, null);
        read.bytesRead > 0;
        read = await source.read(chunk, 0, CHUNK_BYTES, null)
      ) {
        await writeAll(target, chunk, read.bytesRead);
      }
      copied = true;
    } finally {
      await target.close();
      if (!copied) await rm(destination, { force: true });
    }
  } finally {
    await source.close();
  }
}

/**
 * Copies the downloaded file `staged` into the `downloads` folder of the application's `folder`,
 * under the page's `name`, or "name (1)" and on while a file has it. It never writes over a file
 * there. Answers with the name it kept the file under. The caller removes `staged`.
 */
export async function keepDownload(staged: string, folder: string, name: string): Promise<string> {
  const into = join(folder, "downloads");
  await mkdir(into, { recursive: true });
  const kept = downloadName(name);
  const extension = extname(kept);
  const stem = basename(kept, extension);
  for (let tried = 0; tried < MOST_NAMES; tried += 1) {
    const file = tried === 0 ? kept : `${stem} (${tried})${extension}`;
    try {
      await copyPrivate(staged, join(into, file));
      return file;
    } catch (cause) {
      if (!taken(cause)) throw cause;
    }
  }
  throw new Error(`Every name for ${kept} in the downloads folder is taken.`);
}

/** A file a page downloaded: the name it was kept under, or the page's name when it was not kept. */
export interface Download {
  readonly file: string;
  readonly kept: boolean;
}

const now = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis).toISOString());

/**
 * Notes `download` on the last run of `application`, ended or not, at the time it ended, in one
 * transaction, as `append` reads the run's events and writes them back.
 */
export const noteDownload = (application: number, download: Download) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const noting = Effect.gen(function* () {
      const last = (yield* runsOf(application)).at(-1);
      if (last === undefined) yield* Effect.die(new Error("No run to note the download on."));
      else yield* append(last.id, [{ kind: "download", ...download, at: yield* now }]);
    });
    yield* sql.withTransaction(noting);
  });
