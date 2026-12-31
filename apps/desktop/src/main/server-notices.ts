// What the computer sends to a phone whose app is closed, through ApplyCalm's own server: one
// notification, or what stands on its lock screen now. The server passes it on and keeps none of its
// words (packages/server-contract).
import type { NoticesWay } from "@applycalm/core/phone-link/notices";
import { askServer, type ServerAt } from "@applycalm/server-contract/client";
import type { LockScreen, Notice } from "@applycalm/server-contract/sent";
import { Effect } from "effect";

/**
 * How it went: passed on, or refused as the phone cannot be reached this way any more or as this app
 * is too old for the server, or not passed on now, with the milliseconds the server asks to wait.
 */
export type Passed = "passed" | "gone" | "outdated" | { readonly wait: number };

export type PassOn = (to: NoticesWay, notice: typeof Notice.Type) => Promise<Passed>;

/** Changes what the status `status` on the lock screen of a phone shows, or takes it off there. */
export interface PassToLockScreen {
  readonly show: (to: NoticesWay, status: string, now: typeof LockScreen.Type) => Promise<Passed>;
  readonly end: (to: NoticesWay, status: string) => Promise<Passed>;
}

type Sending = Parameters<Parameters<typeof askServer>[2]>[0]["sending"];

const gone = () => Effect.succeed<Passed>("gone");

const passed = (
  server: ServerAt,
  { key }: NoticesWay,
  call: (sending: Sending) => ReturnType<Sending["sendNotice" | "setLockScreen" | "endLockScreen"]>,
): Promise<Passed> =>
  askServer(server, key, ({ sending }) => call(sending)).pipe(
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

export const passerOn =
  (server: ServerAt): PassOn =>
  (to, notice) =>
    passed(server, to, (sending) =>
      sending.sendNotice({ params: { phone: to.phone }, payload: notice }),
    );

export const passerToLockScreen = (server: ServerAt): PassToLockScreen => ({
  show: (to, status, now) =>
    passed(server, to, (sending) =>
      sending.setLockScreen({ params: { phone: to.phone, status }, payload: now }),
    ),
  end: (to, status) =>
    passed(server, to, (sending) => sending.endLockScreen({ params: { phone: to.phone, status } })),
});
