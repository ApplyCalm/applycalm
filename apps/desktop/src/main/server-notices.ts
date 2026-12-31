// One notification to a phone whose app is closed, through ApplyCalm's own server. The server passes
// it on and keeps none of its words (packages/server-contract).
import type { NoticesWay } from "@applycalm/core/phone-link/notices";
import { askServer, type ServerAt } from "@applycalm/server-contract/client";
import type { Notice } from "@applycalm/server-contract/sent";
import { Effect } from "effect";

/**
 * How it went: passed on, or refused as the phone cannot be reached this way any more or as this app
 * is too old for the server, or not passed on now, with the milliseconds the server asks to wait.
 */
export type Passed = "passed" | "gone" | "outdated" | { readonly wait: number };

export type PassOn = (to: NoticesWay, notice: typeof Notice.Type) => Promise<Passed>;

const gone = () => Effect.succeed<Passed>("gone");

export const passerOn =
  (server: ServerAt): PassOn =>
  ({ phone, key }, notice) =>
    askServer(server, key, ({ sending }) =>
      sending.sendNotice({ params: { phone }, payload: notice }),
    ).pipe(
      Effect.as<Passed>("passed"),
      Effect.catchTags({
        KeyRefused: gone,
        NoSuchPhone: gone,
        TokenGone: gone,
        AppTooOld: () => Effect.succeed<Passed>("outdated"),
        TooMany: ({ seconds }) => Effect.succeed<Passed>({ wait: seconds * 1000 }),
      }),
      // No network, no answer in time, or a refusal of this moment. Settings shows that it failed.
      Effect.catch(() => Effect.succeed<Passed>({ wait: 0 })),
      Effect.runPromise,
    );
