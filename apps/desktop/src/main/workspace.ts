// The workspace's SQLite file (ARCHITECTURE §6), opened once for the whole main process, so its
// migrations run once and My profile and CV import share one connection.
import { storageLayer } from "@applycalm/core/storage";
import { type Effect, ManagedRuntime } from "effect";
import type { SqlClient } from "effect/sql";
import { keepPrivate } from "./private-folder.ts";

/** Runs one piece of work on the workspace's file. */
export type Workspace = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) => Promise<A>;

/** Opens the file in `folder`, making the folder when it is new, and only the person may open it. */
export function openWorkspace(folder: string): Workspace {
  keepPrivate(folder);
  const runtime = ManagedRuntime.make(storageLayer(folder));
  return (effect) => runtime.runPromise(effect);
}
