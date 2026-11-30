// ApplyCalm's stand-in tools served inside this process over the ACP connection (MCP over ACP),
// with no extra process. Effect's request-scoped MCP server answers each `mcp/message` as an
// in-process HTTP POST, built the way the ACP SDK's own fromMcpServer adapter builds it.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { McpOperationContext, McpOutcome } from "@agentclientprotocol/sdk/unstable";
import { Effect, Layer, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";
import { HttpRouter } from "effect/http";

type Json = any;

const Ping = Tool.make("ac_ping", {
  description: "ApplyCalm test tool. Echoes the text back.",
  parameters: Schema.Struct({ text: Schema.String }),
  success: Schema.String,
});

const AskUser = Tool.make("ac_ask_user", {
  description: "ApplyCalm test tool. Asks the person a question and waits for the answer.",
  parameters: Schema.Struct({ question: Schema.String }),
  success: Schema.String,
});

const tools = Toolkit.make(Ping, AskUser);

const NAME_FIELD: Record<string, string> = {
  "tools/call": "name",
  "prompts/get": "name",
  "resources/read": "uri",
};

export function makeToolServer(logFile: string, answerFile: string) {
  const log = (entry: Record<string, unknown>) =>
    appendFileSync(logFile, JSON.stringify({ t: Date.now(), ...entry }) + "\n");
  const handlers = tools.toLayer({
    ac_ping: ({ text }) =>
      Effect.sync(() => {
        log({ tool: "ac_ping", text });
        return `pong: ${text}`;
      }),
    ac_ask_user: ({ question }) =>
      Effect.gen(function* () {
        log({ tool: "ac_ask_user", event: "waiting", question });
        while (!existsSync(answerFile)) yield* Effect.sleep("100 millis");
        const answer = readFileSync(answerFile, "utf8");
        log({ tool: "ac_ask_user", event: "answered", answer });
        return answer;
      }).pipe(
        Effect.onInterrupt(() =>
          Effect.sync(() => log({ tool: "ac_ask_user", event: "interrupted" })),
        ),
      ),
  });
  const { handler, dispose } = HttpRouter.toWebHandler(
    McpServer.layerHttpRequestScoped({
      name: "applycalm",
      version: "0.0.0",
      path: "/",
      protocols: [McpProtocol.v2026_07_28],
      registrations: McpServer.toolkit(tools).pipe(Layer.provide(handlers)),
    }),
    { disableLogger: true },
  );

  // One `mcp/message` as the HTTP exchange an MCP 2026-07-28 client would send.
  const handle = async (cx: McpOperationContext): Promise<McpOutcome> => {
    const headers = new Headers({
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": cx.protocolVersion,
      "mcp-method": cx.method,
    });
    // MCP 2026-07-28 mirrors a request's tool name or resource URI into Mcp-Name, Base64 encoded.
    const field = NAME_FIELD[cx.method];
    const name = field === undefined ? undefined : cx.params?.[field];
    if (typeof name === "string")
      headers.set("mcp-name", `=?base64?${Buffer.from(name).toString("base64")}?=`);
    const response = await handler(
      new Request("http://localhost/", {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: cx.requestId,
          method: cx.method,
          params: cx.params,
        }),
        signal: cx.signal,
      }),
    );
    const text = await response.text();
    // A streamed answer ends with the JSON-RPC response as its last `data:` line.
    const message: Json = JSON.parse(
      response.headers.get("content-type")?.startsWith("text/event-stream")
        ? (text
            .split("\n")
            .filter((l) => l.startsWith("data:"))
            .at(-1)
            ?.slice(5) ?? "{}")
        : text,
    );
    log({
      mcp: cx.method,
      sessionId: cx.sessionId,
      toolCallId: cx.toolCallId,
      status: response.status,
    });
    return "error" in message ? { error: message.error } : { result: message.result };
  };
  return { handle, dispose };
}
