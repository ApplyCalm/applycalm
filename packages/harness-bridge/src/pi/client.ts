import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { unlink } from "node:fs/promises";
import { Data, Effect, Schema } from "effect";
import type { HarnessTurn } from "../harness.ts";
import { type Steers, steersOf } from "../steer.ts";
import { type Limit, limitOfError } from "../usage-limits.ts";
import { spawnTold, type ToldPrograms, TurnPrograms } from "../turn-programs.ts";
import type { PiAnswers } from "./asks.ts";
import type { PiModel } from "./lockdown.ts";
import { piUsage } from "./usage.ts";
import { piThinkingLevels } from "./model-options.ts";

export interface PiCommand {
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly ready: string;
  readonly env: Readonly<Record<string, string>>;
  /** Who answers Pi's dialogs in a turn with the person's own setup. A locked Pi gets no answer. */
  readonly answers?: PiAnswers;
}

export class PiFailure extends Data.TaggedError("PiFailure")<{
  step: string;
  /** The person's usage limit, when that is what ended the turn. */
  limit?: Limit;
}> {}

const model = Schema.Struct({
  provider: Schema.String,
  id: Schema.String,
  name: Schema.String,
  input: Schema.optionalKey(Schema.Array(Schema.String)),
  reasoning: Schema.optionalKey(Schema.Boolean),
  thinkingLevelMap: Schema.optionalKey(Schema.Unknown),
});
const catalog = Schema.decodeUnknownSync(Schema.Struct({ models: Schema.Array(model) }));
const state = Schema.decodeUnknownSync(
  Schema.Struct({
    model,
    thinkingLevel: Schema.optionalKey(Schema.String),
    sessionFile: Schema.optionalKey(Schema.Never),
    autoCompactionEnabled: Schema.Boolean,
  }),
);
const started = Schema.decodeUnknownSync(Schema.Struct({ disposition: Schema.Literal("started") }));
const frame = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.String,
      id: Schema.optionalKey(Schema.String),
      method: Schema.optionalKey(Schema.String),
      toolCallId: Schema.optionalKey(Schema.String),
      command: Schema.optionalKey(Schema.String),
      success: Schema.optionalKey(Schema.Boolean),
      data: Schema.optionalKey(Schema.Unknown),
      aborted: Schema.optionalKey(Schema.Boolean),
      message: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
const queued = Schema.is(Schema.Struct({ disposition: Schema.Literal("queued") }));
const role = Schema.decodeUnknownSync(Schema.Struct({ role: Schema.String }));
const message = Schema.decodeUnknownSync(
  Schema.Struct({
    role: Schema.Literal("assistant"),
    stopReason: Schema.String,
    errorMessage: Schema.optionalKey(Schema.Unknown),
    content: Schema.Array(
      Schema.Struct({
        type: Schema.String,
        text: Schema.optionalKey(Schema.String),
      }),
    ),
  }),
);

const DIALOGS = ["select", "confirm", "input", "editor"];

// Only LF ends an RPC frame. A CV can contain Unicode line separators.
async function* frames(
  child: ChildProcessWithoutNullStreams,
  asked: (id: string | undefined, line: string) => void,
  ended: PiAnswers["ended"] | undefined,
) {
  let part = "";
  for await (const chunk of child.stdout.setEncoding("utf8")) {
    if (typeof chunk !== "string") throw new PiFailure({ step: "transport" });
    part += chunk;
    let end = part.indexOf("\n");
    while (end >= 0) {
      const line = part.slice(0, end);
      const record = frame(line);
      part = part.slice(end + 1);
      end = part.indexOf("\n");
      if (record.type === "tool_execution_end" && record.toolCallId) ended?.(record.toolCallId);
      if (record.type !== "extension_ui_request") yield record;
      else if (record.method && DIALOGS.includes(record.method)) asked(record.id, line);
    }
  }
  throw new PiFailure({ step: "closed" });
}

function send(child: ChildProcessWithoutNullStreams, record: object) {
  child.stdin.write(JSON.stringify(record) + "\n");
}

/** Pi reads the words between two steps of the turn at work. */
function steering(child: ChildProcessWithoutNullStreams) {
  const steered = new Set<string>();
  return {
    steer: async (id: string, words: string) => {
      steered.add(id);
      send(child, { id, type: "prompt", message: words, streamingBehavior: "steer" });
    },
    steered: (id: string) => steered.has(id),
  };
}

/** Sends Pi what `answer` says to each dialog. One that fails ends the turn. */
const answering =
  (child: ChildProcessWithoutNullStreams, answer: PiAnswers["answer"], over: AbortSignal) =>
  (id: string | undefined, line: string) => {
    answer(line, over).then(
      (given) => send(child, { type: "extension_ui_response", id, ...given }),
      () => child.stdout.destroy(),
    );
  };

function launch(command: PiCommand, told: ToldPrograms | undefined) {
  const child = spawnTold({ ...command, windowsHide: true }, told);
  child.stderr.resume();
  child.on("error", () => child.stdout.destroy());
  child.stdin.on("error", () => child.stdout.destroy());
  // A launcher can exit while a descendant still holds its pipes.
  const exited = new Promise<void>((done) => {
    child.once("exit", () => {
      child.stdout.destroy();
      done();
    });
    child.once("error", () => done());
  });
  const readDone = Promise.withResolvers<void>();
  const over = new AbortController();
  let active = false;
  // Pi gets twenty seconds to start, so nothing waits for the person before the task is out.
  const answer: PiAnswers["answer"] = async (line, gone) =>
    active && command.answers ? command.answers.answer(line, gone) : { cancelled: true };
  const events = frames(child, answering(child, answer, over.signal), command.answers?.ended);
  async function request(type: string, data: object = {}) {
    send(child, { ...data, id: type, type });
    for (;;) {
      const { value } = await events.next();
      if (!value || value.type !== "response") continue;
      if (value.id !== type || value.command !== type || !value.success)
        throw new PiFailure({ step: type });
      return value.data;
    }
  }
  return {
    request,
    events,
    start(data: object) {
      active = true;
      send(child, { id: "prompt", type: "prompt", ...data });
    },
    ...steering(child),
    settled() {
      active = false;
      over.abort();
    },
    readDone: readDone.resolve,
    async close() {
      const deadline = setTimeout(() => child.kill("SIGKILL"), 2000);
      over.abort();
      try {
        if (active) {
          send(child, { type: "clear_queue", id: "clear" });
          send(child, { type: "abort", id: "stop" });
          await Promise.race([readDone.promise, exited]);
        }
        child.stdin.end();
        await exited;
      } finally {
        clearTimeout(deadline);
        child.stdout.destroy();
        child.stderr.destroy();
      }
    },
  };
}

type Rpc = ReturnType<typeof launch>;
const call = <A>(step: string, action: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({
    try: action,
    catch: (e) => (e instanceof PiFailure ? e : new PiFailure({ step })),
  });

function session<A>(command: PiCommand, work: (rpc: Rpc) => Effect.Effect<A, PiFailure>) {
  return Effect.scoped(
    Effect.acquireRelease(
      Effect.flatMap(TurnPrograms, (told) =>
        Effect.try({
          try: () => launch(command, told),
          catch: () => new PiFailure({ step: "launch" }),
        }),
      ),
      (rpc) => Effect.promise(() => rpc.close()),
    ).pipe(Effect.flatMap(work)),
  );
}

export const piModels = (command: PiCommand) =>
  session(command, (rpc) =>
    call("models", async () => catalog(await rpc.request("get_available_models")).models),
  );

type Frame = ReturnType<typeof frame>;

/** Notes what `event` says of the words sent into the turn, and whether it answers their sending. */
function heedSteers(rpc: Rpc, steers: Steers, task: { begun: boolean }, event: Frame) {
  if (event.type === "message_start" && role(event.message).role === "user") {
    // Pi names no id, but it reads the task first and then the words in the order they came.
    const [first] = steers.waiting();
    if (task.begun && first !== undefined) steers.read(first);
    task.begun = true;
  }
  const { id } = event;
  if (event.type !== "response" || id === undefined || !rpc.steered(id)) return false;
  if (!event.success || !queued(event.data)) steers.dropped(id);
  return true;
}

async function settled(rpc: Rpc, turn: HarnessTurn, signal: AbortSignal, steers: Steers) {
  let reason: string | undefined;
  let limit: Limit | undefined;
  let acknowledged = false;
  const task = { begun: false };
  const usage = piUsage(turn.usage);
  for await (const event of rpc.events) {
    if (heedSteers(rpc, steers, task, event)) continue;
    if (event.type === "response") {
      if (event.id === "clear" || event.id === "stop") continue;
      if (event.id !== "prompt" || event.command !== "prompt" || !event.success) {
        rpc.settled();
        throw new PiFailure({ step: "prompt" });
      }
      started(event.data);
      acknowledged = true;
      // Pi can take the task as it is told to stop, and a stopped turn never starts.
      if (!signal.aborted) turn.started?.();
      if (!signal.aborted) steers.open();
    }
    if (event.type === "agent_settled") {
      // Pi could start on words it has not read, so the end clears them as a stop does.
      if (steers.waiting().length === 0) rpc.settled();
      if (acknowledged && event.aborted === false && reason === "stop") return "completed";
      throw new PiFailure({ step: "incomplete", ...(limit ? { limit } : {}) });
    }
    if (event.type !== "message_end") continue;
    if (role(event.message).role !== "assistant") continue;
    usage(event.message);
    const reply = message(event.message);
    reason = reply.stopReason;
    limit = reason === "error" ? limitOfError(reply.errorMessage) : undefined;
    if (signal.aborted || (reason !== "stop" && reason !== "toolUse")) continue;
    const words = reply.content
      .filter((item) => item.type === "text")
      .map((item) => item.text)
      .join("");
    if (!words.trim()) continue;
    try {
      await turn.said?.(words);
    } catch (error) {
      // Storage errors belong to the workspace, outside the Pi protocol.
      return { error };
    }
  }
  throw new PiFailure({ step: "closed" });
}

/** What a turn has to run with. With no `model`, the person's own arguments name the one Pi runs. */
interface Picked {
  readonly model: PiModel | undefined;
  readonly effort: string | undefined;
  /** Pi runs with the person's own settings. A locked one could not keep its instructions. */
  readonly ownSetup: boolean;
}

async function prepare(rpc: Rpc, { model: selected, effort, ownSetup }: Picked) {
  const current = state(await rpc.request("get_state"));
  if (current.autoCompactionEnabled && !ownSetup) throw new PiFailure({ step: "state" });
  const { provider, id } = selected ?? current.model;
  const matches = (item: typeof current) =>
    item.model.provider === provider && item.model.id === id;
  if (!matches(current)) throw new PiFailure({ step: "selection" });
  if (effort === undefined) return current;
  if (!piThinkingLevels(current.model).some((level) => level === effort))
    throw new PiFailure({ step: "effort" });
  if (ownSetup) {
    // Pi took the level as it started. Set here, it could stay in the person's settings.
    if (current.thinkingLevel !== effort) throw new PiFailure({ step: "effort" });
    return current;
  }
  // Pi can acknowledge the request after adjusting the level to one the model supports.
  await rpc.request("set_thinking_level", { level: effort });
  const applied = state(await rpc.request("get_state"));
  if (!matches(applied) || applied.thinkingLevel !== effort)
    throw new PiFailure({ step: "effort" });
  return applied;
}

export const runPi = (
  command: PiCommand,
  turn: HarnessTurn,
  selected: PiModel | undefined,
  effort?: string,
) =>
  session(command, (rpc) =>
    Effect.gen(function* () {
      const ownSetup = command.answers !== undefined;
      const picked = { model: selected, effort, ownSetup };
      const current = yield* call("state", () => prepare(rpc, picked)).pipe(
        Effect.timeoutOrElse({
          duration: "20 seconds",
          orElse: () => Effect.fail(new PiFailure({ step: "startup" })),
        }),
      );
      if (turn.pictures?.length && !current.model.input?.includes("image"))
        return yield* Effect.fail(new PiFailure({ step: "pictures" }));
      const images = turn.pictures?.map((p) => ({
        type: "image",
        data: Buffer.from(p.bytes).toString("base64"),
        mimeType: "image/" + p.kind,
      }));
      yield* call("extension", () => unlink(command.ready));
      const result = yield* call("reply", (signal) => {
        rpc.start({ message: "ApplyCalm task:\n" + turn.task, images });
        const steers = steersOf(turn.takesWords, rpc.steer);
        return settled(rpc, turn, signal, steers).finally(() => {
          steers.end();
          rpc.readDone();
        });
      });
      return typeof result === "string" ? result : yield* Effect.die(result.error);
    }),
  );
