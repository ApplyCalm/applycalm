// The fake harness of ENGINEERING §2.2: it replays a fixed list of tool calls on the run's tool
// server, over HTTP as Codex does, so end-to-end tests give the same result every run.
import { elementsOf } from "@applycalm/browser-engine/elements";
import { dirname } from "node:path";
import { Effect, Option, Schema } from "effect";
import { PicturesUnsupported } from "./codex/traits.ts";
import { byTime, type FakeAsk, makeAsks } from "./fake-asks.ts";
import type { Harness, HarnessTurn } from "./harness.ts";
import { connect, type McpReply } from "./mcp-client.ts";
import { steersOf } from "./steer.ts";
import type { ModelUse } from "./token-usage.ts";
import type { LimitWindow } from "./usage-limits.ts";
import { spawnTold, TurnPrograms } from "./turn-programs.ts";

const OneCall = Schema.Struct({ name: Schema.String, arguments: Schema.Unknown });
type OneCall = typeof OneCall.Type;

/**
 * One call the fake makes: a tool's name and what the agent would pass it, and the call or calls
 * it sends `alongside` at the same time, as an agent that calls several tools at once. A call with
 * `when` waits until the file it names exists, so the person can do something before it.
 */
export const FakeCallSchema = Schema.Struct({
  ...OneCall.fields,
  alongside: Schema.optionalKey(Schema.Union([OneCall, Schema.Array(OneCall)])),
  when: Schema.optionalKey(Schema.String),
});
export type FakeCall = typeof FakeCallSchema.Type;

/**
 * How a fake turn ends: as Codex says a turn ended, failing as Codex fails before a turn, failing
 * after its calls, as Codex fails when it stops mid-turn, not at all until it is stopped, as a turn
 * at work, or once `released` resolves, as a turn that ends when the test says. After its calls it
 * says `says` to the turn, as Codex hands on the agent's answer. A search turn makes no call: it
 * hands on the addresses of `finds`, one list for each web search, then says `says`. A turn that
 * is stopped ends once `halted` resolves, as Codex takes a while to exit. A turn with `starts`
 * waits for it before it starts, as a harness still starting. One with `reads` takes words while it
 * works, and its agent has them once `reads` resolves, unless the turn ended first. `cued` resolves
 * once the file a call or a request waits for exists. A turn makes the requests of `asks` before its
 * calls, or after them where one says `afterCalls`. A turn with a `program` runs it beside its calls,
 * as a harness runs its agent, and once stopped ends only when that program has. As it starts it
 * tells of the usage limits of `limits`, and of what it used as `usage` has it. Only one with the person's `ownSetup` hands them to the person, and any other refuses them.
 */
export interface FakeEnd {
  readonly asks?: readonly FakeAsk[];
  readonly ownSetup?: boolean;
  readonly textOnly?: boolean;
  readonly says?: string;
  readonly finds?: readonly (readonly string[])[];
  readonly ended?: string;
  readonly fails?: Error;
  readonly stops?: Error;
  readonly waits?: boolean;
  readonly released?: (signal: AbortSignal) => Promise<void>;
  readonly cued?: (file: string, signal: AbortSignal) => Promise<void>;
  readonly halted?: () => Promise<void>;
  readonly starts?: (signal: AbortSignal) => Promise<void>;
  readonly reads?: (signal: AbortSignal) => Promise<void>;
  readonly program?: string;
  readonly limits?: readonly LimitWindow[];
  readonly usage?: readonly ModelUse[];
}

// An act whose element, or a move whose link, the script names by role and name, since a ref is
// known only once read.
const Acting = Schema.Struct({ action: Schema.Record(Schema.String, Schema.Unknown) });
const Moving = Schema.Struct({ target: Schema.Record(Schema.String, Schema.Unknown) });
const RefOf = Schema.Struct({
  refOf: Schema.Struct({
    role: Schema.String,
    name: Schema.String,
    /** Which of the elements of that role and name, the first 0, as a form repeats a label. */
    nth: Schema.optionalKey(Schema.Int),
  }),
});
const asActing = Schema.decodeUnknownOption(Acting);
const asMoving = Schema.decodeUnknownOption(Moving);
const asRefOf = Schema.decodeUnknownOption(RefOf);
const treeOf = Schema.decodeUnknownOption(
  Schema.Struct({
    result: Schema.Struct({ structuredContent: Schema.Struct({ tree: Schema.String }) }),
  }),
);

/** The tree `reply` shows, or the one `before` it where it shows none. */
const treeAfter = (reply: McpReply, before: string): string =>
  Option.match(treeOf(reply), {
    onNone: () => before,
    onSome: (read) => read.result.structuredContent.tree,
  });

/** The ref `tree` shows for the element `ref` names by `{ refOf: { role, name, nth } }`, if it names one. */
function refIn(ref: unknown, tree: string): string | undefined {
  const named = asRefOf(ref);
  if (Option.isNone(named)) return undefined;
  const { role, name, nth = 0 } = named.value.refOf;
  const found = [...elementsOf(tree)].filter(
    ([, seen]) => seen.role === role && seen.name === name,
  )[nth];
  if (found === undefined)
    throw new Error(`The latest read shows no ${role} ${JSON.stringify(name)}`);
  return found[0];
}

/**
 * The call with the element its act, or the link its move, names by `{ refOf: { role, name } }`
 * given the ref `tree`, the turn's latest read, shows for it. Any other call goes as it is.
 */
export function withRefs(call: OneCall, tree: string): OneCall {
  const acting = asActing(call.arguments);
  const moving = asMoving(call.arguments);
  if (Option.isSome(acting)) {
    const ref = refIn(acting.value.action["ref"], tree);
    if (ref !== undefined)
      return { ...call, arguments: { action: { ...acting.value.action, ref } } };
  } else if (Option.isSome(moving)) {
    const ref = refIn(moving.value.target["ref"], tree);
    if (ref !== undefined)
      return { ...call, arguments: { target: { ...moving.value.target, ref } } };
  }
  return call;
}

// An act whose text or option the script names as the person's answer to a question in the task.
const AnswerOf = Schema.Struct({ answerOf: Schema.String });
const asAnswerOf = Schema.decodeUnknownOption(AnswerOf);
const answersOf = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      answers: Schema.Array(
        Schema.Union([
          Schema.Struct({ question: Schema.String, blank: Schema.Literal(true) }),
          Schema.Struct({ question: Schema.String, answer: Schema.String }),
        ]),
      ),
    }),
  ),
);

/**
 * The call with the text or option its act names by `{ answerOf: question }` given the person's answer to
 * that question in the data on the last line of `task`, as the agent reads it. Any other call goes
 * as it is.
 */
export function withAnswers(call: OneCall, task: string): OneCall {
  const acting = asActing(call.arguments);
  if (Option.isNone(acting)) return call;
  const { action } = acting.value;
  const field = Option.isSome(asAnswerOf(action["option"])) ? "option" : "text";
  const named = asAnswerOf(action[field]);
  if (Option.isNone(named)) return call;
  const { answerOf } = named.value;
  const data = answersOf(task.slice(task.lastIndexOf("\n") + 1));
  const given = Option.isSome(data)
    ? data.value.answers.find((answer) => answer.question === answerOf)
    : undefined;
  if (given === undefined || "blank" in given)
    throw new Error(`The turn's task holds no answer to ${JSON.stringify(answerOf)}`);
  return { name: call.name, arguments: { action: { ...action, [field]: given.answer } } };
}

/** What the server answered one call of the fake, under the name of the tool it called. */
export interface FakeReply {
  readonly tool: string;
  readonly reply: McpReply;
}

/** The words sent into a fake turn at work, which it reads as `reads` says and hands to `told`. */
function takesOf(
  reads: FakeEnd["reads"],
  takesWords: HarnessTurn["takesWords"],
  told: ((task: string) => Promise<void>) | undefined,
) {
  const over = new AbortController();
  const steers = steersOf(reads && takesWords, async (id, words) => {
    await reads?.(over.signal);
    // Reads that end after the turn, as a file written on, reach no agent.
    over.signal.throwIfAborted();
    await told?.(words);
    steers.read(id);
  });
  const end = () => {
    steers.end();
    over.abort();
  };
  return { open: steers.open, end };
}

/** What a fake turn of either kind uses of the turn it is given. */
type FakeTurn = Pick<
  HarnessTurn,
  "task" | "said" | "pictures" | "started" | "takesWords" | "limits" | "usage"
>;

function begins(turn: FakeTurn, end: FakeEnd) {
  turn.started?.();
  if (end.limits) turn.limits?.(end.limits);
  if (end.usage) turn.usage?.(end.usage);
}

/** The turn that ends as `made` does, or waits to be stopped, beside its `program`, if it has one. */
function atWork<E>({ waits, program }: FakeEnd, made: Effect.Effect<string, E>) {
  const turned = waits ? Effect.andThen(made, Effect.never) : made;
  if (program === undefined) return turned;
  return Effect.acquireUseRelease(
    Effect.map(TurnPrograms, (told) => {
      const env = { PATH: "/usr/bin:/bin" };
      const child = spawnTold({ program, args: [], cwd: dirname(program), env }, told);
      return { child, gone: new Promise<void>((done) => child.once("exit", () => done())) };
    }),
    () => turned,
    ({ child, gone }) =>
      Effect.promise(() => {
        child.kill();
        return gone;
      }),
  );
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
  const { says, finds = [], ended = "completed", fails, stops, released, halted } = end;
  // A turn of either kind: its `work`, then its words and its end.
  const scripted = (turn: FakeTurn, work: (signal: AbortSignal) => Promise<void>) => {
    if (fails !== undefined) return Effect.fail(fails);
    if (end.textOnly && turn.pictures?.length) return Effect.fail(new PicturesUnsupported());
    const steers = takesOf(end.reads, turn.takesWords, told);
    const made = Effect.tryPromise({
      try: async (signal) => {
        await end.starts?.(signal);
        // A start that ends after its turn stopped, as a file written on, never starts the turn.
        signal.throwIfAborted();
        begins(turn, end);
        await told?.(turn.task);
        steers.open();
        await work(signal);
        if (says !== undefined) await turn.said?.(says);
        if (stops !== undefined) throw stops;
        await released?.(signal);
        return ended;
      },
      catch: (error) => (error instanceof Error ? error : new Error(String(error))),
    });
    const turned = Effect.ensuring(atWork(end, made), Effect.sync(steers.end));
    return halted === undefined ? turned : Effect.onInterrupt(turned, () => Effect.promise(halted));
  };
  return {
    runTurn: (turn) =>
      scripted(turn, async (signal) => {
        const connection = await connect(turn.server);
        const person = end.ownSetup ? turn.asks : undefined;
        const asks = byTime(end.asks);
        const around = { cwd: turn.cwd, heard, cued: end.cued };
        await makeAsks(asks.first, person, signal, around);
        let tree = "";
        // A refusal comes back as the call's answer, which an agent reads and the fake ignores.
        // Calls sent together are each heard as their answer comes.
        const send = async ({ name, arguments: given }: OneCall) => {
          const asked = withRefs(withAnswers({ name, arguments: given }, turn.task), tree);
          const reply = await connection.call("tools/call", asked);
          await heard?.({ tool: name, reply });
          tree = treeAfter(reply, tree);
        };
        for (const call of calls) {
          if (call.when !== undefined) await end.cued?.(call.when, signal);
          await Promise.all([call, call.alongside ?? []].flat().map(send));
        }
        await makeAsks(asks.last, person, signal, around);
      }),
    runSearch: (turn) =>
      scripted(turn, async () => {
        for (const addresses of finds) await turn.found(addresses);
      }),
  };
}
