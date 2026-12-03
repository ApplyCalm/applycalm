// The fake harness of ENGINEERING §2.2: it replays a fixed list of tool calls on the run's tool
// server, over HTTP as Codex does, so end-to-end tests give the same result every run.
import { elementsOf } from "@applycalm/browser-engine/elements";
import { Effect, Option, Schema } from "effect";
import type { Harness } from "./harness.ts";
import { connect, type McpReply } from "./mcp-client.ts";

/** One call the fake makes: a tool's name and what the agent would pass it. */
export const FakeCallSchema = Schema.Struct({ name: Schema.String, arguments: Schema.Unknown });
export type FakeCall = typeof FakeCallSchema.Type;

/**
 * How a fake turn ends: as Codex says a turn ended, failing as Codex fails before a turn, failing
 * after its calls, as Codex fails when it stops mid-turn, not at all until it is stopped, as a turn
 * at work, or once `released` resolves, as a turn that ends when the test says. After its calls it
 * says `says` to the turn, as Codex hands on the agent's answer.
 */
export interface FakeEnd {
  readonly says?: string;
  readonly ended?: string;
  readonly fails?: Error;
  readonly stops?: Error;
  readonly waits?: boolean;
  readonly released?: (signal: AbortSignal) => Promise<void>;
}

// An act whose element the script names by role and name, since a ref is known only once read.
const Acting = Schema.Struct({ action: Schema.Record(Schema.String, Schema.Unknown) });
const RefOf = Schema.Struct({ refOf: Schema.Struct({ role: Schema.String, name: Schema.String }) });
const asActing = Schema.decodeUnknownOption(Acting);
const asRefOf = Schema.decodeUnknownOption(RefOf);
const treeOf = Schema.decodeUnknownOption(
  Schema.Struct({
    result: Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) }),
  }),
);

/**
 * The call with the element its act names by `{ refOf: { role, name } }` given the ref `tree`, the
 * turn's latest read, shows for it. Any other call goes as it is.
 */
export function withRefs(call: FakeCall, tree: string): FakeCall {
  const acting = asActing(call.arguments);
  if (Option.isNone(acting)) return call;
  const { action } = acting.value;
  const named = asRefOf(action["ref"]);
  if (Option.isNone(named)) return call;
  const { role, name } = named.value.refOf;
  const found = [...elementsOf(tree)].find(([, seen]) => seen.role === role && seen.name === name);
  if (found === undefined)
    throw new Error(`The latest read shows no ${role} ${JSON.stringify(name)}`);
  return { name: call.name, arguments: { action: { ...action, ref: found[0] } } };
}

// An act whose text the script names as the person's answer to a question, which the task holds.
const AnswerOf = Schema.Struct({ answerOf: Schema.String });
const asAnswerOf = Schema.decodeUnknownOption(AnswerOf);
const answersOf = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      answers: Schema.Array(Schema.Struct({ question: Schema.String, answer: Schema.String })),
    }),
  ),
);

/**
 * The call with the text its act names by `{ answerOf: question }` given the person's answer to
 * that question in the data on the last line of `task`, as the agent reads it. Any other call goes
 * as it is.
 */
export function withAnswers(call: FakeCall, task: string): FakeCall {
  const acting = asActing(call.arguments);
  if (Option.isNone(acting)) return call;
  const { action } = acting.value;
  const named = asAnswerOf(action["text"]);
  if (Option.isNone(named)) return call;
  const { answerOf } = named.value;
  const data = answersOf(task.slice(task.lastIndexOf("\n") + 1));
  const given = Option.isSome(data)
    ? data.value.answers.find((answer) => answer.question === answerOf)
    : undefined;
  if (given === undefined)
    throw new Error(`The turn's task holds no answer to ${JSON.stringify(answerOf)}`);
  return { name: call.name, arguments: { action: { ...action, text: given.answer } } };
}

/** What the server answered one call of the fake, under the name of the tool it called. */
export interface FakeReply {
  readonly tool: string;
  readonly reply: McpReply;
}

/**
 * A harness whose every turn makes `calls`, in order, then ends as `end` says. Each turn first
 * hands its task to `told`, and each call's reply to `heard`, when given, so an end-to-end test
 * can read what the agent was told and what each tool answered.
 */
export function fakeHarness(
  calls: readonly FakeCall[],
  end: FakeEnd = {},
  told?: (task: string) => Promise<void>,
  heard?: (reply: FakeReply) => Promise<void>,
): Harness<Error> {
  const { says, ended = "completed", fails, stops, waits = false, released } = end;
  return {
    runTurn: (turn) => {
      if (fails !== undefined) return Effect.fail(fails);
      const made = Effect.tryPromise({
        try: async (signal) => {
          await told?.(turn.task);
          const connection = await connect(turn.server);
          let tree = "";
          // A refusal comes back as the call's answer, which an agent reads and the fake ignores.
          for (const call of calls) {
            const reply = await connection.call(
              "tools/call",
              withRefs(withAnswers(call, turn.task), tree),
            );
            await heard?.({ tool: call.name, reply });
            tree = Option.match(treeOf(reply), {
              onNone: () => tree,
              onSome: (read) => read.result.structuredContent.tree,
            });
          }
          if (says !== undefined) await turn.said?.(says);
          if (stops !== undefined) throw stops;
          await released?.(signal);
          return ended;
        },
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      });
      return waits ? Effect.andThen(made, Effect.never) : made;
    },
  };
}
