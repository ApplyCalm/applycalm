// A small MCP client over HTTP for the tests, as Codex calls the tool server.
import { Schema } from "effect";
import type { ToolServer } from "../../src/tools/server.ts";

const Reply = Schema.Struct({
  result: Schema.optionalKey(Schema.Unknown),
  error: Schema.optionalKey(Schema.Struct({ code: Schema.Number, message: Schema.String })),
});
const readReply = Schema.decodeUnknownSync(Schema.fromJsonString(Reply));

/** The body of a JSON answer, or the last event of a streamed one. */
function bodyOf(text: string, type: string | null): string {
  if (!(type ?? "").includes("text/event-stream")) return text;
  const data = text.split("\n").filter((line) => line.startsWith("data:"));
  return (data.at(-1) ?? "").slice("data:".length).trim();
}

export interface Connection {
  readonly call: (method: string, params: object) => Promise<typeof Reply.Type>;
}

/** Opens a session on the server, with the run's token unless `authorization` replaces it. */
export async function connect(
  server: ToolServer,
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
    clientInfo: { name: "applycalm-tests", version: "0.0.0" },
  });
  await post({ method: "notifications/initialized" });
  return { call };
}

/** The response to a request without the run's token. */
export async function statusWithout(server: ToolServer, authorization: string): Promise<number> {
  const response = await fetch(server.url, {
    method: "POST",
    headers: { authorization, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  return response.status;
}
