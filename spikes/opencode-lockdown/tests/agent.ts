import assert from "node:assert/strict";
import { createInterface } from "node:readline";

const [, , mode, failed] = process.argv;
if (mode === "command") {
  // A standalone Node check copies this child without the package dependencies.
  const z = await import("zod");
  const request = z.object({ id: z.number(), method: z.string(), params: z.unknown() });
  createInterface({ input: process.stdin }).on("line", (line) => {
    const { id, method, params } = request.parse(JSON.parse(line));
    const response = answer(method, params);
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...response }) + "\n");
  });
} else {
  createInterface({ input: process.stdin }).once("line", () => {
    if (mode === "exit") process.exit(23);
    process.stdout.write('{"jsonrpc":"2.0","id":1,"result":"ready"}\n');
  });
}

function answer(method: string, params: unknown) {
  if (method === failed || (failed === "both" && method === "session/prompt")) {
    return { error: { code: -32000, message: "sample refusal" } };
  }
  if (failed === "absent " + method) return {};
  if (failed === "missing " + method) return { result: {} };
  if (method === "initialize") return { result: { protocolVersion: 1 } };
  if (method === "session/new") return { result: { sessionId: "sample" } };
  if (method === "session/prompt") {
    const stopReason = failed === "invalid stop reason" ? "error" : "refusal";
    return { result: { stopReason } };
  }
  assert.equal(method, "session/delete");
  assert.deepEqual(params, { sessionId: "sample" });
  if (failed === "both" || failed === "delete") {
    return { error: { code: -32001, message: "cleanup failed", data: {} } };
  }
  return { result: {} };
}
