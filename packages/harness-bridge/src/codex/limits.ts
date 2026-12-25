// The person's usage limits as Codex tells of them while a turn runs, and whether a failed turn
// ended at one. T3 Code reads the same two messages of Codex's app server.
import { Clock, Effect, Fiber, Option, PubSub, Schema } from "effect";
import {
  type HearsLimits,
  latestOf,
  type Limit,
  limitOf,
  type LimitWindow,
  resetIn,
  secondsAt,
} from "../usage-limits.ts";
import type { CodexClient, CodexEvent } from "./client.ts";
import { CodexTurnFailed } from "./turn-failure.ts";

const Told = Schema.optionalKey(Schema.NullOr(Schema.Number));
const Window = Schema.Struct({
  usedPercent: Schema.Number,
  windowDurationMins: Told,
  resetsAt: Told,
});
type Window = typeof Window.Type;
const OfPerson = Schema.Struct({ remainingPercent: Schema.Number, resetsAt: Told });
const isTold = Schema.decodeUnknownOption(
  Schema.Struct({
    rateLimits: Schema.Struct({
      limitId: Schema.optionalKey(Schema.NullOr(Schema.String)),
      primary: Schema.optionalKey(Schema.NullOr(Window)),
      secondary: Schema.optionalKey(Schema.NullOr(Window)),
      individualLimit: Schema.optionalKey(Schema.NullOr(OfPerson)),
    }),
  }),
);

const Kind = Schema.Union([
  Schema.Literals(["usageLimitExceeded", "rateLimitExceeded"]),
  Schema.Struct({
    responseTooManyFailedAttempts: Schema.Struct({ httpStatusCode: Schema.Literal(429) }),
  }),
]);
const isLimit = Schema.is(Kind);
const infoOf = Schema.decodeUnknownOption(Schema.Struct({ codexErrorInfo: Schema.Unknown }));
const failureOf = Schema.decodeUnknownOption(
  Schema.Struct({ turn: Schema.Struct({ error: Schema.Unknown }) }),
);
const errorOf = Schema.decodeUnknownOption(
  Schema.Struct({ willRetry: Schema.Literal(false), error: Schema.Unknown }),
);

const shown = ({ usedPercent, windowDurationMins, resetsAt }: Window): LimitWindow => {
  const resets = secondsAt(resetsAt);
  return {
    minutes: windowDurationMins ?? null,
    usedPercent: Math.min(100, Math.max(0, usedPercent)),
    ...(resets === undefined ? {} : { resetsAt: resets }),
  };
};

/** What the events of one turn say of the person's limits. */
export function codexLimits(limits: HearsLimits | undefined) {
  // Codex sends only what changed, so each one it told of stands until it tells of it again.
  const known = new Map<string, Window>();
  let kind: unknown;
  const heardLimits = (params: unknown) => {
    const told = Option.getOrUndefined(isTold(params))?.rateLimits;
    // A limit of another name counts a model or a service this turn does not use.
    if (told === undefined || (told.limitId ?? "codex") !== "codex") return;
    const { primary, secondary, individualLimit: own } = told;
    if (primary) known.set("primary", primary);
    if (secondary) known.set("secondary", secondary);
    if (own) known.set("own", { ...own, usedPercent: 100 - own.remainingPercent });
    if (known.size > 0) limits?.([...known.values()].map(shown));
  };
  /** When every limit reached has reset, or nothing when Codex told no time for one of them. */
  const resets = () => {
    const reached = [...known.values()].filter(({ usedPercent }) => usedPercent >= 100);
    return latestOf(reached.map(({ resetsAt }) => resetsAt));
  };
  return {
    hear: ({ method, params }: CodexEvent) => {
      if (method === "account/rateLimits/updated") return heardLimits(params);
      const read = method === "error" ? errorOf(params) : undefined;
      const ended = method === "turn/completed" ? failureOf(params) : undefined;
      const error =
        (read && Option.getOrUndefined(read)?.error) ??
        (ended && Option.getOrUndefined(ended)?.turn.error);
      const info = Option.getOrUndefined(infoOf(error))?.codexErrorInfo;
      kind = info ?? kind;
    },
    /** The limit that ended the turn, which failed with `said`, or nothing when none did. */
    reached: (said: string, now: Date): Limit | undefined =>
      isLimit(kind) ? limitOf(said, resets() ?? resetIn(said, now)) : undefined,
  };
}

const isTurnFailed = (error: unknown) => error instanceof CodexTurnFailed;

/**
 * Runs `turn` on `client`, and hands on the limits Codex tells of, and each event to `also`. A turn
 * that ends at a limit says so.
 */
export const hearingLimits = <A, E, R>(
  client: Pick<CodexClient, "subscribe">,
  limits: HearsLimits | undefined,
  turn: Effect.Effect<A, E | CodexTurnFailed, R>,
  also?: (event: CodexEvent) => void,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const events = yield* client.subscribe;
      const heard = codexLimits(limits);
      const hear = (event: CodexEvent) => {
        heard.hear(event);
        also?.(event);
      };
      const listening = yield* PubSub.take(events).pipe(
        Effect.map(hear),
        Effect.forever,
        Effect.forkScoped,
      );
      // The turn can end before the listener came to Codex's last messages, which say why.
      const rest = Fiber.interrupt(listening).pipe(
        Effect.andThen(PubSub.takeUpTo(events, Number.POSITIVE_INFINITY)),
        Effect.map((left) => {
          for (const event of left) hear(event);
        }),
      );
      return yield* turn.pipe(
        Effect.ensuring(rest),
        Effect.catchIf(isTurnFailed, (error) =>
          Effect.flatMap(Clock.currentTimeMillis, (now) => {
            const { message } = error;
            const limit = heard.reached(message, new Date(now));
            return Effect.fail(limit ? new CodexTurnFailed({ message, limit }) : error);
          }),
        ),
      );
    }),
  );
