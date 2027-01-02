// The workspace's SQLite file (ARCHITECTURE §6), opened once for the whole main process, so its
// migrations run once and My profile and CV import share one connection.
import { PlaceOf } from "@applycalm/core/job-standing";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, ManagedRuntime } from "effect";
import type { SqlClient } from "effect/sql";
import { placeOn } from "./job-systems.ts";
import { keepPrivate } from "./private-folder.ts";

/** Runs one piece of work on the workspace's file. */
export type Workspace = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) => Promise<A>;

const closers = new Map<string, () => Promise<void>>();

/**
 * Closes the file in `folder`, if this process opened it, with its latest writes in it. Work on it
 * fails from here on.
 */
export async function closeWorkspace(folder: string): Promise<void> {
  const close = closers.get(folder);
  // Out first, so one that fails is not tried again for ever.
  closers.delete(folder);
  await close?.();
}

/**
 * Opens the file in `folder`, making the folder when it is new, and only the person may open it. In a
 * test build, `standIn` is the server that answers in place of the systems with public job lists.
 */
export function openWorkspace(folder: string, standIn?: string): Workspace {
  keepPrivate(folder);
  const runtime = ManagedRuntime.make(storageLayer(folder));
  closers.set(folder, () => runtime.dispose());
  const placeOf = placeOn(standIn);
  return (effect) => runtime.runPromise(Effect.provideService(effect, PlaceOf, placeOf));
}
