// An agent outside ApplyCalm for the tests: a plain MCP client with the address and the key Settings
// shows (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { Schema } from "effect";
import { connect } from "../../../packages/harness-bridge/src/mcp-client.ts";

const Standing = Schema.Struct({ proposal: Schema.Int, state: Schema.String });
type Standing = typeof Standing.Type;
const Called = Schema.Struct({
  isError: Schema.optionalKey(Schema.Boolean),
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
  structuredContent: Schema.optionalKey(Standing),
});
const readCalled = Schema.decodeUnknownSync(Called);

/** Its two tools. Each gives the proposal and its state, or the words of a refusal. */
export async function outsideAgent({
  address,
  key,
}: {
  readonly address: string;
  readonly key: string;
}) {
  const { call } = await connect({ url: address, authorization: `Bearer ${key}` });
  const tool = async (name: string, args: object) => {
    const { result } = await call("tools/call", { name, arguments: args });
    const { isError = false, content, structuredContent } = readCalled(result);
    const came = structuredContent ?? content.map(({ text }) => text).join(" ");
    assert.equal(typeof came === "string", isError);
    return came;
  };
  return {
    propose: (job: object) => tool("ac_application_propose", job),
    stateOf: (proposal: number) => tool("ac_application_state", { proposal }),
  };
}

/** The number and the state of a call that was not refused. */
export async function standingOf(call: Promise<Standing | string>) {
  const came = await call;
  assert.ok(typeof came !== "string", JSON.stringify(came));
  return came;
}

/** The words of a call that ended in a refusal. */
export async function refusalOf(call: Promise<string | object>) {
  const words = await call;
  assert.ok(typeof words === "string", "the call was refused");
  return words;
}
