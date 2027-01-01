// The Codex client's one stand-in: a session recorded from the real app server (ENGINEERING §2.2).
// It answers each message the client sends with what Codex sent back in the recording.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Cause, Effect, Queue, Schema, type Scope, Stream } from "effect";
import {
  type Answerer,
  type CodexClient,
  CodexGone,
  type Heard,
  makeCodexClient,
  type Transport,
} from "../../src/codex/client.ts";
import { providerAt } from "../../src/codex/provider.ts";
import type { ThreadRequest } from "../../src/codex/session.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";

// The thread the record script started, with the stand-in values the recording holds.
export const ADDRESS = `http://${STAND_INS.modelHost}/v1`;
export const CONFIRMED = Effect.runSync(providerAt({ name: null, address: ADDRESS }));
export const THREAD: ThreadRequest = {
  ...REQUEST,
  cwd: `${STAND_INS.root}/run`,
  server: {
    url: `http://${STAND_INS.toolHost}/mcp`,
    authorization: STAND_INS.authorization,
    toolTimeoutSec: 60,
  },
  confirmedProvider: CONFIRMED,
};

const Line = Schema.Struct({
  from: Schema.Literals(["applycalm", "codex"]),
  message: Schema.Unknown,
});
type Line = typeof Line.Type;
const readLine = Schema.decodeUnknownSync(Schema.fromJsonString(Line));

/** The recorded session `name`, from tests/fixtures/codex/<name>.jsonl. */
export function readSession(name: string): readonly Line[] {
  const file = join(import.meta.dirname, "..", "fixtures", "codex", `${name}.jsonl`);
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => readLine(line));
}

const completed = Schema.is(
  Schema.Struct({
    method: Schema.Literal("turn/completed"),
    params: Schema.Struct({
      turn: Schema.Struct({ status: Schema.Literal("completed"), error: Schema.Null }),
    }),
  }),
);

/** The recorded turn, with Codex's `said` before it ends as `status` with `error`. */
export function endedAs(status: string, error: unknown, said: readonly Line[]) {
  const session = readSession("locked-turn");
  const index = session.findIndex(({ message }) => completed(message));
  const end = session[index];
  assert.ok(end && completed(end.message));
  const { params } = end.message;
  const turn = { ...params.turn, status, error };
  const message =
    status === "completed" ? end.message : { ...end.message, params: { ...params, turn } };
  return [...session.slice(0, index), ...said, { ...end, message }, ...session.slice(index + 1)];
}

export interface Replay {
  readonly transport: Transport;
  /** Fails unless the client sent every message the recording holds. */
  readonly finished: Effect.Effect<void, Error>;
}

/** Plays `session` back to the client, and fails when the client sends what Codex did not get. */
export const replaySession = (session: readonly Line[]) =>
  Effect.gen(function* () {
    const fromCodex = yield* Queue.unbounded<string, Cause.Done>();
    let next = 0;
    const playCodex = Effect.gen(function* () {
      while (session[next]?.from === "codex") {
        yield* Queue.offer(fromCodex, JSON.stringify(session[next]?.message));
        next += 1;
      }
      if (next === session.length) yield* Queue.end(fromCodex);
    });
    yield* playCodex;
    const send = (line: string) =>
      Effect.suspend(() => {
        const expected = session[next];
        // A closed pipe answers a write past the recording's end, as the real app server's does.
        if (expected === undefined) {
          return Effect.fail(new CodexGone({ message: "Codex stopped: the recording ends here" }));
        }
        const sent: unknown = JSON.parse(line);
        if (expected.from !== "applycalm" || !isDeepStrictEqual(sent, expected.message)) {
          return Effect.fail(
            new CodexGone({
              message: `The client sent ${line.trim()}, where the recording has ${JSON.stringify(expected)}`,
            }),
          );
        }
        next += 1;
        return playCodex;
      });
    const replay: Replay = {
      transport: { send, lines: Stream.fromQueue(fromCodex) },
      finished: Effect.suspend(() =>
        next === session.length
          ? Effect.void
          : Effect.fail(new Error(`The client stopped at message ${next} of ${session.length}`)),
      ),
    };
    return replay;
  });

/**
 * Runs `body` with a client on a named recording or supplied exchange, answering Codex's requests with
 * `answer`, which can hear its events first, and checks the client sent every message the recording
 * holds.
 */
export const onSession = <A, E>(
  session: string | readonly Line[],
  body: (client: CodexClient) => Effect.Effect<A, E, Scope.Scope>,
  answer?: Answerer,
  heard?: Heard,
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const replay = yield* replaySession(
          typeof session === "string" ? readSession(session) : session,
        );
        const client = yield* makeCodexClient(replay.transport, answer, heard);
        const result = yield* body(client);
        yield* replay.finished;
        return result;
      }),
    ),
  );

/** The recorded signed-out probe, then `answer`, Codex's reply to `config/read` in `cwd`. */
export const signedOutAnswer = (cwd: string, answer: Readonly<Record<string, unknown>>) => [
  ...readSession("probe-signed-out"),
  {
    from: "applycalm" as const,
    message: { id: 2, method: "config/read", params: { cwd, includeLayers: false } },
  },
  { from: "codex" as const, message: { id: 2, ...answer } },
];

/**
 * The recorded signed-out probe, then Codex's config as `config/read` gives it in `cwd`, with
 * `store` as its sign-in store. Codex fills an unset one with "file", as probe-config-model shows.
 */
export const signedOutSession = (cwd: string, store?: unknown) =>
  signedOutAnswer(cwd, {
    result: { config: store === undefined ? {} : { cli_auth_credentials_store: store } },
  });
