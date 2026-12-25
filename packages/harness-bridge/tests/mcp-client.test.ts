// The small MCP client the tests and the fake harness call the tool server with.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { Socket } from "node:net";
import { test } from "node:test";
import { connect } from "../src/mcp-client.ts";

void test("each request has a connection of its own, so none waits on one the server is about to close", async () => {
  const sockets = new Set<Socket>();
  let requests = 0;
  const server = createServer((request, response) => {
    sockets.add(request.socket);
    requests += 1;
    request.resume();
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ jsonrpc: "2.0", id: requests, result: {} }));
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = server.address();
    assert.ok(typeof address === "object" && address !== null);
    const url = `http://127.0.0.1:${address.port}/`;
    const { call } = await connect({ url, authorization: "Bearer made-up" });
    await call("tools/list", {});
    await call("tools/list", {});
    assert.deepEqual({ requests, connections: sockets.size }, { requests: 4, connections: 4 });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
