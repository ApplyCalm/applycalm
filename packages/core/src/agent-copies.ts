// Whether an agent may suggest a copy of its own application, or to use the CV of a copy in the
// original (ARCHITECTURE §3.6). The person's yes then does what their own press does (forks.ts,
// bring-back.ts), which look again themselves.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { bringBackOf, type NoBringBack } from "./bring-back.ts";
import { forkable } from "./forks.ts";
import { cvStep } from "./page-waits.ts";
import { runsOf } from "./runs.ts";

/** Why an application can't be copied now: its posting closed, or no CV or no form is known yet. */
export type NoCopy = "closed" | "early";

/** Why application `id` can't be copied now, or undefined when it can. */
export const noCopyNow = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ can: number; closed: number }>`
      SELECT ${forkable(sql)} AS can, posting_state = 'closed' AS closed
      FROM applications WHERE id = ${id}
    `;
    if (row?.can === 1) return undefined;
    return row?.closed === 1 ? ("closed" as const) : ("early" as const);
  });

/** Why the CV of an application can't go to an original: there is none, or no yes to the CV yet. */
export type NoCvBack = NoBringBack | "none" | "unapproved";

/**
 * The original the CV of the copy `id` can go to, or why it can't. The person approves the CV in
 * the copy first, as the changes they switched off before that are kept nowhere but on its page.
 */
export const cvBackTo = (id: number) =>
  Effect.gen(function* () {
    const found = yield* bringBackOf(id);
    if (found === undefined) return { refused: "none" } as const;
    if (cvStep(yield* runsOf(id)) !== "approved") return { refused: "unapproved" } as const;
    const { origin, refused } = found;
    return refused === undefined ? { to: origin.id } : { refused };
  });
