import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access } from "node:fs/promises";
import { Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import { Data, Effect } from "effect";
import { searchResults } from "./search.ts";
import type { HarnessTurn, SearchTurn } from "../harness.ts";

export interface AcpCommand {
  readonly searchReady?: string;
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
}

export class AcpFailure extends Data.TaggedError("AcpFailure")<{ step: string }> {}

const call = <A>(step: string, run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: () => new AcpFailure({ step }) });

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

function start(command: AcpCommand, update: (notification: acp.SessionNotification) => void) {
  const child = spawn(command.program, command.args, {
    env: command.env,
    cwd: command.cwd,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const closed = new Promise<void>((done) => child.once("close", () => done()));
  const connection = connect(child, update);
  return {
    agent: connection.agent,
    async stop() {
      connection.close();
      child.stdin.end();
      const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
      try {
        await closed;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

const bounded = { stopWaitingOnCancel: true };
const open = (agent: acp.ClientContext, cwd: string) =>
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
    if (hello.protocolVersion !== 1 || !hello.agentCapabilities?.sessionCapabilities?.delete)
      return yield* Effect.fail(new AcpFailure({ step: "capabilities" }));
    return yield* call("new", (signal) =>
      agent.request(
        session.new,
        { cwd, mcpServers: [] },
        { ...bounded, cancellationSignal: AbortSignal.any([signal, timeout]) },
      ),
    );
  });

export function acceptsSelection(response: acp.NewSessionResponse, model: string) {
  const options = response.configOptions ?? [];
  return [
    ["mode", "applycalm"],
    ["model", model],
  ].every(([id, value]) => {
    const matches = options.filter((option) => option.id === id);
    const only = matches[0];
    return (
      matches.length === 1 &&
      only?.type === "select" &&
      only.currentValue === value &&
      only.options.some((choice) => "value" in choice && choice.value === value)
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

const openAcp = (command: AcpCommand, update: (event: acp.SessionNotification) => void) =>
  Effect.gen(function* () {
    const { agent } = yield* Effect.acquireRelease(
      Effect.sync(() => start(command, update)),
      (process) => Effect.promise(() => process.stop()),
    );
    const opened = yield* Effect.acquireRelease(open(agent, command.cwd), ({ sessionId }) =>
      call("cleanup", () =>
        agent.request(
          session.delete,
          { sessionId },
          { ...bounded, cancellationSignal: AbortSignal.timeout(5000) },
        ),
      ).pipe(Effect.orDie),
    );
    return { agent, opened };
  });

export const acpModels = (command: AcpCommand) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { opened } = yield* openAcp(command, () => undefined);
      const model = opened.configOptions?.find((o) => o.id === "model");
      if (model?.type !== "select") return yield* Effect.fail(new AcpFailure({ step: "models" }));
      return model.options.flatMap((item) =>
        "value" in item ? [{ id: item.value, name: item.name }] : [],
      );
    }),
  );

export const runAcp = (command: AcpCommand, turn: HarnessTurn | SearchTurn, model: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      let active: string | undefined;
      let words = "";
      const found = searchResults();
      const addresses: string[] = [];
      const { opened, agent } = yield* openAcp(command, ({ sessionId, update }) => {
        if (sessionId !== active) return;
        if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
          words += update.content.text;
        if ("found" in turn) {
          if (update.sessionUpdate === "tool_call") words = "";
          addresses.push(...found(update));
        }
      });
      if (!acceptsSelection(opened, model))
        return yield* Effect.fail(new AcpFailure({ step: "selection" }));
      if (command.searchReady) {
        const ready = command.searchReady;
        yield* call("search", () => access(ready));
      }
      active = opened.sessionId;
      const result = yield* call("prompt", (signal) =>
        agent.request(
          session.prompt,
          {
            sessionId: opened.sessionId,
            prompt: content(turn),
          },
          { ...bounded, cancellationSignal: signal },
        ),
      );
      if ("found" in turn && addresses.length > 0)
        yield* Effect.promise(() => turn.found(addresses));
      const said = turn.said;
      if (words && said) yield* Effect.promise(() => said(words));
      return result.stopReason === "end_turn" ? "completed" : result.stopReason;
    }),
  );
