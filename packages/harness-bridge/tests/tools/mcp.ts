// What the tool server's tests need beside the MCP client: a call's answer in words, and a request
// without the run's token.
import { Schema } from "effect";
import { connect } from "../../src/mcp-client.ts";
import type { ToolServer } from "../../src/tools/server.ts";

const Reply = Schema.Struct({
  isError: Schema.Boolean,
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});

/** What the tool `name` of `server` answers, and whether it refused. */
export async function called(server: ToolServer, name: string, given: object) {
  const reply = await (await connect(server)).call("tools/call", { name, arguments: given });
  if (reply.error !== undefined) return { refused: true, text: reply.error.message };
  const { isError, content } = Schema.decodeUnknownSync(Reply)(reply.result);
  return { refused: isError, text: content[0]?.text ?? "" };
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
