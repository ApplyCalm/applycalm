import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { access } from "node:fs/promises";
import { Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { Data, Effect, Exit, Option } from "effect";
import type { AcpAsks } from "./asks.ts";
import { choices, levelsOf, listOf, type Options } from "./options.ts";
import { searchResults } from "./search.ts";
import { bounded, prompting, type Session } from "./prompting.ts";
import type { SteersBy } from "./steer.ts";
import { acpUsage, type Counts } from "./usage.ts";
import type { HarnessTurn, ListedModel, SearchTurn } from "../harness.ts";
import { type Limit, limitOfError } from "../usage-limits.ts";
import { spawnTold, type ToldPrograms, TurnPrograms } from "../turn-programs.ts";

export interface AcpCommand {
  readonly searchReady?: string;
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  /** What the session starts with, for an agent that takes its tool server and prompt here. */
  readonly session?: Pick<acp.NewSessionRequest, "mcpServers" | "_meta">;
  /** The options set on the new session and then checked, in place of the OpenCode agent's own. */
  readonly select?: readonly Selection[];
  /** The mode the session works in, for an agent whose modes are no option. */
  readonly mode?: string;
  /** Options set before those, where the session has them, as not every version does. */
  readonly ifOffered?: readonly Selection[];
  /** What ApplyCalm says it can do, in the agent's own words. */
  readonly clientMeta?: Record<string, unknown>;
  /**
   * Whether a tool call the agent reports is one it may make, or undefined when the report does not
   * say which tool it is. Any other call ends the turn.
   */
  readonly allows?: (call: acp.SessionUpdate) => boolean | undefined;
  /** Who answers what the agent asks before it acts. Without it, each request is cancelled. */
  readonly permits?: AcpAsks;
  /** The option that holds the reasoning levels of the model in use. A model with none leaves it out. */
  readonly levels?: string;
  /** The level the turn runs at, or undefined for the agent's own. */
  readonly effort?: string | undefined;
  /** How the agent counts what a turn used, where that differs from the protocol's own words. */
  readonly counts?: Counts;
  /** How the agent of this version takes words while it works, when it does. */
  readonly steers?: (version: string | undefined) => SteersBy | undefined;
}

export type Selection = readonly [id: string, value: string];

/** What failed, and the person's usage limit when that is what ended the turn. */
export class AcpFailure extends Data.TaggedError("AcpFailure")<{ step: string; limit?: Limit }> {}

// The protocol's own code for a session that needs the person to sign in first.
const AUTH_REQUIRED = -32000;
const call = <A>(step: string, run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) => {
      if (!(error instanceof acp.RequestError)) return new AcpFailure({ step });
      if (error.code === AUTH_REQUIRED) return new AcpFailure({ step: "sign-in" });
      const limit = step === "prompt" ? limitOfError(error) : undefined;
      return new AcpFailure({ step, ...(limit ? { limit } : {}) });
    },
  });

const session = acp.methods.agent.session;
const client = acp.methods.client.session;

type MaybePromise<A> = A | Promise<A>;

function connect(
  child: ChildProcessWithoutNullStreams,
  update: (notification: acp.SessionNotification) => void,
  permits: AcpAsks | undefined,
) {
  const bytes = child.stdout.iterator();
  const input = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await bytes.next();
      if (chunk.done) controller.close();
      else if (Buffer.isBuffer(chunk.value)) controller.enqueue(chunk.value);
      else controller.error(new AcpFailure({ step: "transport" }));
    },
  });
  const output = Writable.toWeb(child.stdin);
  const question = permits?.question;
  const app = acp.client({ name: "applycalm" });
  if (question)
    app.onRequest(
      question.method,
      (params) => params,
      ({ params, signal }) => question.answer(params, signal),
    );
  const connection = app
    .onRequest(
      client.requestPermission,
      ({ params, signal }): MaybePromise<acp.RequestPermissionResponse> =>
        permits?.answer(params, signal) ?? { outcome: { outcome: "cancelled" } },
    )
    .onNotification(client.update, ({ params }) => update(params))
    .connect(acp.ndJsonStream(output, input));
  child.stderr.resume();
  child.once("error", () => connection.close());
  child.stdin.on("error", () => connection.close());
  return connection;
}

/** Hears one update. The answer is whether the agent is still within its lockdown. */
type Hears = (notification: acp.SessionNotification) => boolean;

function start(command: AcpCommand, hears: Hears, told: ToldPrograms | undefined) {
  const child = spawnTold({ ...command, windowsHide: true }, told);
  const exited = new Promise<void>((done) => {
    if (child.pid === undefined) done();
    else child.once("exit", () => done());
  });
  // An agent past its lockdown gets no time to go on, whatever else the turn still waits for.
  const update = (notification: acp.SessionNotification) => {
    command.permits?.heard(notification.update);
    if (!hears(notification)) child.kill("SIGKILL");
  };
  const connection = connect(child, update, command.permits);
  return {
    agent: connection.agent,
    async stop() {
      connection.close();
      child.stdin.end();
      if (child.pid === undefined) return;
      const force = setTimeout(() => child.kill("SIGKILL"), 2000);
      try {
        await Promise.race([
          exited,
          new Promise<void>((done) => {
            const deadline = setTimeout(done, 3000);
            void exited.then(() => clearTimeout(deadline));
          }),
        ]);
      } finally {
        clearTimeout(force);
        child.stdout.destroy();
        child.stderr.destroy();
      }
    },
  };
}

const LOCKDOWN = "lockdown";
const within = (timeout: AbortSignal) => (signal: AbortSignal) => ({
  ...bounded,
  cancellationSignal: AbortSignal.any([signal, timeout]),
});

/** Sets options of an open session one after another, within one time limit. */
const settingOf =
  (agent: acp.ClientContext, sessionId: string, limits: ReturnType<typeof within>) =>
  (step: string, [configId, value]: Selection) =>
    call(step, (signal) =>
      agent.request(session.setConfigOption, { sessionId, configId, value }, limits(signal)),
    ).pipe(Effect.map(({ configOptions }) => configOptions));

/** Sets the turn's level, which no agent may answer with another. */
const atLevel = (command: AcpCommand, options: Options, set: ReturnType<typeof settingOf>) =>
  Effect.gen(function* () {
    const { effort, levels } = command;
    if (effort === undefined) return options;
    const refused = new AcpFailure({ step: "effort" });
    if (levels === undefined || !levelsOf(options, levels).includes(effort))
      return yield* Effect.fail(refused);
    const applied = yield* set("effort", [levels, effort]);
    if (listOf(applied, levels)?.currentValue !== effort) return yield* Effect.fail(refused);
    return applied;
  });

const open = (agent: acp.ClientContext, command: AcpCommand) =>
  Effect.gen(function* () {
    const timeout = AbortSignal.timeout(20000);
    const hello = yield* call("initialize", (signal) =>
      agent.request(
        acp.methods.agent.initialize,
        {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false,
            ...(command.clientMeta && { _meta: command.clientMeta }),
          },
          clientInfo: { name: "applycalm", version: "0.0.1" },
        },
        { ...bounded, cancellationSignal: AbortSignal.any([signal, timeout]) },
      ),
    );
    const can = hello.agentCapabilities?.sessionCapabilities;
    if (hello.protocolVersion !== 1 || (!command.session && !can?.delete))
      return yield* Effect.fail(new AcpFailure({ step: "capabilities" }));
    const { cwd, session: begins = { mcpServers: [] } } = command;
    const begun = yield* call("new", (signal) =>
      agent.request(session.new, { cwd, ...begins }, within(timeout)(signal)),
    );
    const remove = can?.delete ? session.delete : can?.close ? session.close : undefined;
    return { begun, remove, version: hello.agentInfo?.version };
  });

/** The open session with the command's options and level set. */
const settled = (agent: acp.ClientContext, command: AcpCommand, begun: acp.NewSessionResponse) =>
  Effect.gen(function* () {
    const { sessionId } = begun;
    const limits = within(AbortSignal.timeout(20000));
    const set = settingOf(agent, sessionId, limits);
    const { mode: modeId } = command;
    if (modeId !== undefined)
      yield* call("selection", (signal) =>
        agent.request(session.setMode, { sessionId, modeId }, limits(signal)),
      );
    let configOptions = begun.configOptions ?? null;
    for (const [id, value] of command.ifOffered ?? []) {
      if (listOf(configOptions, id) === undefined) continue;
      configOptions = yield* set("selection", [id, value]);
      if (listOf(configOptions, id)?.currentValue !== value)
        return yield* Effect.fail(new AcpFailure({ step: "selection" }));
    }
    for (const selection of command.select ?? [])
      configOptions = yield* set("selection", selection);
    configOptions = (yield* atLevel(command, configOptions, set)) ?? null;
    return { ...begun, configOptions };
  });

export function acceptsSelection(
  response: acp.NewSessionResponse,
  model: string,
  select: readonly Selection[] = [
    ["mode", "applycalm"],
    ["model", model],
  ],
) {
  const options = response.configOptions ?? [];
  return select.every(([id, value]) => {
    const matches = options.filter((option) => option.id === id);
    const only = matches[0];
    return (
      matches.length === 1 &&
      only?.type === "select" &&
      only.currentValue === value &&
      choices(only.options).some((choice) => choice.value === value)
    );
  });
}

function withSession<A>(
  command: AcpCommand,
  hears: Hears,
  work: (session: Session) => Effect.Effect<A, AcpFailure>,
  deletionFailed?: () => void,
) {
  return Effect.scoped(
    Effect.gen(function* () {
      const { agent } = yield* Effect.acquireRelease(
        Effect.map(TurnPrograms, (told) => start(command, hears, told)),
        (process) => Effect.promise(() => process.stop()),
      );
      return yield* Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const { begun, remove, version } = yield* restore(open(agent, command));
          // A session exists from here on, so an option the agent refuses still ends with cleanup.
          const worked = settled(agent, command, begun).pipe(
            Effect.flatMap((opened) => work({ agent, opened, version })),
          );
          // Keep deletion failures in the typed error channel so an accepted CV survives cleanup.
          const result = yield* Effect.exit(restore(worked));
          // That agent was killed, so nothing is left to close its session.
          if (Option.getOrUndefined(Exit.findErrorOption(result))?.step === LOCKDOWN)
            return yield* result;
          const removed = yield* Effect.exit(
            call("cleanup", async () => {
              if (!remove) return;
              await agent.request(
                remove,
                { sessionId: begun.sessionId },
                { ...bounded, cancellationSignal: AbortSignal.timeout(5000) },
              );
            }),
          );
          if (Exit.isFailure(removed)) deletionFailed?.();
          if (Exit.isFailure(result)) return yield* result;
          // OpenCode keeps a session it did not delete. The others end theirs with their process.
          if (!command.session) yield* removed;
          return result.value;
        }),
      );
    }),
  );
}

interface Offers {
  readonly deletionFailed?: (() => void) | undefined;
  /** The models the person may pick, of the ids the agent lists. Every one when left out. */
  readonly offered?: (models: readonly string[]) => readonly string[];
}

/**
 * The models an agent lists, each with its levels, which it names only for the model in use. One it
 * will not switch to has none that are known.
 */
export const acpModels = (command: AcpCommand, { deletionFailed, offered }: Offers = {}) =>
  withSession(
    command,
    () => true,
    ({ agent, opened }) =>
      Effect.gen(function* () {
        const model = listOf(opened.configOptions, "model");
        if (!model) return yield* Effect.fail(new AcpFailure({ step: "models" }));
        const listed = choices(model.options);
        const ids = listed.map((item) => item.value);
        const kept = new Set(offered ? offered(ids) : ids);
        const set = settingOf(agent, opened.sessionId, within(AbortSignal.timeout(20000)));
        const readLevels = ({ value: id, name }: (typeof listed)[number]) =>
          set("levels", ["model", id]).pipe(
            Effect.map((options): ListedModel => {
              const switched = listOf(options, "model")?.currentValue === id;
              const reasoningEfforts = levelsOf(options, command.levels);
              return { id, name, ...(switched ? { reasoningEfforts } : {}) };
            }),
            Effect.catch(() => Effect.succeed<ListedModel>({ id, name })),
          );
        return yield* Effect.forEach(
          listed.filter((item) => kept.has(item.value)),
          readLevels,
        );
      }),
    deletionFailed,
  );

export function replies(turn: HarnessTurn | SearchTurn) {
  let message: string | null | undefined;
  let words = "";
  const found = searchResults();
  const addresses: string[] = [];
  let pending = Promise.resolve();
  let failure: { error: unknown } | undefined;
  const flush = () => {
    const text = words;
    words = "";
    const said = turn.said;
    if (!said || !text.trim()) return;
    pending = pending
      .then(() => said(text))
      .catch((error: unknown) => {
        failure ??= { error };
      });
  };
  const nextMessage = () => {
    if ("found" in turn) words = "";
    else flush();
  };
  return {
    receive(update: acp.SessionUpdate) {
      if ("found" in turn) addresses.push(...found(update));
      if (update.sessionUpdate === "tool_call") nextMessage();
      if (update.sessionUpdate !== "agent_message_chunk" || update.content.type !== "text") return;
      if (update.messageId !== message) nextMessage();
      message = update.messageId;
      words += update.content.text;
    },
    async finish() {
      flush();
      await pending;
      if (failure) throw failure.error;
      if ("found" in turn && addresses.length > 0) await turn.found(addresses);
    },
  };
}

const lockdown = () => new AcpFailure({ step: LOCKDOWN });

// Only a later update of a call can leave out the tool's name. An allowed call is known by its id.
function callsOf({ allows }: AcpCommand) {
  const known = new Set<string>();
  return (update: acp.SessionUpdate): boolean => {
    if (!allows) return true;
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update")
      return true;
    const verdict = allows(update);
    if (verdict) known.add(update.toolCallId);
    return verdict ?? (update.sessionUpdate === "tool_call_update" && known.has(update.toolCallId));
  };
}

export const runAcp = (
  command: AcpCommand,
  turn: HarnessTurn | SearchTurn,
  model: string,
  deletionFailed?: () => void,
) =>
  Effect.suspend(() => {
    let active: string | undefined;
    const answers = replies(turn);
    const usage = acpUsage(turn.usage, model, command.counts ?? {});
    let prompts: ReturnType<typeof prompting> | undefined;
    const locked = new AbortController();
    const allowed = callsOf(command);
    const receive = ({ sessionId, update }: acp.SessionNotification) => {
      if (sessionId !== active || locked.signal.aborted) return true;
      if (allowed(update)) {
        answers.receive(update);
        usage.hear(update);
        prompts?.hear(update);
      } else locked.abort();
      return !locked.signal.aborted;
    };
    return withSession(
      command,
      receive,
      (at) =>
        Effect.gen(function* () {
          const { opened } = at;
          if (!acceptsSelection(opened, model, command.select))
            return yield* Effect.fail(new AcpFailure({ step: "selection" }));
          if (command.searchReady) {
            const ready = command.searchReady;
            yield* call("search", () => access(ready));
          }
          active = opened.sessionId;
          turn.started?.();
          const asked = prompting(command, turn, at, usage);
          prompts = asked;
          const result = yield* call("prompt", (signal) =>
            asked.run(AbortSignal.any([signal, locked.signal])),
          ).pipe(
            Effect.mapError((error) => (locked.signal.aborted ? lockdown() : error)),
            Effect.ensuring(
              Effect.promise(() => {
                active = undefined;
                return answers.finish();
              }),
            ),
          );
          if (locked.signal.aborted) return yield* Effect.fail(lockdown());
          return result === "end_turn" ? "completed" : result;
        }),
      deletionFailed,
    );
  });
