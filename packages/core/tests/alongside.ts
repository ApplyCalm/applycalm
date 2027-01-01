// Other connections to the store in the same process, as the app's main process holds several.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect, Exit, Fiber, Scheduler } from "effect";
import type { SqlClient } from "effect/sql";
import { keepPictures, type SentPicture } from "../src/attachments.ts";
import { DATABASE_FILE, storageLayer } from "../src/storage.ts";
import { run } from "./folder.ts";

/** What another connection's writes did while it wrote. */
export interface Alongside {
  readonly writes: number;
  readonly failed: readonly unknown[];
}

/**
 * A connection that writes to `application` with no wait, so a write that meets the store held
 * fails at once, where the app's own would hold the process for 5 s.
 */
const otherConnection = (folder: string, application: number) => {
  const other = new DatabaseSync(join(folder, DATABASE_FILE));
  other.exec("PRAGMA busy_timeout = 0");
  const update = other.prepare("UPDATE applications SET location = ? WHERE id = ?");
  const failed: unknown[] = [];
  let writes = 0;
  return {
    write: () => {
      try {
        update.run("Lisbon", application);
        writes += 1;
      } catch (error) {
        failed.push(error);
      }
    },
    close: (): Alongside => {
      other.close();
      return { writes, failed };
    },
  };
};

/**
 * Writes to `application` from another connection at each turn of the event loop. The stop it
 * gives ends the writing after one more turn and says what the writes did.
 */
const writingAlongside = (folder: string, application: number) => {
  const other = otherConnection(folder, application);
  let writing = true;
  const turn = () => {
    if (!writing) return;
    other.write();
    setImmediate(turn);
  };
  setImmediate(turn);
  return () =>
    new Promise<Alongside>((done) => {
      setImmediate(() => {
        writing = false;
        done(other.close());
      });
    });
};

/**
 * Runs `effect` while another connection writes to `application` at each turn of the event loop
 * and another at each turn of a second fiber, and says how it ended and what each one's writes
 * did.
 */
export const keptAlongside = <A, E>(
  folder: string,
  application: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const stop = writingAlongside(folder, application);
      const other = otherConnection(folder, application);
      const writer = yield* Effect.forkChild(
        Effect.forever(Effect.andThen(Effect.sync(other.write), Effect.yieldNow)),
      );
      // The keeping fiber lets the others in at each step it may, as one that spent its budget of
      // steps before the transaction would.
      const keeping = effect.pipe(Effect.provideService(Scheduler.MaxOpsBeforeYield, 1));
      const exit = yield* Effect.exit(keeping);
      yield* Fiber.interrupt(writer);
      const loop = yield* Effect.promise(stop);
      return { exit, kept: Exit.isSuccess(exit), loop, fiber: other.close() };
    }),
  );

/** Keeps `text` with `pictures` for `application` with the writes of `keptAlongside`. */
export const picturesAlongside = (
  folder: string,
  application: number,
  text: string,
  pictures: readonly SentPicture[],
) => keptAlongside(folder, application, keepPictures(folder, application, text, pictures));

/** Waits `count` turns of the scheduler, or none below zero. */
const turns = (count: number) =>
  Effect.forEach(Array.from({ length: Math.max(0, count) }), () => Effect.yieldNow);

/**
 * What `read` gives while `write` runs beside it, each letting the other in at every step it may.
 * The write starts `steps` turns of the scheduler after the read, or before it below zero.
 */
export const readBeside = <A, E, R, B, F, Q>(
  steps: number,
  read: Effect.Effect<A, E, R>,
  write: Effect.Effect<B, F, Q>,
) =>
  Effect.all([Effect.andThen(turns(-steps), read), Effect.andThen(turns(steps), write)], {
    concurrency: "unbounded",
  }).pipe(
    Effect.provideService(Scheduler.MaxOpsBeforeYield, 1),
    Effect.map(([given]) => given),
  );
