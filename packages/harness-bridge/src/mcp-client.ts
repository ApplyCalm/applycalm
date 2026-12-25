// A small MCP client over HTTP, as Codex calls ApplyCalm's tool server. The fake harness and the
// tool server's tests use it.
import { Schema } from "effect";

/** Where a run's tool server listens, and the token a request must carry. */
export interface ServerAddress {
  readonly url: string;
  readonly authorization: string;
}

const Reply = Schema.Struct({
  result: Schema.optionalKey(Schema.Unknown),
  error: Schema.optionalKey(Schema.Struct({ code: Schema.Number, message: Schema.String })),
});
/** A JSON-RPC answer: a tool's result, or the server's refusal of the call. */
export type McpReply = typeof Reply.Type;
const readReply = Schema.decodeUnknownSync(Schema.fromJsonString(Reply));

/** The body of a JSON answer, or the last event of a streamed one. */
function bodyOf(text: string, type: string | null): string {
  if (!(type ?? "").includes("text/event-stream")) return text;
  const data = text.split("\n").filter((line) => line.startsWith("data:"));
  return (data.at(-1) ?? "").slice("data:".length).trim();
}

export interface Connection {
  readonly call: (method: string, params: object) => Promise<McpReply>;
}

/** Opens a session on the server, with the run's token unless `authorization` replaces it. */
export async function connect(
  server: ServerAddress,
  authorization = server.authorization,
): Promise<Connection> {
  let session: string | null = null;
  let id = 0;
  async function post(message: object): Promise<Response> {
    return fetch(server.url, {
      method: "POST",
      headers: {
        authorization,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        // A connection kept from the call before may be closing by the time this one is sent.
        connection: "close",
        ...(session === null ? {} : { "mcp-session-id": session }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...message }),
    });
  }
  async function call(method: string, params: object) {
    id += 1;
    const response = await post({ id, method, params });
    if (!response.ok) throw new Error(`${method} answered ${response.status}`);
    session = response.headers.get("mcp-session-id") ?? session;
    return readReply(bodyOf(await response.text(), response.headers.get("content-type")));
  }
  await call("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "applycalm-fake-harness", version: "0.0.0" },
  });
  await post({ method: "notifications/initialized" });
  return { call };
}
