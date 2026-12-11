// Another connection to the store in the same process, as the app's main process holds several.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect, Exit } from "effect";
import { keepPictures, type SentPicture } from "../src/attachments.ts";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { run } from "./folder.ts";

/** What the other connection's writes did while it wrote. */
export interface Alongside {
  readonly writes: number;
  readonly failed: readonly unknown[];
}

/**
 * Writes to `application` from another connection at each turn of the event loop, with no wait,
 * so a write that meets the store held fails at once, where the app's own would hold the process
 * for 5 s. The stop it gives ends the writing after one more turn and says what the writes did.
 */
const writingAlongside = (folder: string, application: number) => {
  const other = new DatabaseSync(join(folder, DATABASE_FILE));
  other.exec("PRAGMA busy_timeout = 0");
  const update = other.prepare("UPDATE applications SET location = ? WHERE id = ?");
  const failed: unknown[] = [];
  let writes = 0;
  let writing = true;
  const turn = () => {
    if (!writing) return;
    try {
      update.run("Lisbon", application);
      writes += 1;
    } catch (error) {
      failed.push(error);
    }
    setImmediate(turn);
  };
  setImmediate(turn);
  return () =>
    new Promise<Alongside>((done) => {
      setImmediate(() => {
        writing = false;
        other.close();
        done({ writes, failed });
      });
    });
};

/**
 * Keeps `text` with `pictures` for `application` while another connection writes, and says
 * whether they were kept and what the writes did.
 */
export const keptAlongside = (
  folder: string,
  application: number,
  text: string,
  pictures: readonly SentPicture[],
) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const stop = writingAlongside(folder, application);
      const kept = yield* Effect.exit(keepPictures(folder, application, text, pictures));
      return { kept: Exit.isSuccess(kept), ...(yield* Effect.promise(stop)) };
    }),
  );
