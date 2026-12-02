// What the tool server's tests need beside the MCP client: a request without the run's token.
import type { ToolServer } from "../../src/tools/server.ts";

/** The response to a request without the run's token. */
export async function statusWithout(server: ToolServer, authorization: string): Promise<number> {
  const response = await fetch(server.url, {
    method: "POST",
    headers: { authorization, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  return response.status;
}
