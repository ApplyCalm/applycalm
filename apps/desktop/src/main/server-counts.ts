// How a day of use goes to ApplyCalm's own server, which adds it to its sums (use-counts.ts).
import { askServer, type ServerAt } from "@applycalm/server-contract/client";
import type { DayOfUse } from "@applycalm/server-contract/counts";
import { Effect } from "effect";

/** Whether the server counted it. */
export type SendDay = (day: typeof DayOfUse.Type) => Promise<boolean>;

export const senderOfDays =
  (server: ServerAt): SendDay =>
  (day) =>
    askServer(server, undefined, ({ counting }) => counting.countDay({ payload: day })).pipe(
      Effect.as(true),
      // No network or a refusal. The day waits, and nothing the person does depends on it.
      Effect.catch(() => Effect.succeed(false)),
      Effect.runPromise,
    );
