// The Codex client's one stand-in: a session recorded from the real app server (ENGINEERING §2.2).
// It answers each message the client sends with what Codex sent back in the recording.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { type Cause, Effect, Queue, Schema, Stream } from "effect";
import { CodexGone, type Transport } from "../../src/codex/client.ts";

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
