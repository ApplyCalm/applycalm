// What the phone asks of ApplyCalm's own server (packages/server-contract). It is loaded once the
// person turns notifications on, so an app without them never calls it.
import { addressOf } from "@applycalm/server-contract/address";
import { askServer, type ServerAt } from "@applycalm/server-contract/client";
import type { PhoneState, Registered } from "@applycalm/server-contract/sent";
import { Effect } from "effect";

/** Why nothing came of a call: no answer or a refusal of this moment, or this app is too old. */
export type Missed = "serverAway" | "updatePhone";

type Key = (typeof Registered.Type)["key"];
type State = typeof PhoneState.Type;

export interface Server {
  readonly register: () => Promise<typeof Registered.Type | Missed>;
  /** Says all of the phone that has `key`. It is `unknown` once the server deleted that phone. */
  readonly tell: (key: Key, state: State) => Promise<"told" | "unknown" | Missed>;
  readonly forget: (key: Key) => Promise<"forgotten" | Missed>;
}

const orMissed = <A, E extends { readonly _tag: string }>(call: Effect.Effect<A, E>) =>
  call.pipe(
    Effect.catch(({ _tag }) =>
      Effect.succeed<Missed>(_tag === "AppTooOld" ? "updatePhone" : "serverAway"),
    ),
    Effect.runPromise,
  );

export const serverAt = (at: ServerAt): Server => ({
  register: () => orMissed(askServer(at, undefined, ({ registering }) => registering.register())),
  tell: (key, state) => {
    const says = (change: number) =>
      askServer(at, key, ({ phone }) => phone.setPhone({ payload: { ...state, change } }));
    return orMissed(
      says(state.change).pipe(
        // The phone's clock went back since its last change.
        Effect.catchTag("Outdated", ({ latest }) => says(latest + 1)),
        Effect.as("told" as const),
        Effect.catchTag("KeyRefused", () => Effect.succeed("unknown" as const)),
      ),
    );
  },
  forget: (key) =>
    orMissed(
      askServer(at, key, ({ phone }) => phone.forget()).pipe(
        Effect.catchTag("KeyRefused", () => Effect.void),
        Effect.as("forgotten" as const),
      ),
    ),
});

/** The server at the address that this build was given. */
export function serverOf(given: string, version: string): Server {
  const address = addressOf(given);
  if (address === undefined) throw new Error("This build was given no address of the server.");
  return serverAt({ address, version, fetch: (input, init) => globalThis.fetch(input, init) });
}
