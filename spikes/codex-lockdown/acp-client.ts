// The Effect ACP client from spikes/effect-harness, changed for Codex: it passes ApplyCalm's
// MCP server in session/new, returns the whole session response, answers each permission
// request with `decide`, which sees the title of the tool call the request is about, and can
// serve ApplyCalm's MCP server over the ACP connection itself.
import { appendFileSync } from "node:fs";
// MCP over ACP (`mcp/message`) is only in the SDK's unstable entry, which re-exports the rest.
import * as acp from "@agentclientprotocol/sdk/unstable";
import { Context, Data, Effect, Layer, Queue, Stream } from "effect";
import { ChildProcess } from "effect/process";

export class AcpError extends Data.TaggedError("AcpError")<{ step: string; cause: unknown }> {}

export interface AcpOptions {
  command: string;
  args: ReadonlyArray<string>;
  cwd: string;
  env: Record<string, string>;
  wireLog: string;
  decide: (request: acp.RequestPermissionRequest, title: string | undefined) => "allow" | "refuse";
  // An MCP server to serve over this connection, declared in session/new as `type: "acp"`.
  mcpOverAcp?: acp.McpServerOptions;
}

export interface AcpClientShape {
  readonly pid: number;
  readonly acpServer: acp.McpServer | undefined;
  readonly initialize: () => Effect.Effect<acp.InitializeResponse, AcpError>;
  readonly newSession: (
    cwd: string,
    mcpServers: acp.McpServer[],
  ) => Effect.Effect<acp.NewSessionResponse, AcpError>;
  readonly prompt: (sessionId: string, text: string) => Effect.Effect<acp.StopReason, AcpError>;
  readonly cancel: (sessionId: string) => Effect.Effect<void, AcpError>;
  readonly updates: Stream.Stream<acp.SessionNotification>;
}

export class AcpClient extends Context.Service<AcpClient, AcpClientShape>()("AcpClient") {}

const wire = (file: string, direction: "out" | "in", chunk: Uint8Array) =>
  appendFileSync(
    file,
    JSON.stringify({ t: Date.now(), direction, text: new TextDecoder().decode(chunk) }) + "\n",
  );

const call = <A>(step: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new AcpError({ step, cause }) });

const answer = (
  request: acp.RequestPermissionRequest,
  decision: "allow" | "refuse",
): acp.RequestPermissionResponse => {
  const kind = decision === "allow" ? "allow_once" : "reject";
  const option = request.options.find((o) => o.kind.startsWith(kind));
  return option
    ? { outcome: { outcome: "selected", optionId: option.optionId } }
    : { outcome: { outcome: "cancelled" } };
};

const make = (options: AcpOptions) =>
  Effect.gen(function* () {
    const outbound = yield* Queue.unbounded<Uint8Array>();
    const updates = yield* Queue.unbounded<acp.SessionNotification>();
    // Codex's permission request carries no title, so remember each tool call's title.
    const titles = new Map<string, string>();
    const provider = new acp.McpOverAcpProvider();
    const handle = yield* ChildProcess.make(options.command, [...options.args], {
      cwd: options.cwd,
      env: options.env,
      extendEnv: false,
      stdin: { stream: Stream.fromQueue(outbound), endOnDone: true },
      forceKillAfter: "3 seconds",
    });
    const input = Stream.toReadableStream(
      handle.stdout.pipe(
        Stream.tap((chunk) => Effect.sync(() => wire(options.wireLog, "in", chunk))),
      ),
    );
    const output = new WritableStream<Uint8Array>({
      write: (chunk) => {
        wire(options.wireLog, "out", chunk);
        Queue.offerUnsafe(outbound, chunk);
      },
    });
    const connection = acp
      .client({ name: "applycalm-codex-spike" })
      .onNotification(acp.methods.client.session.update, ({ params }) => {
        const u = params.update;
        if ((u.sessionUpdate === "tool_call" || u.sessionUpdate === "tool_call_update") && u.title)
          titles.set(u.toolCallId, u.title);
        Queue.offerUnsafe(updates, params);
      })
      .onRequest(acp.methods.client.session.requestPermission, ({ params }) => {
        const title = params.toolCall.title ?? titles.get(params.toolCall.toolCallId);
        return answer(params, options.decide(params, title));
      })
      .onRequest(acp.methods.client.mcp.message, provider.handleRequest)
      .connect(acp.ndJsonStream(output, input));
    yield* Effect.addFinalizer(() => Effect.sync(() => connection.close()));
    const registration = options.mcpOverAcp
      ? provider.registerServer(connection.agent, options.mcpOverAcp)
      : undefined;
    if (registration)
      yield* Effect.addFinalizer(() => Effect.promise(() => registration.dispose()));

    return AcpClient.of({
      pid: handle.pid,
      acpServer: registration?.declaration,
      initialize: () =>
        call("initialize", () =>
          connection.agent.request(acp.methods.agent.initialize, {
            protocolVersion: 1,
            clientCapabilities: {
              fs: { readTextFile: false, writeTextFile: false },
              terminal: false,
            },
            clientInfo: { name: "applycalm-codex-spike", version: "0.0.0" },
          }),
        ),
      newSession: (cwd, mcpServers) =>
        call("session/new", () =>
          connection.agent.request(acp.methods.agent.session.new, { cwd, mcpServers }),
        ),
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
