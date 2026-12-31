// The ACP client as an Effect service. Effect owns the agent process and its
// lifetime. The official SDK only frames and types the wire messages.
import * as acp from "@agentclientprotocol/sdk";
import { Context, Data, Effect, Layer, Queue, Stream } from "effect";
import { ChildProcess } from "effect/process";
import { wireLog } from "./wire-log.ts";

export class AcpError extends Data.TaggedError("AcpError")<{ step: string; cause: unknown }> {}

export interface AcpOptions {
  command: string;
  args: ReadonlyArray<string>;
  cwd: string;
  env: Record<string, string>;
  wireLog: string;
}

export interface AcpClientShape {
  readonly pid: number;
  readonly initialize: (version: number) => Effect.Effect<acp.InitializeResponse, AcpError>;
  readonly newSession: (cwd: string) => Effect.Effect<string, AcpError>;
  readonly prompt: (sessionId: string, text: string) => Effect.Effect<acp.StopReason, AcpError>;
  readonly cancel: (sessionId: string) => Effect.Effect<void, AcpError>;
  readonly updates: Stream.Stream<acp.SessionNotification>;
}

export class AcpClient extends Context.Service<AcpClient, AcpClientShape>()("AcpClient") {}

const call = <A>(step: string, run: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new AcpError({ step, cause }) });

const make = (options: AcpOptions) =>
  Effect.gen(function* () {
    const outbound = yield* Queue.unbounded<Uint8Array>();
    const updates = yield* Queue.unbounded<acp.SessionNotification>();
    const handle = yield* ChildProcess.make(options.command, [...options.args], {
      cwd: options.cwd,
      env: options.env,
      extendEnv: false,
      stdin: { stream: Stream.fromQueue(outbound), endOnDone: true },
      forceKillAfter: "3 seconds",
    });
    const incoming = wireLog(options.wireLog, "in");
    const outgoing = wireLog(options.wireLog, "out");
    // Closing the SDK connection cancels the reader but leaves the writer open.
    yield* Effect.addFinalizer(() => Effect.sync(outgoing.end));
    const input = Stream.toReadableStream(
      handle.stdout.pipe(
        Stream.tap((chunk) => Effect.sync(() => incoming.write(chunk))),
        Stream.ensuring(Effect.sync(incoming.end)),
      ),
    );
    const output = new WritableStream<Uint8Array>({
      write: (chunk) => {
        outgoing.write(chunk);
        Queue.offerUnsafe(outbound, chunk);
      },
    });
    const connection = acp
      .client({ name: "applycalm-effect-spike" })
      .onNotification(acp.methods.client.session.update, ({ params }) => {
        Queue.offerUnsafe(updates, params);
      })
      .onRequest(acp.methods.client.session.requestPermission, () => ({
        outcome: { outcome: "cancelled" as const },
      }))
      .connect(acp.ndJsonStream(output, input));
    yield* Effect.addFinalizer(() => Effect.sync(() => connection.close()));

    return AcpClient.of({
      pid: handle.pid,
      initialize: (version) =>
        call("initialize", () =>
          connection.agent.request(acp.methods.agent.initialize, {
            protocolVersion: version,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false,
            },
            clientInfo: { name: "applycalm-effect-spike", version: "0.0.0" },
          }),
        ),
      newSession: (cwd) =>
        call("session/new", () =>
          connection.agent.request(acp.methods.agent.session.new, { cwd, mcpServers: [] }),
        ).pipe(Effect.map((response) => response.sessionId)),
      prompt: (sessionId, text) =>
        call("session/prompt", () =>
          connection.agent.request(acp.methods.agent.session.prompt, {
            sessionId,
            prompt: [{ type: "text", text }],
          }),
        ).pipe(Effect.map((response) => response.stopReason)),
      cancel: (sessionId) =>
        call("session/cancel", () =>
          connection.agent.notify(acp.methods.agent.session.cancel, { sessionId }),
        ),
      updates: Stream.fromQueue(updates),
    });
  });

export const layer = (options: AcpOptions) => Layer.effect(AcpClient, make(options));
