import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access } from "node:fs/promises";
import { Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { Data, Effect, Exit, Option } from "effect";
import { searchResults } from "./search.ts";
import { acpSteers, type Asks, type SteersBy } from "./steer.ts";
import type { HarnessTurn, SearchTurn } from "../harness.ts";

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
  /**
   * Whether a tool call the agent reports is one it may make, or undefined when the report does not
   * say which tool it is. Any other call ends the turn.
   */
  readonly allows?: (call: acp.SessionUpdate) => boolean | undefined;
  /** How the agent of this version takes words while it works, when it does. */
  readonly steers?: (version: string | undefined) => SteersBy | undefined;
}

export type Selection = readonly [id: string, value: string];

export class AcpFailure extends Data.TaggedError("AcpFailure")<{ step: string }> {}

// The protocol's own code for a session that needs the person to sign in first.
const AUTH_REQUIRED = -32000;
const call = <A>(step: string, run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new AcpFailure({
        step: error instanceof acp.RequestError && error.code === AUTH_REQUIRED ? "sign-in" : step,
      }),
  });

const session = acp.methods.agent.session;
const client = acp.methods.client.session;

function connect(
  child: ChildProcessWithoutNullStreams,
  update: (notification: acp.SessionNotification) => void,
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
  const connection = acp
    .client({ name: "applycalm" })
    .onRequest(client.requestPermission, (): acp.RequestPermissionResponse => ({
      outcome: { outcome: "cancelled" },
    }))
    .onNotification(client.update, ({ params }) => update(params))
    .connect(acp.ndJsonStream(output, input));
  child.stderr.resume();
  child.once("error", () => connection.close());
  child.stdin.on("error", () => connection.close());
  return connection;
}

/** Hears one update. The answer is whether the agent is still within its lockdown. */
type Hears = (notification: acp.SessionNotification) => boolean;

function start(command: AcpCommand, hears: Hears) {
  const child = spawn(command.program, command.args, {
    env: command.env,
    cwd: command.cwd,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const exited = new Promise<void>((done) => {
    if (child.pid === undefined) done();
    else child.once("exit", () => done());
  });
  // An agent past its lockdown gets no time to go on, whatever else the turn still waits for.
  const connection = connect(child, (notification) => {
    if (!hears(notification)) child.kill("SIGKILL");
  });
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
const bounded = { stopWaitingOnCancel: true };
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
          },
          clientInfo: { name: "applycalm", version: "0.0.1" },
        },
        { ...bounded, cancellationSignal: AbortSignal.any([signal, timeout]) },
      ),
    );
    const can = hello.agentCapabilities?.sessionCapabilities;
    if (hello.protocolVersion !== 1 || (!command.session && !can?.delete))
      return yield* Effect.fail(new AcpFailure({ step: "capabilities" }));
    const limits = (signal: AbortSignal) => ({
      ...bounded,
      cancellationSignal: AbortSignal.any([signal, timeout]),
    });
    const { cwd, session: begins = { mcpServers: [] }, select = [] } = command;
    let opened = yield* call("new", (signal) =>
      agent.request(session.new, { cwd, ...begins }, limits(signal)),
    );
    for (const [configId, value] of select) {
      const { sessionId } = opened;
      const { configOptions } = yield* call("selection", (signal) =>
        agent.request(session.setConfigOption, { sessionId, configId, value }, limits(signal)),
      );
      opened = { ...opened, configOptions };
    }
    const remove = can?.delete ? session.delete : can?.close ? session.close : undefined;
    return { opened, remove, version: hello.agentInfo?.version };
  });

function choices(options: acp.SessionConfigSelectOptions) {
  return options.flatMap((item) => ("value" in item ? [item] : item.options));
}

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

function content(turn: HarnessTurn | SearchTurn): acp.ContentBlock[] {
  const prompt: acp.ContentBlock[] = [{ type: "text", text: "ApplyCalm task:\n" + turn.task }];
  for (const picture of "pictures" in turn ? (turn.pictures ?? []) : [])
    prompt.push({
      type: "image",
      mimeType: `image/${picture.kind}`,
      data: Buffer.from(picture.bytes).toString("base64"),
    });
  return prompt;
}

interface Session {
  readonly agent: acp.ClientContext;
  readonly opened: acp.NewSessionResponse;
  readonly version: string | undefined;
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
        Effect.sync(() => start(command, hears)),
        (process) => Effect.promise(() => process.stop()),
      );
      return yield* Effect.uninterruptibleMask((restore) =>
        Effect.gen(function* () {
          const { opened, remove, version } = yield* restore(open(agent, command));
          // Keep deletion failures in the typed error channel so an accepted CV survives cleanup.
          const result = yield* Effect.exit(restore(work({ agent, opened, version })));
          // That agent was killed, so nothing is left to close its session.
          if (Option.getOrUndefined(Exit.findErrorOption(result))?.step === LOCKDOWN)
            return yield* result;
          const removed = yield* Effect.exit(
            call("cleanup", async () => {
              if (!remove) return;
              await agent.request(
                remove,
                { sessionId: opened.sessionId },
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

export const acpModels = (command: AcpCommand, deletionFailed?: () => void) =>
  withSession(
    command,
    () => true,
    ({ opened }) =>
      Effect.gen(function* () {
        const model = opened.configOptions?.find((o) => o.id === "model");
        if (model?.type !== "select") return yield* Effect.fail(new AcpFailure({ step: "models" }));
        return choices(model.options).map((item) => ({ id: item.value, name: item.name }));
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

/** Sends the turn's task, and the person's words while the agent works on it. */
function prompting(command: AcpCommand, turn: HarnessTurn | SearchTurn, at: Session) {
  let steers: ReturnType<typeof acpSteers> | undefined;
  let working = false;
  return {
    hear(update: acp.SessionUpdate) {
      steers?.hear(update);
      // The agent can take prompts in any order, so no words go before it is at work on the task.
      if (!working) steers?.open();
      working = true;
    },
    async run(cancellationSignal: AbortSignal) {
      const { sessionId } = at.opened;
      const limits = { ...bounded, cancellationSignal };
      const ask = (prompt: acp.ContentBlock[]) =>
        at.agent.request(session.prompt, { sessionId, prompt }, limits);
      const asks: Asks = {
        prompt: (text) => ask([{ type: "text", text }]),
        request: (method, params) => at.agent.request(method, { sessionId, ...params }, limits),
      };
      const by = command.steers?.(at.version);
      if (by && "takesWords" in turn) steers = acpSteers(by, asks, turn.takesWords);
      try {
        const { stopReason } = await ask(content(turn));
        if (stopReason !== "end_turn" || !steers) return stopReason;
        return await steers.settled();
      } finally {
        steers?.end();
      }
    },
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
    let prompts: ReturnType<typeof prompting> | undefined;
    const locked = new AbortController();
    const allowed = callsOf(command);
    const receive = ({ sessionId, update }: acp.SessionNotification) => {
      if (sessionId !== active || locked.signal.aborted) return true;
      if (allowed(update)) {
        answers.receive(update);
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
          const asked = prompting(command, turn, at);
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
