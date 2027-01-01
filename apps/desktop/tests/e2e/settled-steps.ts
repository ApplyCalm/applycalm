// Applications without activity for the end-to-end tests, which settle as the app starts. Made-up data
// only (AGENTS.md, rule 8).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

const DAY = 24 * 60 * 60 * 1000;

export const add = (roleTitle: string, company: string) =>
  addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl: `http://127.0.0.1:1/${encodeURIComponent(roleTitle)}`,
    status: "in_progress",
  });

/** Adds the `quiet` ones, which had no activity for ten days, to the app in `folder`, and then `more`. */
export async function seedQuiet(
  folder: string,
  quiet: readonly string[],
  more: readonly ReturnType<typeof add>[] = [],
): Promise<void> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const adding = Effect.gen(function* () {
    for (const role of quiet) yield* add(role, "Orchard Lane");
    const sql = yield* SqlClient.SqlClient;
    const then = new Date(Date.now() - 10 * DAY).toISOString();
    yield* sql`UPDATE applications SET updated_at = ${then}`;
    for (const one of more) yield* one;
  });
  await Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

/** `many` roles with no activity. */
export const quietRoles = (many: number) =>
  Array.from({ length: many }, (_, nth) => `Archivist ${nth + 1}`);
