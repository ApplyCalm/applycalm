import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { storageLayer } from "../src/storage.ts";
import { plain, run } from "./folder.ts";

export const MINUTE = 60_000;
export const iso = (at: number) => new Date(at).toISOString();
// Build a new clock for every call so one test can move time back without changing another.
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());
export const atTime = <A, E>(
  folder: string,
  at: number,
  effect: Effect.Effect<A, E, SqlClient.SqlClient>,
) => run(withClock(folder), TestClock.setTime(at).pipe(Effect.andThen(effect)));
export const failure = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), Effect.flip(effect));

export const inStore = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  run(storageLayer(folder), effect);

export const status = (folder: string) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(yield* sql`SELECT status FROM applications ORDER BY id`);
    }),
  );
